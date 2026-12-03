from typing import List, Dict
from urllib.parse import urljoin
from bs4 import BeautifulSoup

from .base import BaseStoreScraper, parse_price

class BostonScraper(BaseStoreScraper):
    def __init__(self, delay: float = 1.0):
        super().__init__("https://bostonclothing.com.au", delay=delay)

    def get_product_urls(self) -> List[str]:
        urls = set()
        page = 1
        while True:
            list_url = f"{self.base_url}/collections/all?page={page}"
            soup = self._get(list_url)
            product_links = soup.select("a[href*='/collections/all/products/']")
            if not product_links:
                break
            for a in product_links:
                href = a.get("href")
                if href and "/collections/all/products/" in href:
                    full = urljoin(self.base_url, href.split("?")[0])
                    urls.add(full)
            page += 1
        return sorted(urls)

    def parse_product_page(self, url: str) -> Dict:
        soup = self._get(url)

        # Name
        title_el = soup.find("h1")
        name = title_el.get_text(strip=True) if title_el else ""

        # Price handling (sale vs regular)
        price_elements = soup.select(".price, [class*='price-item'], .product__price")
        price_texts = [el.get_text(strip=True) for el in price_elements if el.get_text(strip=True)]
        price_raw = " | ".join(price_texts) if price_texts else ""
        parsed = parse_price(price_raw) if price_texts else None
        price = parsed["price"] if parsed else ""
        currency = parsed["currency"] if parsed else ""

        # Description
        desc_el = (
            soup.find(id="Product-description")
            or soup.select_one(".product-single__description")
            or soup.select_one("[itemprop='description']")
            or soup.select_one(".product__description")
        )
        description = desc_el.get_text("\n", strip=True) if desc_el else ""

        # Images: prioritize Shopify CDN product images
        image_urls = []
        img_tags = soup.select("img[src*='cdn.shopify.com']") or soup.find_all("img")
        for img in img_tags:
            src = img.get("src") or img.get("data-src") or ""
            if not src:
                continue
            if "products" in src and src not in image_urls:
                if src.startswith("//"):
                    src = "https:" + src
                elif src.startswith("/"):
                    src = urljoin(self.base_url, src)
                image_urls.append(src)

        # Optional fields if available
        sku = ""
        sku_el = soup.select_one("[itemprop='sku'], .product-sku, .variant-sku")
        if sku_el:
            sku = sku_el.get_text(strip=True)

        vendor = "Boston Clothing"
        vendor_el = soup.select_one("[itemprop='brand'], .product-vendor")
        if vendor_el:
            vendor = vendor_el.get_text(strip=True)

        product_type = ""
        type_el = soup.select_one("[itemprop='productType'], .product-type")
        if type_el:
            product_type = type_el.get_text(strip=True)

        tags = ""
        tags_el = soup.select_one(".product-tags")
        if tags_el:
            tags = ", ".join([tag.get_text(strip=True) for tag in tags_el.find_all("a")])

        available = "true"
        if soup.select_one(".sold-out, .product-unavailable, [data-sold-out='true']"):
            available = "false"

        return {
            "store": "Boston Clothing",
            "url": url,
            "handle": url.split("/products/")[-1].split("?")[0] if "/products/" in url else "",
            "name": name,
            "price_raw": price_raw,
            "price": price,
            "currency": currency,
            "description": description,
            "image_urls": " | ".join(image_urls),
            "sku": sku,
            "vendor": vendor,
            "product_type": product_type,
            "tags": tags,
            "available": available,
        }
