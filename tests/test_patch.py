import ast
import importlib.util
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch
ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("supplier_http", ROOT / "scraper/supplier_http.py")
h = importlib.util.module_from_spec(spec)
spec.loader.exec_module(h)

class Tests(unittest.TestCase):
    def setUp(self):
        h._states.clear()

    def test_bare_url(self):
        self.assertEqual(h.canonical_product_url("hechter.com.au/products/max/"), "https://hechter.com.au/products/max")

    def test_host_allowlist(self):
        for value in ("https://hechter.com.au.evil.test/products/max", "https://evil.test/hechter.com.au/products/max", "https://hechter.com.au@evil.test/products/max"):
            with self.assertRaises(ValueError): h.canonical_product_url(value)

    def test_variant_query(self):
        self.assertTrue(h.canonical_product_url("https://hechter.com.au/products/max?variant=123").endswith("?variant=123"))

    def test_missing_inventory_is_unknown(self):
        self.assertIsNone(h.variant_available({}))

    def test_explicit_unavailable_wins(self):
        self.assertFalse(h.variant_available({"available": False, "inventory_policy": "continue"}))

    def test_available_true(self):
        self.assertTrue(h.variant_available({"available": True}))

    def test_retry_seconds_not_shortened(self):
        self.assertEqual(h.retry_seconds("120"), 120)

    def test_retry_http_date(self):
        self.assertGreater(h.retry_seconds("Wed, 01 Jan 2099 00:00:00 GMT"), 60)

    def test_cache_returns_copies(self):
        response = Mock(status_code=200)
        response.json.return_value = {"product": {"title": "Max"}}
        with patch.object(h.requests.Session, "get", return_value=response) as get:
            a = h.fetch_json("https://hechter.com.au/products/max.json")
            a["product"]["title"] = "Changed"
            b = h.fetch_json("https://hechter.com.au/products/max.json")
            self.assertEqual(b["product"]["title"], "Max")
            self.assertEqual(get.call_count, 1)

    def test_429_cooldown_has_no_retry_burst(self):
        response = Mock(status_code=429, headers={"Retry-After": "120"})
        with patch.object(h.requests.Session, "get", return_value=response) as get:
            for _ in range(2):
                with self.assertRaises(h.SupplierError) as exc:
                    h.fetch_json("https://hechter.com.au/products/max.json")
                self.assertEqual(exc.exception.code, "rate_limited")
            self.assertEqual(get.call_count, 1)

    def test_scrape_wrapper_does_not_refetch_sizes(self):
        source = (ROOT / "web/app.py").read_text()
        tree = ast.parse(source)
        fn = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "scrape_product_from_url")
        scraper = Mock()
        scraper.scrape_single_product.return_value = {"name": "Max", "variants": [{"option1":"10XL", "available":True}], "image_urls":"https://cdn.example/image.jpg"}
        env = {"canonical_product_url": h.canonical_product_url, "HechterJsonScraper": lambda: scraper, "BostonJsonScraper": lambda: scraper, "_extract_sizes_from_variants": lambda v:["10XL"]}
        exec(compile(ast.Module(body=[fn], type_ignores=[]), "wrapper", "exec"), env)
        result = env["scrape_product_from_url"]("hechter.com.au/products/max")
        self.assertEqual(result["sizes"], ["10XL"])
        scraper.scrape_single_product.assert_called_once()
        scraper.get_json_once.assert_not_called()

    def test_all_python_syntax(self):
        for p in ROOT.rglob("*.py"):
            if any(part in ("venv", ".venv") or part.startswith("backup_") for part in p.parts):
                continue
            ast.parse(p.read_text(encoding="utf-8"))

if __name__ == "__main__": unittest.main()
