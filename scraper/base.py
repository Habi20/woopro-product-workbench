import time
import logging
from abc import ABC, abstractmethod
from typing import List, Dict, Optional
import requests
from bs4 import BeautifulSoup
import re
import json

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/122.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.5",
    "Accept-Encoding": "gzip, deflate",
    "DNT": "1",
    "Connection": "keep-alive",
    "Upgrade-Insecure-Requests": "1",
}

def parse_price(price_text: str) -> Optional[Dict[str, str]]:
    """
    Parse price text into numeric value and currency.
    Returns dict with 'price' (float as str) and 'currency' if parseable.
    """
    if not price_text:
        return None
    cleaned = re.sub(r'[^\d.,$€£¥]', ' ', price_text).strip()
    if not cleaned:
        return None
    # Extract currency symbol
    currency_match = re.search(r'[$€£¥]', price_text)
    currency = currency_match.group(0) if currency_match else ''
    # Extract numeric value
    num_match = re.search(r'[\d.,]+', cleaned)
    if not num_match:
        return None
    num_str = num_match.group(0).replace(',', '')
    try:
        price_val = float(num_str)
        return {"price": str(price_val), "currency": currency}
    except ValueError:
        return None

class BaseStoreScraper(ABC):
    def __init__(self, base_url: str, delay: float = 1.0, timeout: int = 15, max_retries: int = 3):
        self.base_url = base_url.rstrip("/")
        self.session = requests.Session()
        self.session.headers.update(DEFAULT_HEADERS)
        self.delay = delay
        self.timeout = timeout
        self.max_retries = max_retries

    def _get_json(self, url: str) -> Dict:
        """Fetch and parse JSON from Shopify API endpoints."""
        logger.info("GET JSON %s", url)
        for attempt in range(self.max_retries):
            try:
                resp = self.session.get(url, timeout=self.timeout)
                resp.raise_for_status()
                time.sleep(self.delay)
                return resp.json()
            except requests.RequestException as e:
                logger.warning("Attempt %d failed for %s: %s", attempt + 1, url, e)
                if attempt == self.max_retries - 1:
                    raise
                time.sleep(2 ** attempt)  # exponential backoff
        raise RuntimeError("Unreachable")

    def _get(self, url: str) -> BeautifulSoup:
        logger.info("GET %s", url)
        for attempt in range(self.max_retries):
            try:
                resp = self.session.get(url, timeout=self.timeout)
                resp.raise_for_status()
                time.sleep(self.delay)
                return BeautifulSoup(resp.text, "lxml")
            except requests.RequestException as e:
                logger.warning("Attempt %d failed for %s: %s", attempt + 1, url, e)
                if attempt == self.max_retries - 1:
                    raise
                time.sleep(2 ** attempt)  # exponential backoff
        raise RuntimeError("Unreachable")

    @abstractmethod
    def get_product_urls(self) -> List[str]:
        """Return list of product page URLs."""
        ...

    @abstractmethod
    def parse_product_page(self, url: str) -> Dict:
        """Parse a product page and return a normalized dict."""
        ...

    def scrape_all_products(self) -> List[Dict]:
        all_urls = self.get_product_urls()
        logger.info("Found %d product URLs", len(all_urls))
        products = []
        for i, url in enumerate(all_urls, 1):
            try:
                product = self.parse_product_page(url)
                products.append(product)
                logger.info("Progress %d/%d: %s", i, len(all_urls), product.get("name", "Unknown"))
            except Exception as e:
                logger.exception("Failed to parse %s: %s", url, e)
        return products
