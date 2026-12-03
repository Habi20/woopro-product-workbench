"""Disk-backed collection feeds. Product/search HTTP state is independent."""
import json
import logging
import os
import random
import re
import threading
import time
from collections import Counter
from decimal import Decimal, InvalidOperation
from pathlib import Path
from urllib.parse import urlsplit

import requests
from bs4 import BeautifulSoup

from scraper.supplier_http import retry_seconds

log = logging.getLogger(__name__)
network = threading.Lock()
handle_pattern = re.compile(r"[a-z0-9_-]+", re.I)
TTL = 12 * 3600
REFRESH_GAP = 3600


def parse_products(host, rows):
    if not isinstance(rows, list) or len(rows) > 5000:
        raise ValueError("Expected an array of up to 5,000 products.")
    products = []
    for row in rows:
        handle = row.get("handle") if isinstance(row, dict) else None
        if not isinstance(handle, str) or not handle_pattern.fullmatch(handle):
            raise ValueError("Each product needs a valid handle.")
        raw_variants = row.get("variants")
        variants = [v for v in raw_variants if isinstance(v, dict)] if isinstance(raw_variants, list) else []
        first = next((v for v in variants if v.get("available") is True), variants[0] if variants else {})
        flags = [v.get("available") for v in variants]
        availability = "In stock" if True in flags else ("Out of stock" if flags and all(v is False for v in flags) else "Unknown")
        images = row.get("images") or []
        image_urls = [item["src"] for item in images if isinstance(item, dict)
                      and isinstance(item.get("src"), str) and item["src"].startswith("https://")] if isinstance(images, list) else []
        image = next((url for url in image_urls if url.startswith("https://cdn.shopify.com/")), "")
        tags = row.get("tags") or []
        if isinstance(tags, str):
            tags = [tag.strip() for tag in tags.split(",") if tag.strip()]
        products.append({"handle": handle, "url": f"https://{host}/products/{handle}",
                         "title": str(row.get("title") or handle.replace("-", " "))[:250],
                         "sku": str(first.get("sku") or "")[:100], "image": image,
                         "imageUrls": image_urls, "vendor": str(row.get("vendor") or ""),
                         "product_type": str(row.get("product_type") or ""),
                         "tags": tags if isinstance(tags, list) else [],
                         "description": BeautifulSoup(str(row.get("body_html") or ""), "html.parser").get_text(" ", strip=True),
                         "variants": [{"size": str(v.get("option1") or v.get("title") or ""),
                                       "sku": str(v.get("sku") or ""), "price": str(v.get("price") or ""),
                                       "compare_at_price": str(v.get("compare_at_price") or ""),
                                       "available": v.get("available") if isinstance(v.get("available"), bool) else None}
                                      for v in variants],
                         "price": str(first.get("price") or "")[:32], "availability": availability})
    return products


def decode_collection(text):
    text = text.lstrip("\ufeff \r\n\t")
    try:
        payload = json.loads(text)
        return (payload.get("products") if isinstance(payload, dict) else payload), None
    except json.JSONDecodeError as error:
        start = re.match(r'(?:\{\s*"products"\s*:\s*)?\[', text)
        rows = []
        if start:
            offset = start.end()
            decoder = json.JSONDecoder()
            while len(rows) < 5000:
                tail = re.compile(r"\s*").match(text, offset).end()
                try:
                    row, offset = decoder.raw_decode(text, tail)
                except json.JSONDecodeError:
                    break
                if not isinstance(row, dict):
                    break
                rows.append(row)
                offset = re.compile(r"\s*").match(text, offset).end()
                if text[offset:offset + 1] != ",":
                    break
                offset += 1
        warning = f"JSON is incomplete or invalid at line {error.lineno}, column {error.colno}. Parsed {len(rows)} complete products."
        if not rows:
            raise ValueError(warning) from error
        return rows, warning


def import_summary(host, rows):
    handles = Counter(row["handle"].casefold() for row in rows)
    skus = Counter(v["sku"].strip().casefold() for row in rows for v in row["variants"] if v["sku"].strip())
    variants = [v for row in rows for v in row["variants"]]

    def on_sale(v):
        try:
            regular, current = Decimal(v["compare_at_price"]), Decimal(v["price"])
            return regular.is_finite() and current.is_finite() and regular > current >= 0
        except InvalidOperation:
            return False

    other = "boston" if host == "hechter.com.au" else "hechter"
    mismatches = [row["handle"] for row in rows if re.search(
        rf"\b{other}\b", f"{row['handle'].replace('_', '-')} {row['vendor']}", re.I)]
    return {"products": len(handles), "variants": len(variants),
            "inStock": sum(v["available"] is True for v in variants),
            "outOfStock": sum(v["available"] is False for v in variants),
            "unknown": sum(v["available"] is None for v in variants),
            "onSale": sum(on_sale(v) for v in variants),
            "duplicateHandles": [key for key, count in handles.items() if count > 1],
            "duplicateSkus": [key for key, count in skus.items() if count > 1],
            "supplierMismatches": mismatches}


def parse_import(host, mode, text):
    if mode == "json":
        rows, warning = decode_collection(text)
        return parse_products(host, rows), warning
    rows = []
    for line in text.splitlines():
        value = line.strip()
        if not value:
            continue
        if "://" in value:
            url = urlsplit(value)
            match = re.fullmatch(r"/products/([a-zA-Z0-9_-]+)/?", url.path)
            if url.scheme != "https" or url.netloc != host or not match:
                raise ValueError("Product URLs must belong to the selected supplier.")
            value = match[1]
        rows.append({"handle": value})
    return parse_products(host, rows), None


def merge_rows(previous, incoming):
    merged = {row["handle"].casefold(): row for row in previous}
    for row in incoming:
        merged.setdefault(row["handle"].casefold(), row)
    return list(merged.values())


class CollectionLoader:
    def __init__(self, directory, send, clock=time.time, sleep=time.sleep, jitter=None, lock=network, page_budget=10):
        self.directory = Path(directory)
        self.send, self.clock, self.sleep = send, clock, sleep
        self.jitter = jitter or (lambda: random.uniform(0, 2))
        self.lock = lock
        self.page_budget = page_budget

    def load(self, host, handle, mode="load", text=""):
        if not self.lock.acquire(blocking=False):
            return {"error": "Another collection is loading. Try again when it finishes."}, 409
        try:
            return self._load(host, handle, mode, text), 200
        except (ValueError, TypeError) as error:
            return {"error": str(error)}, 400
        finally:
            self.lock.release()

    def _load(self, host, handle, mode, text):
        self.directory.mkdir(parents=True, exist_ok=True)
        path = self.directory / (host + ".json")
        state = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        collections = state.setdefault("collections", {})
        entry = collections.get(handle)
        count = 0

        def save():
            temp = path.with_suffix(".tmp")
            temp.write_text(json.dumps(state), encoding="utf-8")
            temp.replace(path)

        def result(source):
            item = entry or {}
            return {**item, "products": item.get("products", []), "source": source,
                    "requestCount": count, "pausedUntil": state.get("pausedUntil", 0),
                    "refreshAfter": state.get("lastRequest", 0) + REFRESH_GAP if state.get("lastRequest") is not None else 0,
                    "expired": self.clock() - item.get("createdAt", self.clock()) >= TTL,
                    "diagnostic": state.get("diagnostic"), "attempts": state.get("attempts", 0),
                    "retryable": state.get("retryable", False), "hasCache": entry is not None}

        if mode in ("json", "links"):
            rows, warning = parse_import(host, mode, text)
            if not rows:
                raise ValueError("No products found in the pasted data.")
            old_order = [row["handle"] for row in (entry or {}).get("products", [])]
            new_order = [row["handle"] for row in rows]
            mismatch = mode == "json" and [key for key in old_order if key in new_order] != [key for key in new_order if key in old_order]
            entry = {"products": merge_rows([], rows), "complete": False, "createdAt": self.clock(), "pasted": True,
                     "orderMismatch": mismatch, "importWarning": warning, "summary": import_summary(host, rows),
                     "importSource": "uploaded JSON" if mode == "json" else "Pasted"}
            collections[handle] = entry
            save()
            return result(entry["importSource"])
        if mode == "load" and entry is not None:
            return result("Cache")
        if mode == "status":
            return result("Cache")
        now = self.clock()
        if now < state.get("pausedUntil", 0):
            return result("Cache")
        if mode == "refresh" and "lastRequest" in state and now < state["lastRequest"] + REFRESH_GAP:
            return result("Cache")
        progress = state.setdefault("progress", {})
        pending = progress.get(handle)
        if mode == "refresh" or not pending:
            pending = {"products": [], "nextPage": 1, "createdAt": now}
            if mode == "refresh" and entry and entry.get("complete"):
                pending["referenceOrder"] = [row["handle"] for row in entry["products"]]
            progress[handle] = pending
        for _ in range(self.page_budget):
            page = pending["nextPage"]
            if page > 40:
                pending["limitReached"] = True
                break
            self.sleep(max(0, state.get("nextRequest", 0) - self.clock()))
            state["lastRequest"] = self.clock()
            state["nextRequest"] = state["lastRequest"] + 4 + self.jitter()
            count += 1
            save()
            url = f"https://{host}/collections/{handle}/products.json?limit=250&page={page}&sort_by=manual"
            try:
                with self.send(url) as response:
                    headers = {key: str(response.headers.get(key, ""))[:200] for key in ("Retry-After", "Server")}
                    diagnostic = {"status": response.status_code, **headers}
                    if response.status_code != 200:
                        self._pause(state, host, diagnostic)
                        break
                    try:
                        rows = parse_products(host, response.json().get("products"))
                    except (ValueError, AttributeError, TypeError):
                        self._pause(state, host, {**diagnostic, "status": "Invalid JSON"})
                        break
            except requests.RequestException as error:
                self._pause(state, host, {"status": type(error).__name__, "Retry-After": "", "Server": ""})
                break
            state.update(attempts=0, pausedUntil=0, diagnostic=None, retryable=False)
            if not rows:
                pending["complete"] = True
                reference = pending.pop("referenceOrder", [])
                current = [row["handle"] for row in pending["products"]]
                if reference and [key for key in reference if key in current] != [key for key in current if key in reference]:
                    pending["orderMismatch"] = True
                progress.pop(handle, None)
            else:
                merged = merge_rows(pending["products"], rows)
                if len(merged) == len(pending["products"]):
                    pending["orderMismatch"] = True
                    progress.pop(handle, None)
                pending["products"] = merged
                pending["nextPage"] = page + 1
            entry = pending
            collections[handle] = entry
            save()
            if not rows or pending.get("orderMismatch"):
                break
        if pending.get("products") and not pending.get("complete"):
            entry = pending
            collections[handle] = entry
        save()
        return result("Live" if count else "Cache")

    def _pause(self, state, host, detail):
        attempts = state.get("attempts", 0) + 1
        retryable = detail["status"] in (429, 503)
        fallback = 60 if attempts == 1 else 300
        delay = retry_seconds(detail["Retry-After"], fallback)
        state.update(attempts=attempts if attempts < 3 else 0,
                     retryable=retryable and attempts < 3,
                     pausedUntil=self.clock() + delay, diagnostic=detail)
        state["failures"] = [*state.get("failures", [])[-19:], {"at": self.clock(), **detail}]
        log.warning("collection failure host=%s status=%s retry-after=%r server=%r",
                    host, detail["status"], detail["Retry-After"], detail["Server"])
