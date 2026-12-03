import copy
import logging
import threading
import time
from collections import OrderedDict
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlsplit, urlunsplit
import requests

log = logging.getLogger(__name__)
STORES = {"hechter.com.au": 2.0, "bostonclothing.com.au": 1.2}
_states = {}
_guard = threading.Lock()

class SupplierError(RuntimeError):
    def __init__(self, message, code="supplier_error", retry_after=None):
        super().__init__(message)
        self.code = code
        self.retry_after = retry_after

class State:
    def __init__(self):
        self.lock = threading.Lock()
        self.next_request = 0.0
        self.cooldown = 0.0
        self.cache = OrderedDict()
        self.session = requests.Session()
        self.session.headers.update({"Accept": "application/json", "User-Agent": "ResellerProductHelper/1.0"})

def canonical_product_url(value):
    value = str(value or "").strip()
    if not value:
        raise ValueError("Product URL is required")
    if "://" not in value:
        value = "https://" + value
    p = urlsplit(value)
    host = (p.hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]
    if p.scheme not in ("http", "https") or host not in STORES or p.username or p.password or p.port not in (None, 80, 443):
        raise ValueError("Unsupported supplier URL")
    parts = p.path.strip("/").split("/")
    if len(parts) != 2 or parts[0] != "products" or not parts[1]:
        raise ValueError("Use a supplier /products/product-handle URL")
    handle = parts[1].removesuffix(".json")
    import re
    if not re.fullmatch(r"[A-Za-z0-9_-]+", handle):
        raise ValueError("Invalid product handle")
    return urlunsplit(("https", host, "/products/" + handle, p.query, ""))

def retry_seconds(value, default=60):
    try:
        return max(1, int(float(value)))
    except (ValueError, TypeError):
        try:
            d = parsedate_to_datetime(value)
            if d.tzinfo is None:
                d = d.replace(tzinfo=timezone.utc)
            return max(1, int((d-datetime.now(timezone.utc)).total_seconds())+1)
        except (ValueError, TypeError, OverflowError):
            return default

def fetch_json(url, timeout=15, ttl=None):
    p = urlsplit(url)
    if p.scheme != "https" or p.hostname not in STORES or p.username or p.password or p.port not in (None,443):
        raise ValueError("JSON URL must use an approved supplier")
    with _guard:
        state = _states.setdefault(p.hostname, State())
    if ttl is None:
        ttl = 300 if p.path.startswith("/products/") else 30
    started = time.monotonic()
    with state.lock:
        now = time.monotonic()
        cached = state.cache.get(url)
        if cached and cached[0] > now:
            state.cache.move_to_end(url)
            log.info("supplier cache_hit host=%s elapsed_ms=%d", p.hostname, (now-started)*1000)
            return copy.deepcopy(cached[1])
        if now < state.cooldown:
            raise SupplierError("Supplier cooling down; try again later", "rate_limited", max(1, int(state.cooldown-now)+1))
        time.sleep(max(0, state.next_request-now))
        state.next_request = time.monotonic()+STORES[p.hostname]
        try:
            response = state.session.get(url, timeout=(5, timeout), allow_redirects=False)
            if response.status_code == 429:
                wait = retry_seconds(response.headers.get("Retry-After"))
                state.cooldown = time.monotonic()+wait
                raise SupplierError("Supplier rate limited requests; refresh paused", "rate_limited", wait)
            if response.status_code == 404:
                raise SupplierError("Supplier product not found", "not_found")
            if 300 <= response.status_code < 400:
                raise SupplierError("Supplier redirected the request; verify its current URL", "redirect")
            response.raise_for_status()
            data = response.json()
            if not isinstance(data, dict):
                raise SupplierError("Supplier returned an unexpected JSON structure", "invalid_response")
        except requests.Timeout as exc:
            raise SupplierError("Supplier request timed out", "timeout") from exc
        except requests.RequestException as exc:
            raise SupplierError("Supplier connection or HTTP request failed", "upstream_error") from exc
        except ValueError as exc:
            raise SupplierError("Supplier returned invalid JSON", "invalid_response") from exc
        state.cache[url] = (time.monotonic()+ttl, copy.deepcopy(data))
        state.cache.move_to_end(url)
        while len(state.cache) > 512:
            state.cache.popitem(last=False)
        log.info("supplier fetched host=%s elapsed_ms=%d", p.hostname, (time.monotonic()-started)*1000)
        return data

def variant_available(v):
    if isinstance(v.get("available"), bool):
        return v["available"]
    if v.get("inventory_policy") == "continue":
        return True
    if "inventory_management" in v and v["inventory_management"] is None:
        return True
    if v.get("inventory_quantity") is not None:
        try:
            return float(v["inventory_quantity"]) > 0
        except (ValueError, TypeError):
            pass
    return None
