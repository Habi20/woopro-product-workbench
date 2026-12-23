"""Loopback-only bridge to the existing supplier engine."""
import base64
import hmac
import io
import json
import ipaddress
import os
import re
import socket
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser

import requests
from flask import Flask, jsonify, request
from PIL import Image

from scraper.supplier_http import STORES, SupplierError, canonical_product_url
from web import app as legacy
from web.collection_loader import CollectionLoader
from web.image_processor import ImageProcessor

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 12 * 1024 * 1024
SUPPLIERS = {"hechter": "Hechter Paris", "boston": "Boston Clothing"}
DOMAINS = dict(zip(SUPPLIERS, STORES))
TOKEN = os.environ.get("WOPRO_SUPPLIER_TOKEN", "")
APPROVED = set(os.environ.get("WOPRO_APPROVED_SUPPLIERS", "").split(","))
AGENT = "ResellerProductHelper"
network_lock = threading.Lock()
robots_cache = {}
next_request = {}
cooldown = {}
original_send = requests.Session.send


def send_collection(url):
    # Use a private session and the original transport so collection limits never
    # participate in product/search throttling or their in-memory cache.
    host = urlsplit(url).hostname
    try:
        addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    except OSError as error:
        raise requests.ConnectionError("Collection hostname lookup failed.") from error
    if not addresses or any(not ipaddress.ip_address(addr[4][0]).is_global for addr in addresses):
        raise requests.ConnectionError("Collection host must resolve to public addresses.")
    proxy = next((os.environ[name].strip() for name in
                  ("SUPPLIER_PROXY_URL", "HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy")
                  if os.environ.get(name, "").strip()), None)
    with requests.Session() as session:
        session.trust_env = False
        outgoing = session.prepare_request(requests.Request("GET", url, headers={"User-Agent": AGENT, "Accept": "application/json"}))
        return original_send(session, outgoing, allow_redirects=False, proxies={"https": proxy} if proxy else {}, timeout=(5, 12))


def guarded_send(self, prepared, **kwargs):
    """Enforce connector egress at the transport used by all legacy paths."""
    target = urlsplit(prepared.url)
    host = target.hostname
    if (target.scheme != "https" or host not in STORES or target.username
            or target.password or target.port not in (None, 443)):
        raise requests.RequestException("Connector request is outside approved domains")
    addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    if not addresses or any(not ipaddress.ip_address(addr[4][0]).is_global for addr in addresses):
        raise requests.RequestException("Connector resolved to a non-public address")
    proxy = next((os.environ[name].strip() for name in
                  ("SUPPLIER_PROXY_URL", "HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy")
                  if os.environ.get(name, "").strip()), None)
    proxies = {"https": proxy} if proxy else {}
    kwargs.update(allow_redirects=False, proxies=proxies)
    prepared.headers["User-Agent"] = AGENT
    def send(outgoing, **options):
        try:
            return original_send(self, outgoing, **options)
        except requests.RequestException as error:
            code = "ETIMEDOUT" if isinstance(error, requests.Timeout) else "NETWORK_ERROR"
            if re.search(r"\b(?:ECONNRESET|10054|Connection reset)\b", str(error), re.I):
                code = "ECONNRESET"
            raise SupplierError(f"Supplier connection to {host} ({'via proxy' if proxy else 'direct'}) failed: {code}.",
                                "timeout" if code == "ETIMEDOUT" else "upstream_error") from error

    with network_lock:
        now = time.monotonic()
        if now < cooldown.get(host, 0):
            raise requests.RequestException("Supplier is cooling down")
        parser, expires = robots_cache.get(host, (None, 0))
        if now >= expires:
            robots_url = f"https://{host}/robots.txt"
            robots_request = requests.Request("GET", robots_url, headers={"User-Agent": AGENT}).prepare()
            robots_response = send(robots_request, allow_redirects=False, proxies=proxies, timeout=(5, 10))
            parser = RobotFileParser(robots_url)
            if robots_response.status_code == 200:
                parser.parse(robots_response.text.splitlines())
            elif robots_response.status_code in (404, 410):
                parser.allow_all = True
            else:
                raise requests.RequestException("Supplier access rules are unavailable")
            robots_cache[host] = parser, now + 3600
            next_request[host] = time.monotonic() + STORES[host]
        if not parser.can_fetch(AGENT, prepared.url):
            raise requests.RequestException("Supplier access rules disallow this URL")
        time.sleep(max(0, next_request.get(host, 0) - time.monotonic()))
        response = send(prepared, **kwargs)
        next_request[host] = time.monotonic() + max(STORES[host], parser.crawl_delay(AGENT) or 0)
        if response.status_code == 429:
            from scraper.supplier_http import retry_seconds
            cooldown[host] = time.monotonic() + retry_seconds(response.headers.get("Retry-After"))
        if 300 <= response.status_code < 400:
            raise requests.RequestException("Supplier redirected the request")
        return response


@app.before_request
def authenticate():
    supplied = request.headers.get("Authorization", "")
    if len(TOKEN) < 32 or not hmac.compare_digest(supplied.encode(), ("Bearer " + TOKEN).encode()):
        return jsonify(error="Supplier adapter authorization required"), 401


def present(data, fields):
    return isinstance(data, dict) and all(isinstance(data.get(key, ""), str) and len(data.get(key, "")) <= limit
                                          for key, limit in fields.items())


@app.get("/internal/v1/health")
def health():
    return jsonify(status="ok")


@app.get("/internal/v1/capabilities")
def capabilities():
    return jsonify(suppliers=[{"id": key, "name": name, "approved": key in APPROVED}
                               for key, name in SUPPLIERS.items()], seo=["v2", "v1"])


def invoke(path, data):
    with legacy.app.test_request_context(path, method="POST", json=data):
        handlers = {"search": legacy.search_product, "scrape": legacy.scrape_single_product,
                    "variants": legacy.find_product_variants, "seo": legacy.generate_seo}
        result = legacy.app.make_response(handlers[path]())
    if result.status_code >= 400:
        details = result.get_json() or {}
        code = details.get("code", "supplier_error")
        if code in ("timeout", "upstream_error", "rate_limited"):
            db = legacy.app_db.get_conn()
            if path == "search" and data["type"] == "name":
                family = legacy.product_family_tokens(data["query"])
                if len(family) >= 2:
                    rows = db.execute(
                        "SELECT title, url FROM products WHERE supplier=? AND missing_since IS NULL ORDER BY title",
                        (data["store"],),
                    )
                    hits = [dict(row, cached=True) for row in rows
                            if legacy.product_family_tokens(row["title"]) == family][:20]
                    if hits:
                        return jsonify(success=True, data={"products": hits, "count": len(hits)})
            if path == "scrape":
                row = db.execute(
                    "SELECT raw_json, body_html, description_text FROM products WHERE supplier=? AND url=? AND missing_since IS NULL",
                    (data["store"], data["url"]),
                ).fetchone()
                if row and row["raw_json"]:
                    raw = json.loads(row["raw_json"])
                    product = legacy.extract_from_json_api(raw, data["store"], data["url"])
                    product.update(cached=True, description=row["description_text"] or product["description"])
                    product["bullets"] = [item.get_text(" ", strip=True) for item in
                                          legacy.BeautifulSoup(row["body_html"] or "", "html.parser").select("li")]
                    return jsonify(success=True, data=product)
        if result.status_code == 429 or code == "rate_limited":
            wait = details.get("retry_after")
            guidance = f"Try again in {wait} seconds." if isinstance(wait, int) and wait > 0 else "Wait before retrying."
            return jsonify(error=f"The supplier is rate limiting requests. {guidance}", code="rate_limited"), 429
        diagnostic = details.get("error")
        if isinstance(diagnostic, str) and re.fullmatch(
                r"Supplier connection to (?:hechter\.com\.au|bostonclothing\.com\.au) \((?:via proxy|direct)\) failed: (?:ETIMEDOUT|ECONNRESET|NETWORK_ERROR)\.", diagnostic):
            return jsonify(error=diagnostic, code=code), result.status_code
        return jsonify(error="Supplier operation failed", code=code), result.status_code
    return jsonify(result.get_json())


@app.post("/internal/v1/collection")
def collection():
    data = request.get_json(silent=True)
    if not present(data, {"supplier": 20, "url": 500}):
        return jsonify(error="Enter a supplier collection URL"), 400
    host = DOMAINS.get(data.get("supplier"))
    if not host or data["supplier"] not in APPROVED:
        return jsonify(error="Supplier access has not been enabled"), 403
    try:
        target = urlsplit(data.get("url", ""))
        path = target.path.rstrip("/")
        if (target.scheme != "https" or target.netloc != host
                or not re.fullmatch(r"/collections/[a-zA-Z0-9_-]+", path)
                or target.query not in ("", "sort_by=manual")):
            return jsonify(error="Use a collection URL from the selected supplier with Featured sort"), 400
    except ValueError:
        return jsonify(error="Invalid collection URL"), 400
    mode, text = data.get("mode", "load"), data.get("text", "")
    if mode not in ("load", "resume", "refresh", "status", "json", "links") or not isinstance(text, str) or len(text) > 8_000_000:
        return jsonify(error="Invalid collection action or import size"), 400
    directory = Path(os.environ.get("WOPRO_DATA_DIR") or Path.home() / "WoproUnified") / "collections"
    result, status = CollectionLoader(directory, send_collection, page_budget=3).load(host, path.split("/")[-1], mode, text)
    return jsonify(result), status


@app.post("/internal/v1/scrape/url")
@app.post("/internal/v1/search")
@app.post("/internal/v1/variants/discover")
def supplier():
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not isinstance(data.get("supplier"), str):
        return jsonify(error="Choose an approved supplier"), 400
    supplier_id = data.pop("supplier")
    if supplier_id not in SUPPLIERS or supplier_id not in APPROVED:
        return jsonify(error="Supplier access has not been enabled"), 403
    data["store"] = SUPPLIERS[supplier_id]
    if request.path.endswith("/search"):
        if not present(data, {"query": 150}) or not data.get("query") or data.get("type") not in ("name", "sku"):
            return jsonify(error="Enter a supplier name or SKU query"), 400
        return invoke("search", data)
    if request.path.endswith("/discover") and not present(
            data, {"product_name": 250, "product_handle": 200, "product_type": 250, "product_url": 512}):
        return jsonify(error="Invalid variant discovery inputs"), 400
    field = "url" if request.path.endswith("/url") else "product_url"
    try:
        url = canonical_product_url(data.get(field))
        target = urlsplit(url)
        if target.hostname != DOMAINS[supplier_id]:
            raise ValueError()
        data[field] = target._replace(query="").geturl()
        if field == "product_url":
            data["product_handle"] = target.path.split("/")[-1]
    except ValueError:
        return jsonify(error="Use a product URL on the selected supplier domain"), 400
    return invoke("scrape" if field == "url" else "variants", data)


@app.post("/internal/v1/seo/generate")
def seo():
    data = request.get_json(silent=True)
    if not present(data, {"name": 250, "description": 50000, "sku": 250, "vendor": 250, "product_type": 250}):
        return jsonify(error="Invalid SEO input"), 400
    if data.get("profile", "v2") not in ("v1", "v2"):
        return jsonify(error="Invalid SEO profile"), 400
    tags = data.get("tags", [])
    if not isinstance(tags, list) or any(not isinstance(tag, str) for tag in tags):
        return jsonify(error="Invalid SEO tags"), 400
    source_url = data.get("sourceUrl")
    if not data.get("bullets") and isinstance(source_url, str) and len(source_url) <= 512:
        row = legacy.app_db.get_conn().execute(
            "SELECT body_html FROM products WHERE url=? AND title=? ORDER BY last_seen_at DESC LIMIT 1",
            (source_url, data.get("name")),
        ).fetchone()
        if row and row["body_html"]:
            data["bullets"] = [item.get_text(" ", strip=True) for item in
                               legacy.BeautifulSoup(row["body_html"], "html.parser").select("li")]
    details = data.get("detailsText", "")
    if not isinstance(details, str) or len(details) > 20000:
        return jsonify(error="Invalid supplier details"), 400
    sections = {}
    section = None
    for raw in details.splitlines():
        line = re.sub(r"^[#*\s]+|[*\s]+$", "", raw).strip()
        if not line:
            continue
        heading = line.rstrip(":").casefold()
        if heading in {"composition", "fit", "care", "style code", "specifications", "details"}:
            section = heading
        elif section and section not in {"style code", "details"}:
            sections.setdefault(section, []).append(line)
    facts = [line for key in ("composition", "fit", "specifications") for line in sections.get(key, [])]
    if facts:
        data["description"] += "\n" + "\n".join(facts)
        data["bullets"] = list(dict.fromkeys([*facts, *data.get("bullets", [])]))
    result = invoke("seo", data)
    if (data.get("listingDefaults") is not True and not sections) or not result.is_json or result.status_code >= 400:
        return result
    copy = result.get_json()
    if sections:
        from html import escape
        title = (copy.get("seo_title") or data["name"]).replace(" - ", " in ")
        composition = sections.get("composition", [])
        fit = sections.get("fit", [])
        specs = sections.get("specifications", [])
        material = next((line.lower() for line in composition if "%" in line), "")
        plural = bool(re.search(r"\b(shorts|trousers|pants|jeans|shoes|socks)\b", title, re.I))
        intro = title + (" are" if plural else " is") + " made from " + material + "." if material else title + "."
        if fit:
            intro += " The cut has a " + fit[0].lower() + "."
        if specs:
            intro += " Design details include " + ", ".join(line.lower() for line in specs[:3]) + "."
        blocks = ["<p>" + escape(intro) + "</p>"]
        for key, label in (("composition", "Composition"), ("fit", "Fit"), ("specifications", "Features"), ("care", "Care instructions")):
            values = sections.get(key, [])
            if values:
                blocks.append("<p><strong>" + label + "</strong></p><ul>" + "".join("<li>" + escape(line) + "</li>" for line in values) + "</ul>")
        copy["seo_description"] = "\n".join(blocks)
        copy["meta_description"] = ""
        copy["trace"] = {**(copy.get("trace") or {}), "supplier_details_sections": list(sections)}
    generated = legacy.BeautifulSoup(copy.get("seo_description") or "", "html.parser").find("p")
    source = legacy.BeautifulSoup(data.get("description", ""), "html.parser").get_text("\n", strip=True)
    source_intro = next((line.strip() for line in source.splitlines() if line.strip()), "")
    source_sentence = re.split(r"(?<=[.!?])\s+", source_intro, maxsplit=1)[0]

    def fit_summary(value, limit):
        if len(value) <= limit:
            return value
        return value[:limit - 1].rsplit(" ", 1)[0].rstrip(",.;:") + "…"

    short = generated.get_text(" ", strip=True) if generated else ""
    if len(short) < len(copy.get("seo_title") or data["name"]) + 18:
        short = source_sentence
    copy["short_description"] = fit_summary(short, 240)
    if not (copy.get("meta_description") or "").strip():
        copy["meta_description"] = fit_summary(short or source_sentence, 154)
    # Preserve the existing title, short description, meta and trace calculations.
    # Only replace the customer-facing long description after those are complete.
    from web.seo.description_copy import build_description
    family = (copy.get("trace") or {}).get("family", {}).get("matched", "")
    copy["seo_description"] = build_description(data, copy.get("seo_title") or data["name"], sections, family)
    return jsonify(copy)


@app.post("/internal/v1/images/process")
def image():
    uploaded = request.files.get("image")
    if not uploaded:
        return jsonify(error="Select a JPEG, PNG or WebP image"), 400
    try:
        original = uploaded.read()
        with Image.open(io.BytesIO(original)) as input_image:
            if input_image.format not in ("JPEG", "PNG", "WEBP") or input_image.width * input_image.height > 25_000_000:
                raise ValueError()
            input_image.verify()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "input"
            path.write_bytes(original)
            processor = ImageProcessor(directory)
            result = processor.resize_image(str(path), {"ecommerce": (800, 1200)}, output_format="jpg", quality=85)
            if not result:
                raise ValueError()
            payload = Path(result["ecommerce"]).read_bytes()
        return jsonify(data=base64.b64encode(payload).decode("ascii"), mime="image/jpeg")
    except (OSError, TypeError, ValueError, KeyError, Image.DecompressionBombError):
        return jsonify(error="Image processing failed"), 400


if __name__ == "__main__":
    if len(TOKEN) < 32:
        raise SystemExit("Set WOPRO_SUPPLIER_TOKEN to an unpredictable value with at least 32 characters")
    requests.Session.send = guarded_send
    app.run(host="127.0.0.1", port=int(os.environ.get("WOPRO_SUPPLIER_PORT") or 4174), debug=False)

