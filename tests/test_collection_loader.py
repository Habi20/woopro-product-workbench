import json
import threading
from contextlib import nullcontext
from types import SimpleNamespace

import pytest

from web.collection_loader import CollectionLoader

HOST = "hechter.com.au"
HANDLE = "new-arrivals"


class Clock:
    now = 10_000

    def time(self):
        return self.now

    def sleep(self, seconds):
        self.now += seconds


def mock_response(status=200, rows=None, **headers):
    return nullcontext(SimpleNamespace(status_code=status, headers=headers,
                                       json=lambda: {"products": rows or []}))


def build(tmp_path, clock, send, **kwargs):
    return CollectionLoader(tmp_path, send, clock=clock.time, sleep=clock.sleep, jitter=lambda: 1, **kwargs)


@pytest.mark.parametrize("retry_header,delay", [({}, 60), ({"Retry-After": "120"}, 120)])
def test_rate_limit_headers_and_persistent_host_circuit(tmp_path, retry_header, delay):
    clock = Clock()
    calls = []

    def send(url):
        calls.append(url)
        return mock_response(429, Server="mock-shopify", **retry_header)

    response, _ = build(tmp_path, clock, send).load(HOST, HANDLE)
    assert response["requestCount"] == 1
    assert response["pausedUntil"] == clock.now + delay
    assert response["diagnostic"] == {"status": 429, "Server": "mock-shopify", "Retry-After": retry_header.get("Retry-After", "")}
    restored, _ = build(tmp_path, clock, send).load(HOST, "another-collection")
    assert restored["requestCount"] == 0
    assert len(calls) == 1
    assert json.loads((tmp_path / (HOST + ".json")).read_text())["failures"][0]["Server"] == "mock-shopify"


def test_fallback_backoff_stops_automatic_retry_after_three_attempts(tmp_path):
    clock = Clock()
    loader = build(tmp_path, clock, lambda _: mock_response(503))
    for attempt, delay in enumerate((60, 300, 300), 1):
        result, _ = loader.load(HOST, HANDLE, "resume")
        assert result["pausedUntil"] == clock.now + delay
        assert result["retryable"] is (attempt < 3)
        clock.now += delay


def test_partial_resume_and_cache_do_not_repeat_pages(tmp_path):
    clock = Clock()
    responses = iter([mock_response(rows=[{"handle": "first"}]), mock_response(429),
                      mock_response(rows=[{"handle": "second"}]), mock_response()])
    calls = []

    def send(url):
        calls.append((url, clock.now))
        return next(responses)

    loader = build(tmp_path, clock, send)
    partial, _ = loader.load(HOST, HANDLE)
    assert [p["handle"] for p in partial["products"]] == ["first"]
    assert partial["nextPage"] == 2
    assert calls[1][1] - calls[0][1] == 5
    cached, _ = loader.load(HOST, HANDLE)
    assert cached["source"] == "Cache" and cached["requestCount"] == 0
    clock.now = partial["pausedUntil"]
    final, _ = loader.load(HOST, HANDLE, "resume")
    assert final["complete"] is True
    assert [p["handle"] for p in final["products"]] == ["first", "second"]
    assert ["page=" + str(n) + "&" in call[0] for n, call in zip([1, 2, 2, 3], calls)] == [True] * 4
    assert loader.load(HOST, HANDLE, "refresh")[0]["requestCount"] == 0
    clock.now += 12 * 3600
    assert loader.load(HOST, HANDLE)[0]["expired"] is True
    assert len(calls) == 4


def test_single_flight_rejects_same_collection_and_other_supplier(tmp_path):
    lock = threading.Lock()
    clock = Clock()
    with lock:
        loader = build(tmp_path, clock, lambda _: pytest.fail("Unexpected network request"), lock=lock)
        assert loader.load(HOST, HANDLE)[1] == 409
        assert loader.load("bostonclothing.com.au", HANDLE)[1] == 409


def test_pasted_json_and_links_are_offline(tmp_path):
    clock = Clock()
    loader = build(tmp_path, clock, lambda _: pytest.fail("Unexpected network request"))
    payload = {"products": [{"handle": "shirt", "title": "Shirt", "variants": [
        {"sku": "SH-1", "price": "59.00", "available": True}],
        "images": [{"src": "https://cdn.shopify.com/a.jpg"}]}]}
    pasted, status = loader.load(HOST, HANDLE, "json", json.dumps(payload))
    assert status == 200
    assert pasted["source"] == "uploaded JSON" and pasted["requestCount"] == 0
    assert pasted["products"][0]["price"] == "59.00"
    assert pasted["products"][0]["availability"] == "In stock"
    links, status = loader.load(HOST, HANDLE, "links", "shirt\nhttps://hechter.com.au/products/shorts")
    assert status == 200
    assert [p["handle"] for p in links["products"]] == ["shirt", "shorts"]


@pytest.fixture
def shopify_products():
    return [
        {"handle": "blue-shirt", "title": "Blue Shirt", "vendor": "Hechter Paris", "product_type": "Shirts",
         "tags": ["New"], "body_html": "<p>Cotton &amp; linen.</p>",
         "images": [{"src": "https://cdn.shopify.com/blue.jpg"}],
         "variants": [{"option1": "M", "sku": "BL-M", "available": True, "price": "41.30", "compare_at_price": "59.00"}]},
        {"handle": "white-shirt", "title": "White Shirt", "variants": [
            {"option1": "L", "sku": "WH-L", "available": False, "price": "59.00"}]},
        {"handle": "black-shirt", "title": "Black Shirt", "variants": [
            {"option1": "S", "sku": "BK-S", "available": True, "price": "59.00"}]},
    ]


@pytest.mark.parametrize("wrapped", [True, False])
def test_offline_shopify_import_formats(tmp_path, shopify_products, wrapped):
    loader = build(tmp_path, Clock(), lambda _: pytest.fail("Unexpected supplier request"))
    payload = {"products": shopify_products} if wrapped else shopify_products
    result, status = loader.load(HOST, HANDLE, "json", "\ufeff" + json.dumps(payload))
    assert status == 200 and result["requestCount"] == 0
    assert [row["handle"] for row in result["products"]] == ["blue-shirt", "white-shirt", "black-shirt"]
    blue = result["products"][0]
    assert blue["description"] == "Cotton & linen."
    assert blue["product_type"] == "Shirts" and blue["tags"] == ["New"]
    assert blue["imageUrls"] == ["https://cdn.shopify.com/blue.jpg"]
    assert blue["variants"][0]["compare_at_price"] == "59.00"
    assert result["summary"]["inStock"] == 2 and result["summary"]["outOfStock"] == 1
    assert result["summary"]["onSale"] == 1
    assert loader.load(HOST, HANDLE)[0]["importSource"] == "uploaded JSON"


def test_truncated_import_recovers_complete_products(tmp_path, shopify_products):
    loader = build(tmp_path, Clock(), lambda _: pytest.fail("Unexpected supplier request"))
    partial = '{"products":[' + ','.join(map(json.dumps, shopify_products[:2])) + ',{"handle":"bla'
    result, status = loader.load(HOST, HANDLE, "json", partial)
    assert status == 200 and len(result["products"]) == 2 and result["requestCount"] == 0
    assert "Parsed 2 complete products" in result["importWarning"]


def test_duplicate_handles_and_skus_and_supplier_warning(tmp_path, shopify_products):
    loader = build(tmp_path, Clock(), lambda _: pytest.fail("Unexpected supplier request"))
    result, _ = loader.load("bostonclothing.com.au", HANDLE, "json", json.dumps([*shopify_products, shopify_products[0]]))
    assert len(result["products"]) == 3
    assert result["summary"]["duplicateHandles"] == ["blue-shirt"]
    assert result["summary"]["duplicateSkus"] == ["bl-m"]
    assert result["summary"]["supplierMismatches"] == ["blue-shirt", "blue-shirt"]
    assert result["products"][0]["url"] == "https://bostonclothing.com.au/products/blue-shirt"
