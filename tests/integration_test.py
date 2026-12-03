"""Integration test: real Flask app + real project modules, mocked supplier HTTP.

Counts upstream supplier requests by patching requests.Session.get.
Run: python tests/integration_test.py
"""
import json
import sys
import time
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import requests
from scraper import supplier_http

PRODUCT = {
    "product": {
        "title": "Test Shirt",
        "handle": "test-shirt",
        "vendor": "Hechter",
        "product_type": "Shirts",
        "tags": ["cotton"],
        "body_html": "<p>A nice shirt</p>",
        "images": [{"src": "https://cdn.shopify.com/img1.jpg"}],
        "options": [{"name": "Size", "values": ["S", "M", "10XL"]}],
        "variants": [
            {"id": 1, "sku": "TS-BLK-S", "price": "50.00", "option1": "Black", "option2": "S",
             "available": True, "inventory_quantity": 5, "inventory_policy": "deny",
             "inventory_management": "shopify"},
            {"id": 2, "sku": "TS-BLK-M", "price": "50.00", "option1": "Black", "option2": "M",
             "available": True, "inventory_quantity": 3, "inventory_policy": "deny",
             "inventory_management": "shopify"},
            {"id": 3, "sku": "TS-BLK-10XL", "price": "55.00", "option1": "Black", "option2": "10XL",
             "available": False, "inventory_quantity": 0, "inventory_policy": "deny",
             "inventory_management": "shopify"},
            {"id": 4, "sku": "TS-BLK-UNKNOWN", "price": "50.00", "option1": "Black", "option2": "UNKNOWN",
             "inventory_quantity": None, "inventory_policy": "continue",
             "inventory_management": None},
        ],
    }
}

SUGGEST = {
    "resources": {"results": {"products": [
        {"title": "Blue Crew Neck Tee", "handle": "blue-crew-neck-tee",
         "image": "https://cdn.shopify.com/b.jpg", "price": "40.00", "vendor": "Hechter", "type": "T-Shirts"},
        {"title": "Blue Jacket", "handle": "blue-jacket",
         "image": "", "price": "90.00", "vendor": "Hechter", "type": "Jackets"},
    ]}}
}

CATALOG_PAGE1 = {"products": [{
    "title": "Sku Product", "handle": "sku-product", "vendor": "Hechter",
    "image": "", "url": "",
    "variants": [{"sku": "ABC-123", "price": "10.00", "option1": "S", "available": True,
                  "inventory_quantity": 2, "inventory_policy": "deny", "inventory_management": "shopify"}],
}]}
CATALOG_PAGE2 = {"products": []}


class FakeResponse:
    def __init__(self, payload, status=200, headers=None):
        self._payload = payload
        self.status_code = status
        self.headers = headers or {}
        self.text = json.dumps(payload)

    def json(self):
        return self._payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code}")


def make_get(counter, mode="normal"):
    def fake_get(self, url, timeout=None, **kwargs):
        counter["n"] += 1
        counter["urls"].append(url)
        if mode == "429":
            return FakeResponse({}, status=429, headers={"Retry-After": "120"})
        if "/search/suggest.json" in url:
            return FakeResponse(SUGGEST)
        if "/products.json" in url:
            return FakeResponse(CATALOG_PAGE1 if "page=1" in url else CATALOG_PAGE2)
        if url.endswith(".json") and "/products/" in url:
            return FakeResponse(PRODUCT)
        return FakeResponse({})
    return fake_get


class IntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from web.app import app
        cls.app = app
        cls.client = app.test_client()

    def setUp(self):
        supplier_http._states.clear()
        self.counter = {"n": 0, "urls": []}
        self.patcher = patch.object(requests.Session, "get", make_get(self.counter))
        self.patcher.start()

    def tearDown(self):
        self.patcher.stop()

    # 1. Cold product open: 1 upstream request
    def test_cold_product_open(self):
        t0 = time.monotonic()
        r = self.client.post("/api/scrape-single", json={"url": "hechter.com.au/products/test-shirt"})
        elapsed = time.monotonic() - t0
        self.assertEqual(r.status_code, 200, r.get_json())
        data = r.get_json()["data"]
        self.assertEqual(self.counter["n"], 1, self.counter["urls"])
        self.assertEqual(data["name"], "Test Shirt")
        self.assertIn("S", data["sizes"])
        self.assertIn("M", data["sizes"])
        self.assertNotIn("10XL", data["sizes"])  # variant available=False -> excluded
        self.assertNotIn("UNKNOWN", data["sizes"])
        print(f"\nCOLD OPEN: {elapsed:.2f}s, upstream={self.counter['n']}")

    # 2. Warm open within cache: 0 upstream requests
    def test_warm_product_open(self):
        self.client.post("/api/scrape-single", json={"url": "https://hechter.com.au/products/test-shirt"})
        self.counter["n"] = 0
        t0 = time.monotonic()
        r = self.client.post("/api/scrape-single", json={"url": "https://hechter.com.au/products/test-shirt"})
        elapsed = time.monotonic() - t0
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.counter["n"], 0, self.counter["urls"])
        print(f"WARM OPEN: {elapsed:.2f}s, upstream={self.counter['n']}")

    # 3. Get Sizes after load: 0 upstream requests
    def test_get_sizes_no_request(self):
        self.client.post("/api/scrape-single", json={"url": "https://hechter.com.au/products/test-shirt"})
        self.counter["n"] = 0
        r = self.client.post("/api/product-sizes", json={
            "url": "https://hechter.com.au/products/test-shirt", "store": "Hechter Paris"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.counter["n"], 0, self.counter["urls"])
        print(f"GET SIZES: upstream={self.counter['n']}")

    # 4. Name search: 1 upstream request (suggest only)
    def test_name_search(self):
        t0 = time.monotonic()
        r = self.client.post("/api/search-product", json={
            "query": "blue crew", "store": "Hechter Paris", "type": "name"})
        elapsed = time.monotonic() - t0
        self.assertEqual(r.status_code, 200, r.get_json())
        products = r.get_json()["data"]["products"]
        self.assertTrue(products)
        self.assertEqual(self.counter["n"], 1, self.counter["urls"])
        print(f"NAME SEARCH: {elapsed:.2f}s, upstream={self.counter['n']}, results={len(products)}")

    # 5. SKU search still scans catalogue pages
    def test_sku_search_scans_catalogue(self):
        r = self.client.post("/api/search-product", json={
            "query": "ABC-123", "store": "Hechter Paris", "type": "sku"})
        self.assertEqual(r.status_code, 200, r.get_json())
        products = r.get_json()["data"]["products"]
        self.assertTrue(products)
        self.assertGreaterEqual(self.counter["n"], 1)
        print(f"SKU SEARCH: upstream={self.counter['n']} (catalogue scan), results={len(products)}")

    # 6. 429 cooldown: no new supplier requests during cooldown
    def test_429_cooldown(self):
        self.patcher.stop()
        self.patcher = patch.object(requests.Session, "get", make_get(self.counter, mode="429"))
        self.patcher.start()
        r1 = self.client.post("/api/scrape-single", json={"url": "hechter.com.au/products/other-shirt"})
        n_after_first = self.counter["n"]
        r2 = self.client.post("/api/scrape-single", json={"url": "hechter.com.au/products/other-shirt"})
        self.assertEqual(self.counter["n"], n_after_first, "requests sent during cooldown!")
        self.assertIn(r1.status_code, (429, 502))
        print(f"429: first={r1.status_code} upstream={n_after_first}, second during cooldown upstream delta=0")

    # 7. Unknown stock not shown as zero; variant SKU/price correct
    def test_unknown_stock_and_variant(self):
        r = self.client.post("/api/scrape-single",
                             json={"url": "https://hechter.com.au/products/test-shirt?variant=4"})
        data = r.get_json()["data"]
        self.assertIsNone(data["total_stock"])  # unknown, not 0
        self.assertEqual(data["sku"], "TS-BLK-UNKNOWN")
        self.assertEqual(data["price"], "50.00")
        r2 = self.client.post("/api/scrape-single",
                              json={"url": "https://hechter.com.au/products/test-shirt?variant=3"})
        d2 = r2.get_json()["data"]
        self.assertEqual(d2["sku"], "TS-BLK-10XL")
        self.assertEqual(d2["price"], "55.00")
        print("VARIANT: ?variant=4 -> TS-BLK-UNKNOWN/$50, ?variant=3 -> TS-BLK-10XL/$55, stock=None OK")


if __name__ == "__main__":
    unittest.main(verbosity=2)
