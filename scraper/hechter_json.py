from .supplier_http import fetch_json, canonical_product_url, variant_available, SupplierError
from typing import List, Dict
from urllib.parse import urljoin, urlsplit, parse_qs
import json
import time
import logging
import re
import requests

from .base import parse_price

logger = logging.getLogger(__name__)

# Shared across all instances so throttling works even when app.py
# creates a new scraper per request.
_LAST_REQUEST = {"t": 0.0}

class HechterJsonScraper:
    """JSON-based scraper for Hechter; does not inherit from BaseStoreScraper to avoid abstract methods."""
    def __init__(self, delay: float = 0.5, timeout: int = 15, max_retries: int = 3):
        self.base_url = "https://hechter.com.au"
        self.delay = delay
        self.timeout = timeout
        self.max_retries = max_retries
        self.min_interval = 2.0  # minimum seconds between requests to avoid 429s
        self.session = requests.Session()
        self.session.headers.update({
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/122.0 Safari/537.36"
            ),
            "Accept": "application/json",
        })

    def _throttle(self):
        """Enforce a minimum interval between requests to this store."""
        wait = self.min_interval - (time.time() - _LAST_REQUEST["t"])
        if wait > 0:
            time.sleep(wait)
        _LAST_REQUEST["t"] = time.time()

    def get_json_once(self, url: str, timeout: int = None) -> Dict:
        return fetch_json(url, timeout=timeout or self.timeout)

    def _get_json(self, url: str) -> Dict:
        return fetch_json(url, timeout=self.timeout)

    def get_all_products_via_json(self) -> List[Dict]:
        """Fetch all products using Shopify JSON API."""
        all_products = []
        page = 1
        limit = 250
        while True:
            url = f"{self.base_url}/products.json?limit={limit}&page={page}"
            data = self._get_json(url)
            products = data.get("products", [])
            if not products:
                break
            all_products.extend(products)
            logger.info("Fetched %d products from page %d", len(products), page)
            page += 1
        return all_products

    def normalize_product(self, product: Dict) -> Dict:
        """Convert Shopify product JSON to normalized CSV row."""
        # Basic fields
        name = product.get("title", "")
        handle = product.get("handle", "")
        body_html = product.get("body_html", "")
        # Strip HTML tags for description
        import re
        description = re.sub(r"<[^>]+>", "", body_html).strip() if body_html else ""

        # Vendor, type, tags
        vendor = product.get("vendor", "")
        product_type = product.get("product_type", "")
        tags = product.get("tags", "")
        if isinstance(tags, list):
            tags = ", ".join(tags)

        # Images
        image_urls = []
        for img in product.get("images", []):
            src = img.get("src", "")
            if src:
                image_urls.append(src)
        image_urls_str = " | ".join(image_urls)

        # Variants: extract price and SKU from first available variant
        variants = product.get("variants", [])
        price = ""
        currency = ""
        price_raw = ""
        sku = ""
        available = "false"
        if variants:
            v = variants[0]  # use first variant
            price_raw = str(v.get("price", ""))
            parsed = parse_price(price_raw)
            price = parsed["price"] if parsed else ""
            currency = parsed["currency"] if parsed else ""
            sku = v.get("sku", "")
            available = "true" if v.get("available", False) else "false"

        return {
            "store": "Hechter Paris",
            "url": urljoin(self.base_url, f"/products/{handle}"),
            "handle": handle,
            "name": name,
            "price_raw": price_raw,
            "price": price,
            "currency": currency,
            "description": description,
            "image_urls": image_urls_str,
            "sku": sku,
            "vendor": vendor,
            "product_type": product_type,
            "tags": tags,
            "available": available,
        }

    def scrape_single_product(self, url):
        """Scrape a single product from Hechter Paris using JSON API."""
        try:
            url = canonical_product_url(url)
            # Extract handle from URL
            if "/products/" not in url:
                raise ValueError("Invalid product URL format")
            
            handle = url.split("/products/")[1].split("?")[0].rstrip("/")
            json_url = f"https://hechter.com.au/products/{handle}.json"
            
            data = self._get_json(json_url)["product"]  # ✅ key fix: nest into "product"

            images = [img["src"] for img in data.get("images", [])]
            selected_id = parse_qs(urlsplit(url).query).get("variant", [None])[0]
            variant = next((v for v in data.get("variants", []) if str(v.get("id")) == selected_id), next(iter(data.get("variants", [])), {}))

            # Fix availability: check variant inventory instead of product level
            variants = data.get("variants", [])
            statuses = [variant_available(v) for v in variants]
            available = True if True in statuses else (False if statuses and all(x is False for x in statuses) else None)
            total_stock = sum(v["inventory_quantity"] for v in variants) if variants and all(isinstance(v.get("inventory_quantity"), (int, float)) for v in variants) else None

            # Fix description: preserve full HTML content with proper formatting
            from bs4 import BeautifulSoup
            body_html = data.get("body_html", "")
            description = BeautifulSoup(body_html, "html.parser").get_text(separator=" ").strip() if body_html else ""

            return {
                "name": data.get("title", ""),
                "price": variant.get("price", ""),
                "compare_at_price": variant.get("compare_at_price"),
                "sku": variant.get("sku", ""),
                "vendor": data.get("vendor", ""),
                "product_type": data.get("product_type", ""),
                "tags": ", ".join(data.get("tags", [])) if isinstance(data.get("tags"), list) else data.get("tags", ""),
                "variants": variants,
                "options": data.get("options", []),
                "image_urls": " | ".join(images),
                "available": str(available).lower() if available is not None else None,
                "total_stock": total_stock,
                "description": description,
                "body_html": body_html,
                "handle": handle,
                "url": url
            }
        except Exception as e:
            logger.error(f"Error scraping single product {url}: {e}")
            return {"error": str(e), "code": getattr(e, "code", "supplier_error"), "retry_after": getattr(e, "retry_after", None)}

    def find_hechter_colour_variants(self, url, store_domain="hechter.com.au"):
        """
        Find Hechter colour variants by parsing HTML colour swatch links.
        Hechter uses separate Shopify products for each colour with colour swatch links in the HTML.
        """
        try:
            # Extract handle from URL
            handle = url.split("/products/")[1].split("?")[0].rstrip("/")
            
            logger.info(f"Finding Hechter colour variants for: {handle}")
            
            # Fetch the product page HTML to find colour swatch links
            self._throttle()
            page_response = self.session.get(url, timeout=self.timeout)
            page_response.raise_for_status()
            html_content = page_response.text
            
            # Parse colour swatch links from HTML
            # Look for href="/products/some-handle" links that are colour swatches
            import re
            
            # Pattern to find product links in colour swatch areas
            # This matches href="/products/product-handle" patterns
            colour_link_pattern = r'href="(/products/[^"]+)"'
            found_handles = set(re.findall(colour_link_pattern, html_content))
            
            # Filter to only include handles that look like colour variants
            # Remove the current product handle
            found_handles.discard(f"/products/{handle}")
            
            # Convert handles to full URLs and get product data
            colour_variants = []
            
            for product_path in found_handles:
                variant_handle = product_path.replace("/products/", "")
                
                # Skip if it doesn't look like a colour variant (different base pattern)
                if not self._is_likely_colour_variant(handle, variant_handle):
                    continue
                
                try:
                    # Fetch product data via JSON API
                    json_url = f"https://{store_domain}/products/{variant_handle}.json"
                    product_data = self.get_json_once(json_url).get("product", {})
                    
                    if product_data:
                        # Extract colour from title or handle
                        colour = self._extract_colour_from_handle(variant_handle)
                        title = product_data.get("title", "")
                        price = product_data.get("variants", [{}])[0].get("price", "")
                        
                        colour_variants.append({
                            "title": title,
                            "handle": variant_handle,
                            "colour": colour,
                            "url": f"https://{store_domain}/products/{variant_handle}",
                            "image_urls": " | ".join([img.get("src", "") for img in product_data.get("images", [])[:3]]),
                            "price": price,
                            "vendor": product_data.get("vendor", ""),
                            "product_type": product_data.get("product_type", ""),
                            "sku": product_data.get("variants", [{}])[0].get("sku", "")
                        })
                        
                except Exception as e:
                    logger.info(f"Failed to fetch variant {variant_handle}: {e}")
                    continue
            
            logger.info(f"Found {len(colour_variants)} Hechter colour variants from HTML parsing")
            return colour_variants
            
        except Exception as e:
            logger.error(f"Error finding Hechter colour variants for {url}: {e}")
            return []
    
    def _is_likely_colour_variant(self, current_handle, variant_handle):
        """Check if a handle is likely a colour variant of the current product"""
        # Split handles into parts
        current_parts = current_handle.split("-")
        variant_parts = variant_handle.split("-")
        
        # Must have same number of parts (same product structure)
        if len(current_parts) != len(variant_parts):
            return False
        
        # Must share the same prefix (brand + style) and suffix (product type)
        # Colour is usually the 3rd part in Hechter handles
        if len(current_parts) >= 4:
            # Compare first 2 parts (brand + style) and last parts (product type)
            prefix_match = current_parts[:2] == variant_parts[:2]
            suffix_match = current_parts[3:] == variant_parts[3:]
            return prefix_match and suffix_match
        
        # Fallback: check if they share most parts
        same_parts = sum(1 for i, part in enumerate(current_parts) 
                        if i < len(variant_parts) and part == variant_parts[i])
        return same_parts >= len(current_parts) - 1  # Allow 1 difference (colour)
    
    def _extract_colour_from_handle(self, handle):
        """Extract colour name from product handle"""
        parts = handle.split("-")
        if len(parts) >= 3:
            # Colour is typically the 3rd part
            colour = parts[2].title()
            return colour
        return "Unknown"
    
    def find_colour_variants(self, handle, store_domain="hechter.com.au"):
        """
        Find true colour variants by matching handle patterns.
        Example: "jacque-business-navy-striped-cotton-shirt"
        Pattern: prefix + [colour] + suffix
        """
        try:
            parts = handle.split("-")
            if len(parts) < 4:
                return []  # Not enough parts for colour variant pattern
            
            # Remove the colour word (typically 3rd word) and match remaining skeleton
            prefix = "-".join(parts[:2])      # "jacque-business"
            suffix = "-".join(parts[-3:])     # "striped-cotton-shirt"
            
            logger.info(f"Finding colour variants for handle: {handle}")
            logger.info(f"Pattern: {prefix}-[colour]-{suffix}")
            
            all_variants = []
            page = 1
            
            while True:
                url = f"https://{store_domain}/products.json?limit=250&page={page}"
                products = self._get_json(url).get("products", [])
                
                if not products:
                    break
                
                for product in products:
                    h = product.get("handle", "")
                    # Must match BOTH prefix AND suffix to be a true colour sibling
                    if (h.startswith(prefix) and 
                        h.endswith(suffix) and 
                        h != handle and  # Exclude the original product
                        len(h.split("-")) == len(parts)):  # Same structure
                        
                        all_variants.append({
                            "title": product.get("title", ""),
                            "handle": product.get("handle", ""),
                            "url": f"https://{store_domain}/products/{product.get('handle', '')}",
                            "image_urls": " | ".join([img.get("src", "") for img in product.get("images", [])[:3]]),
                            "price": product.get("variants", [{}])[0].get("price", ""),
                            "vendor": product.get("vendor", ""),
                            "product_type": product.get("product_type", "")
                        })
                
                page += 1
                # Safety limit
                if page > 10:
                    break
            
            logger.info(f"Found {len(all_variants)} true colour variants")
            return all_variants
            
        except Exception as e:
            logger.error(f"Error finding colour variants for {handle}: {e}")
            return []

    def find_siblings(self, title, store_domain="hechter.com.au"):
        """Find sibling products using the first 2-3 words of the product name"""
        try:
            base = "+".join(title.split()[:3])  # e.g. "Lazio+Charcoal+Wool"
            url = f"https://{store_domain}/products.json?limit=20&q={base}"
            products = self._get_json(url).get("products", [])
            
            # Filter out the current product and return siblings
            siblings = []
            for product in products:
                if product.get("title", "") != title:
                    siblings.append({
                        "title": product.get("title", ""),
                        "handle": product.get("handle", ""),
                        "url": f"https://{store_domain}/products/{product.get('handle', '')}",
                        "image_urls": " | ".join([img.get("src", "") for img in product.get("images", [])[:3]])
                    })
            
            return siblings
        except Exception as e:
            logger.error(f"Error finding siblings for {title}: {e}")
            return []

    def search_by_name(self, query, store_domain="hechter.com.au"):
        """Search products by name using Shopify's search API"""
        try:
            url = f"https://{store_domain}/products.json?limit=10&q={query}"
            products = self._get_json(url).get("products", [])
            
            results = []
            for product in products:
                results.append({
                    "title": product.get("title", ""),
                    "handle": product.get("handle", ""),
                    "url": f"https://{store_domain}/products/{product.get('handle', '')}",
                    "image_urls": " | ".join([img.get("src", "") for img in product.get("images", [])[:3]]),
                    "price": product.get("variants", [{}])[0].get("price", ""),
                    "vendor": product.get("vendor", "")
                })
            
            return results
        except Exception as e:
            logger.error(f"Error searching by name {query}: {e}")
            return []

    def find_by_sku(self, sku, store_domain="hechter.com.au"):
        """Find product by SKU (slower - requires scanning variants)"""
        try:
            page = 1
            while True:
                url = f"https://{store_domain}/products.json?limit=250&page={page}"
                products = self._get_json(url).get("products", [])
                
                if not products:
                    break
                
                for product in products:
                    for variant in product.get("variants", []):
                        if variant.get("sku", "").upper() == sku.upper():
                            return {
                                "title": product.get("title", ""),
                                "handle": product.get("handle", ""),
                                "url": f"https://{store_domain}/products/{product.get('handle', '')}",
                                "image_urls": " | ".join([img.get("src", "") for img in product.get("images", [])[:3]]),
                                "price": variant.get("price", ""),
                                "vendor": product.get("vendor", ""),
                                "sku": variant.get("sku", "")
                            }
                page += 1
            
            return None
        except Exception as e:
            logger.error(f"Error finding by SKU {sku}: {e}")
            return None

    def scrape_all_products(self) -> List[Dict]:
        products_json = self.get_all_products_via_json()
        normalized = [self.normalize_product(p) for p in products_json]
        logger.info("Normalized %d products", len(normalized))
        return normalized
