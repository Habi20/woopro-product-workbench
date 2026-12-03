from scraper.supplier_http import canonical_product_url, variant_available
import os
import threading
import json
import requests
from datetime import datetime
from flask import Flask, render_template, jsonify, request, send_from_directory
from flask_cors import CORS
from pathlib import Path
from bs4 import BeautifulSoup
import pandas as pd
import re

# Import SEO modules
from .seo.keywords import *
from .seo.generators import *
from .seo.utils import *
from .product_naming import colour_suffix_title
from .seo.profile_v2 import SPECIAL_CATEGORY, availability_flags, generate_v2

FABRIC_KEYWORDS = [
    'wool', 'polyester', 'cotton', 'linen', 'blend', 'tweed', 'cashmere',
    'velvet', 'seersucker', 'silk', 'viscose', 'rayon'
]

CARE_KEYWORDS = ['dry clean', 'machine wash', 'hand wash', 'cold wash']

# Size patterns for extraction - more precise patterns
SIZE_PATTERNS = {
    'numeric': r'\b(2[8-9]|3[0-9]|4[0-4])\b',  # 28-44 only (common clothing sizes)
    'waist_inseam': r'\b(2[8-9]|3[0-9]|4[0-4])x(2[8-9]|3[0-4])\b',  # 28x30 to 44x34
    'alpha_sizes': r'\b(XS|S|M|L|XL|XXL|3XL|4XL)\b',
    'uk_sizes': r'\b(\d{1,2})(?=\s*(?:UK|British))\b',
    'eu_sizes': r'\b(\d{2,3})(?=\s*(?:EU|European))\b'
}

# Helper functions for SEO generation
def _extract_attribute(text, keywords):
    """Find first matching keyword in text (longest match first)."""
    text_lower = text.lower()
    # Sort by length descending so 'forest green' matches before 'green'
    for kw in sorted(keywords, key=len, reverse=True):
        if kw in text_lower:
            return kw.title()
    return ''

def _extract_attribute_with_mapping(text, keywords, mappings):
    """Find first matching keyword and apply mappings for SEO customization."""
    text_lower = text.lower()
    # Sort by length descending so 'forest green' matches before 'green'
    for kw in sorted(keywords, key=len, reverse=True):
        if kw in text_lower:
            # Apply mapping if available, otherwise return the keyword
            mapped_value = mappings.get(kw.lower(), kw)
            return mapped_value.title()
    return ''

def _extract_bullets(description):
    """Extract bullet point features from description text."""
    bullets = []
    lines = description.replace('·', '\n·').split('\n')
    
    import re
    sku_pattern = re.compile(r'^[A-Z]+[0-9]+[A-Z]*[-\s]*[A-Z0-9]*')
    
    for line in lines:
        line = line.strip().lstrip('·').strip()
        
        # Skip if line is empty
        if not line:
            continue
            
        # Skip SKU lines (contains pattern like W26B734P-01)
        if sku_pattern.match(line):
            continue
            
        # Skip all-caps lines
        if line.isupper() and len(line) > 3:
            continue
            
        # Include valid bullet points
        if 4 < len(line) < 80 and line[0].isupper():
            bullets.append(line)
            
    return bullets[:8]  # cap at 8 bullets

def _extract_fabric(description):
    """Extract fabric composition string e.g. '100% Silk' or '50% Wool / 50% Polyester'."""
    # First try multi-material patterns like "50% Wool / 50% Polyester"
    match = re.search(r'(\d+%\s*\w+[\s/]+\d+%\s*\w+)', description, re.IGNORECASE)
    if match:
        return match.group(1)
    
    # Then try single material patterns like "100% Silk"
    match = re.search(r'(\d+%\s*\w+)', description, re.IGNORECASE)
    return match.group(1) if match else ''

# Import scrapers
from scraper.hechter_json import HechterJsonScraper
from scraper.boston_json import BostonJsonScraper

# Dashboard persistence + sync
try:
    from . import db as app_db
    from . import sync as supplier_sync
except ImportError:
    import db as app_db
    import sync as supplier_sync

# Import image processor (try relative import first)
try:
    from .image_processor import ImageProcessor, SIZE_PRESETS, FORMAT_OPTIONS, QUALITY_PRESETS
except ImportError:
    from image_processor import ImageProcessor, SIZE_PRESETS, FORMAT_OPTIONS, QUALITY_PRESETS

app = Flask(__name__)
CORS(app)

# Global state for progress
scraping_status = {
    "running": False,
    "stage": "",
    "progress": 0,
    "total": 0,
    "logs": [],
    "started_at": None,
    "finished_at": None,
    "results": {}
}

OUTPUT_DIR = Path(__file__).resolve().parent.parent / "output"
OUTPUT_DIR.mkdir(exist_ok=True)

# Initialize image processor
image_processor = ImageProcessor(str(OUTPUT_DIR / "images"))

def log_message(message):
    timestamp = datetime.now().strftime("%H:%M:%S")
    entry = f"[{timestamp}] {message}"
    scraping_status["logs"].append(entry)
    print(entry)

def scrape_async():
    try:
        scraping_status["running"] = True
        scraping_status["started_at"] = datetime.now().isoformat()
        scraping_status["logs"] = []
        
        # Hechter
        log_message("Starting Hechter scraper...")
        scraping_status["stage"] = "hechter"
        hechter = HechterJsonScraper(delay=0.5)
        hechter_products = hechter.scrape_all_products()
        scraping_status["results"]["hechter"] = len(hechter_products)
        
        # Save Hechter CSV
        import pandas as pd
        columns = ["store","url","handle","name","price_raw","price","currency","description","image_urls","sku","vendor","product_type","tags","available"]
        df = pd.DataFrame(hechter_products)
        for col in columns:
            if col not in df.columns:
                df[col] = ""
        df = df[columns]
        hechter_path = OUTPUT_DIR / "hechter_products.csv"
        df.to_csv(hechter_path, index=False, encoding="utf-8-sig")
        log_message(f"Saved {len(hechter_products)} Hechter products")
        
        # Boston
        log_message("Starting Boston scraper...")
        scraping_status["stage"] = "boston"
        boston = BostonJsonScraper(delay=0.5)
        boston_products = boston.scrape_all_products()
        scraping_status["results"]["boston"] = len(boston_products)
        
        # Save Boston CSV
        df = pd.DataFrame(boston_products)
        for col in columns:
            if col not in df.columns:
                df[col] = ""
        df = df[columns]
        boston_path = OUTPUT_DIR / "boston_products.csv"
        df.to_csv(boston_path, index=False, encoding="utf-8-sig")
        log_message(f"Saved {len(boston_products)} Boston products")
        
        # Combined
        log_message("Creating combined CSV...")
        all_products = hechter_products + boston_products
        df = pd.DataFrame(all_products)
        for col in columns:
            if col not in df.columns:
                df[col] = ""
        df = df[columns]
        combined_path = OUTPUT_DIR / "all_products.csv"
        df.to_csv(combined_path, index=False, encoding="utf-8-sig")
        scraping_status["results"]["combined"] = len(all_products)
        log_message(f"Saved {len(all_products)} total products")
        
        scraping_status["stage"] = "complete"
        scraping_status["progress"] = 100
        scraping_status["finished_at"] = datetime.now().isoformat()
    except Exception as e:
        log_message(f"Error: {str(e)}")
        scraping_status["stage"] = "error"
    finally:
        scraping_status["running"] = False

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/status")
def status():
    return jsonify(scraping_status)

@app.route("/api/start", methods=["POST"])
def start_scraping():
    if scraping_status["running"]:
        return jsonify({"error": "Scraping already in progress"}), 400
    
    # Reset status
    scraping_status.update({
        "running": False,
        "stage": "",
        "progress": 0,
        "total": 0,
        "logs": [],
        "started_at": None,
        "finished_at": None,
        "results": {}
    })
    
    # Start background thread
    thread = threading.Thread(target=scrape_async, daemon=True)
    thread.start()
    
    return jsonify({"message": "Scraping started"})

@app.route("/api/downloads")
def list_downloads():
    files = []
    for f in OUTPUT_DIR.glob("*.csv"):
        stat = f.stat()
        files.append({
            "name": f.name,
            "size": stat.st_size,
            "modified": datetime.fromtimestamp(stat.st_mtime).isoformat()
        })
    return jsonify(files)

@app.route("/api/download-images", methods=["POST"])
def download_product_images():
    """Download and resize product images with enhanced options"""
    try:
        data = request.get_json()
        image_urls = data.get("image_urls", [])  
        product_name = data.get("product_name", "product")
        preset = data.get("preset", "ecommerce")
        output_format = data.get("format", None)  
        quality = data.get("quality", None)  
        enhance = data.get("enhance", None)  
        generate_sizes = data.get("generate_sizes", True)
        
        if not image_urls:
            return jsonify({"error": "No image URLs provided"}), 400
        
        log_message(f"Downloading {len(image_urls)} images for {product_name}")
        
        # Get preset configuration
        preset_config = SIZE_PRESETS.get(preset, SIZE_PRESETS['ecommerce'])
        
        # Apply overrides if provided
        config = preset_config.copy()
        if output_format:
            config['format'] = output_format
        if quality:
            config['quality'] = quality
        if enhance is not None:
            config['enhance'] = enhance
        if not generate_sizes:
            config['sizes'] = []
        
        # Process images
        results = image_processor.process_product_images(image_urls, product_name, config)
        
        # Calculate counts for frontend
        original_count = len(results.get('original', []))
        resized_count = sum(len(sizes) for sizes in results.get('resized', {}).values())
        
        return jsonify({
            "success": True,
            "data": results,
            "original_count": original_count,
            "resized_count": resized_count,
            "config_used": {
                "preset": preset,
                "format": config['format'],
                "quality": config['quality'],
                "enhance": config.get('enhance', False)
            }
        })
        
    except Exception as e:
        log_message(f"Error downloading images: {str(e)}")
        return jsonify({"error": str(e)}), 500

@app.route("/api/size-presets")
def get_size_presets():
    """Get available size presets with full configuration"""
    return jsonify(SIZE_PRESETS)

@app.route("/api/format-options")
def get_format_options():
    """Get available format options"""
    return jsonify(FORMAT_OPTIONS)

@app.route("/api/quality-presets")
def get_quality_presets():
    """Get available quality presets"""
    return jsonify(QUALITY_PRESETS)

@app.route("/api/find-variants", methods=["POST"])
def find_product_variants():
    """Find colour variants/sibling products for a given product"""
    try:
        data = request.get_json()
        product_name = data.get("product_name")
        product_handle = data.get("product_handle")
        product_type = data.get("product_type")
        store = data.get("store")
        product_url = data.get("product_url")
        
        if not product_name or not store:
            return jsonify({"error": "Product name and store are required"}), 400
        
        log_message(f"Finding colour variants for {product_name} in {store}")
        
        # Get appropriate scraper
        if store == "Boston Clothing":
            scraper = BostonJsonScraper()
            store_domain = "bostonclothing.com.au"
        elif store == "Hechter Paris":
            scraper = HechterJsonScraper()
            store_domain = "hechter.com.au"
        else:
            return jsonify({"error": "Invalid store"}), 400
        
        # Use different methods for different stores
        if store == "Hechter Paris" and product_url:
            # Hechter: Parse HTML colour swatch links
            variants = scraper.find_hechter_colour_variants(product_url, store_domain)
            method = "html_parsing"
        elif product_handle:
            # Boston or fallback: Use handle-based pattern matching
            variants = scraper.find_colour_variants(product_handle, store_domain)
            method = "handle_pattern"
        else:
            # Fallback: Use old name-based method
            variants = scraper.find_siblings(product_name, store_domain)
            method = "name_search"
        
        # Safety check: only accept variants with same product type
        if product_type and variants:
            variants = [v for v in variants if v.get("product_type") == product_type]
            log_message(f"Filtered to {len(variants)} variants with matching product type: {product_type}")
        
        # Additional SKU-based grouping for better accuracy
        if variants and store == "Hechter Paris":
            variants = _group_by_sku_base(variants)
        
        log_message(f"Found {len(variants)} true colour variants using {method}")
        
        return jsonify({
            "success": True,
            "data": {
                "siblings": variants,
                "count": len(variants),
                "method": method
            }
        })
        
    except Exception as e:
        log_message(f"Error finding variants: {str(e)}")
        return jsonify({"error": str(e)}), 500

def _group_by_sku_base(variants):
    """Group variants by SKU base prefix for better accuracy"""
    try:
        # Group by SKU base (first segment before dash)
        sku_groups = {}
        for variant in variants:
            sku = variant.get("sku", "")
            if sku:
                base_sku = sku.split("-")[0]  # e.g., "W26DS723JB" from "W26DS723JB-11-37"
                if base_sku not in sku_groups:
                    sku_groups[base_sku] = []
                sku_groups[base_sku].append(variant)
        
        # Return the largest group (most likely to be true colour variants)
        if sku_groups:
            largest_group = max(sku_groups.values(), key=len)
            log_message(f"SKU grouping: found {len(largest_group)} variants with same SKU base")
            return largest_group
        
        return variants
    except Exception as e:
        log_message(f"Error in SKU grouping: {e}")
        return variants

def product_family_tokens(title):
    colours = sorted(COLOUR_KEYWORDS, key=len, reverse=True)
    pattern = r"\b(?:" + "|".join(map(re.escape, colours)) + r")\b"
    return re.findall(r"[a-z0-9]+", re.sub(pattern, " ", title.lower()))


@app.route("/api/search-product", methods=["POST"])
def search_product():
    """Search for products by name or SKU"""
    try:
        data = request.get_json()
        query = data.get("query", "").strip()
        store = data.get("store")
        search_type = data.get("type", "name")  # "name" or "sku"
        
        if not query or not store:
            return jsonify({"error": "Query and store are required"}), 400
        
        log_message(f"Searching for {search_type}: {query} in {store}")
        
        # Get appropriate scraper
        if store == "Boston Clothing":
            scraper = BostonJsonScraper()
            store_domain = "bostonclothing.com.au"
        elif store == "Hechter Paris":
            scraper = HechterJsonScraper()
            store_domain = "hechter.com.au"
        else:
            return jsonify({"error": "Invalid store"}), 400
        
        if search_type == "sku":
            # SKU search: scan all products for exact SKU match
            log_message("Performing full catalog scan for SKU search")
            products = []
            similar_products = []
            page = 1
            
            while True:
                url = f"https://{store_domain}/products.json?limit=250&page={page}"
                all_products = scraper._get_json(url).get("products", [])
                
                if not all_products:
                    break
                
                for product in all_products:
                    # Debug: Log product structure
                    log_message(f"DEBUG: Product data - Title: {product.get('title')}, Handle: {product.get('handle')}, URL: {product.get('url')}")
                    
                    for variant in product.get("variants", []):
                        sku = variant.get("sku", "") or ""
                        
                        # Skip if no SKU
                        if not sku:
                            continue
                        
                        # Check for exact match
                        if query.upper() == sku.upper():
                            # Add product if not already in results
                            if not any(p["handle"] == product["handle"] for p in products):
                                # Extract sizes from all variants
                                sizes = _extract_sizes_from_variants(product.get("variants", []))
                                # Construct URL from handle if not provided
                                product_url = product.get("url", "")
                                if not product_url and product.get("handle"):
                                    product_url = f"https://{store_domain}/products/{product.get('handle')}"
                                
                                log_message(f"DEBUG: Exact match - Constructed URL for {product.get('title')}: {product_url}")
                                
                                products.append({
                                    "title": product.get("title", ""),
                                    "handle": product.get("handle", ""),
                                    "sku": sku,
                                    "price": variant.get("price", ""),
                                    "available": _variant_is_available(variant),
                                    "sizes": sizes,
                                    "image": product.get("image", ""),
                                    "url": product_url,
                                    "vendor": product.get("vendor", "")
                                })
                                break  # Found matching variant, move to next product
                        
                        # Check for partial matches (for suggestions)
                        elif query.upper() in sku.upper() or any(part in sku.upper() for part in query.upper().split('-') if len(part) > 2):
                            if not any(p["handle"] == product["handle"] for p in products + similar_products):
                                # Extract sizes from all variants
                                sizes = _extract_sizes_from_variants(product.get("variants", []))
                                # Construct URL from handle if not provided
                                product_url = product.get("url", "")
                                if not product_url and product.get("handle"):
                                    product_url = f"https://{store_domain}/products/{product.get('handle')}"
                                
                                log_message(f"DEBUG: Similar product - Constructed URL for {product.get('title')}: {product_url}")
                                
                                similar_products.append({
                                    "title": product.get("title", ""),
                                    "handle": product.get("handle", ""),
                                    "sku": sku,
                                    "price": variant.get("price", ""),
                                    "available": _variant_is_available(variant),
                                    "sizes": sizes,
                                    "image": product.get("image", ""),
                                    "url": product_url,
                                    "vendor": product.get("vendor", "")
                                })
                                break  # Found similar variant, move to next product
                
                page += 1
                # Limit to prevent infinite loops
                if page > 10:
                    break
            
            # If no exact matches found, return similar products as suggestions
            if not products and similar_products:
                log_message(f"No exact SKU match found for '{query}'. Found {len(similar_products)} similar products")
                # Sort by relevance - exact prefix matches first
                similar_products.sort(key=lambda p: (
                    not (p.get("sku", "") or "").upper().startswith(query.upper()),  # Exact prefix first
                    len(p.get("sku", "")) - len(query)  # Then by shortest match
                ))
                products = similar_products[:20]  # Limit suggestions
            else:
                log_message(f"SKU search found {len(products)} matching products")
            
        else:
            # Name search: use Shopify's predictive search endpoint for better relevance
            import requests.utils
            family = product_family_tokens(query)
            search_query = " ".join(family) if len(family) >= 2 else query
            suggest_url = (
                f"https://{store_domain}/search/suggest.json"
                f"?q={requests.utils.quote(search_query)}"
                f"&resources[type]=product&resources[limit]=10"
            )
            
            suggest_data = scraper._get_json(suggest_url)
            suggest_products = suggest_data.get("resources", {}).get("results", {}).get("products", [])
            exact_family = [p for p in suggest_products if product_family_tokens(p.get("title", "")) == family]
            if exact_family:
                suggest_products = exact_family
            
            # Filter client-side for better relevance.
            # No per-product enrichment here - sizes/prices load when the
            # product is opened via scrape-single, keeping search fast.
            query_words = [w.lower() for w in search_query.split() if len(w) > 3]
            products = []
            
            for product in suggest_products:
                title = product.get("title", "").lower()
                matches = [w for w in query_words if w in title]
                if not query_words or len(matches) >= min(2, len(query_words)):  # Must match at least 2 significant words
                    handle = product.get("handle", "")
                    products.append({
                        "title": product.get("title", ""),
                        "handle": handle,
                        "url": f"https://{store_domain}/products/{handle}",
                        "image_urls": product.get("image", ""),
                        "price": product.get("price", ""),
                        "vendor": product.get("vendor", ""),
                        "product_type": product.get("type", ""),
                        "sizes": []
                    })
            
            log_message(f"Name search refined to {len(products)} relevant products from {len(suggest_products)} total")
        
        return jsonify({
            "success": True,
            "data": {
                "products": products,
                "count": len(products)
            }
        })
        
    except Exception as e:
        log_message(f"Error searching products: {str(e)}")
        code = getattr(e, "code", "search_error")
        response = jsonify({"error": str(e), "code": code, "retry_after": getattr(e, "retry_after", None)})
        if getattr(e, "retry_after", None):
            response.headers["Retry-After"] = str(e.retry_after)
        return response, (429 if code == "rate_limited" else 502)

@app.route("/api/product-sizes", methods=["POST"])
def get_product_sizes():
    """Get available sizes for a product by URL, SKU, or product name"""
    try:
        data = request.get_json()
        url = data.get("url", "")
        sku = data.get("sku", "")
        product_name = data.get("product_name", "")
        store = data.get("store", "")
        
        if not url and not sku and not product_name:
            return jsonify({"error": "Either URL, SKU, or product name is required"}), 400
        
        # If URL is provided, scrape directly
        if url:
            product_data = scrape_product_from_url(url)
            if "error" in product_data:
                return jsonify({"error": product_data["error"]}), 400
            return jsonify({
                "success": True,
                "data": {
                    "product_name": product_data.get("name", ""),
                    "sku": product_data.get("sku", ""),
                    "sizes": product_data.get("sizes", []),
                    "store": product_data.get("store", "")
                }
            })
        
        # For SKU or name search, use search functionality
        if not store:
            return jsonify({"error": "Store is required for SKU/name search"}), 400
        
        # Get appropriate scraper
        if store == "Boston Clothing":
            scraper = BostonJsonScraper()
            store_domain = "bostonclothing.com.au"
        elif store == "Hechter Paris":
            scraper = HechterJsonScraper()
            store_domain = "hechter.com.au"
        else:
            return jsonify({"error": "Invalid store"}), 400
        
        # Search for product
        search_type = "sku" if sku else "name"
        query = sku or product_name
        
        # Perform search (reuse existing search logic)
        if search_type == "sku":
            # SKU search
            products = []
            page = 1
            
            while True:
                url_search = f"https://{store_domain}/products.json?limit=250&page={page}"
                all_products = scraper._get_json(url_search).get("products", [])
                
                if not all_products:
                    break
                
                for product in all_products:
                    for variant in product.get("variants", []):
                        sku = variant.get("sku", "") or ""
                        if sku and query.upper() == sku.upper():
                            sizes = _extract_sizes_from_variants(product.get("variants", []))
                            return jsonify({
                                "success": True,
                                "data": {
                                    "product_name": product.get("title", ""),
                                    "sku": variant.get("sku", ""),
                                    "sizes": sizes,
                                    "store": store
                                }
                            })
                
                page += 1
                if page > 10:
                    break
            
            return jsonify({"error": f"No product found with SKU: {query}"}), 404
            
        else:
            # Name search
            import requests.utils
            words = query.split()
            refined = " ".join(words[:3])
            url_search = f"https://{store_domain}/products.json?limit=20&q={requests.utils.quote(refined)}"
            
            all_products = scraper._get_json(url_search).get("products", [])
            
            query_words = [w.lower() for w in query.split() if len(w) > 3]
            for product in all_products:
                title = product.get("title", "").lower()
                matches = [w for w in query_words if w in title]
                if not query_words or len(matches) >= min(2, len(query_words)):
                    sizes = _extract_sizes_from_variants(product.get("variants", []))
                    return jsonify({
                        "success": True,
                        "data": {
                            "product_name": product.get("title", ""),
                            "sku": product.get("variants", [{}])[0].get("sku", ""),
                            "sizes": sizes,
                            "store": store
                        }
                    })
            
            return jsonify({"error": f"No product found matching: {query}"}), 404
        
    except Exception as e:
        log_message(f"Error getting product sizes: {str(e)}")
        return jsonify({"error": str(e)}), 500

@app.route("/api/scrape-single", methods=["POST"])
def scrape_single_product():
    """Scrape a single product URL (from men-tool functionality)"""
    try:
        data = request.get_json()
        url = data.get("url")
        
        log_message(f"DEBUG: scrape-single received URL: {url}")
        
        if not url:
            return jsonify({"error": "URL is required"}), 400
        
        log_message(f"Scraping single product: {url}")
        
        # Use the men-tool scraper approach
        product_data = scrape_product_from_url(url)
        
        if "error" in product_data:
            log_message(f"Failed to scrape single product: {product_data['error']}")
            code = product_data.get("code", "supplier_error")
            status_code = {"rate_limited": 429, "invalid_url": 400, "not_found": 404, "timeout": 504}.get(code, 502)
            response = jsonify({"error": product_data["error"], "code": code, "retry_after": product_data.get("retry_after")})
            if product_data.get("retry_after"):
                response.headers["Retry-After"] = str(product_data["retry_after"])
            return response, status_code
        
        log_message(f"Successfully scraped: {product_data.get('name', 'Unknown')}")
        return jsonify({"success": True, "data": product_data})
        
    except Exception as e:
        log_message(f"Error scraping single product: {str(e)}")
        return jsonify({"error": str(e)}), 500

def _variant_is_available(variant):
    return variant_available(variant) is True

def _extract_sizes_from_variants(variants):
    sizes = set()
    for variant in variants or []:
        if variant_available(variant) is not True:
            continue
        for field in ("option1", "option2", "option3"):
            value = str(variant.get(field) or "").strip().upper()
            if re.fullmatch(r"(?:XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|[2-9]XL|1[0-2]XL|[2-7][0-9]|[2-7][0-9]\s*[X×]\s*[2-4][0-9])", value):
                sizes.add(value)
    alpha = ["XXXS", "XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"]
    def key(value):
        if value.isdigit():
            return (0, int(value), value)
        if value in alpha:
            return (1, alpha.index(value), value)
        if re.fullmatch(r"\d+XL", value):
            return (1, int(value[:-2])+6, value)
        return (2, 0, value)
    return sorted(sizes, key=key)

def scrape_product_from_url(url):
    """Extract product data from a URL using JSON API when possible, fallback to HTML"""
    
    try:
        url = canonical_product_url(url)
    except ValueError as exc:
        return {"error": str(exc), "code": "invalid_url"}

    # Extract store and handle from URL
    if "hechter.com.au" in url:
        store = "Hechter Paris"
        scraper = HechterJsonScraper()
    elif "bostonclothing.com.au" in url:
        store = "Boston Clothing"
        scraper = BostonJsonScraper()
    else:
        return {
            "error": f"Unsupported store. Only hechter.com.au and bostonclothing.com.au are supported. Got: {url.split('/')[2] if '/' in url else 'unknown'}",
            "supported_stores": ["hechter.com.au", "bostonclothing.com.au"]
        }
    
    # Try using the scraper's single product method
    try:
        print(f"Debug: Using {store} scraper for single product")
        product_data = scraper.scrape_single_product(url)
        
        if "error" in product_data:
            print(f"Debug: Scraper error: {product_data['error']}")
            return product_data
        
        variants = product_data.get("variants", [])
        sizes = _extract_sizes_from_variants(variants)

        # Convert to our standard format
        image_urls = product_data.get("image_urls", "")
        # Fix: Handle image URLs properly - split by " | " and filter out empty strings
        images = [url.strip() for url in image_urls.split(" | ") if url.strip()] if image_urls else []
        
        return {
            "name": product_data.get("name", ""),
            "sku": product_data.get("sku", ""),
            "price": product_data.get("price", ""),
            "compare_at_price": product_data.get("compare_at_price"),
            "color": "",
            "fit": "",
            "features": product_data.get("tags", "").split(", ") if product_data.get("tags") else [],
            "occasions": [],
            "brand": product_data.get("vendor", store),
            "material": "",
            "pattern": "",
            "images": images,
            "category": product_data.get("product_type", ""),
            "description": product_data.get("description", ""),
            "bullets": [item.get_text(" ", strip=True) for item in BeautifulSoup(
                product_data.get("body_html") or "", "html.parser").select("li")],
            "url": url,
            "handle": product_data.get("handle", ""),
            "store": store,
            "available": product_data.get("available", "false"),
            "total_stock": product_data.get("total_stock"),
            "variants": variants,
            "sizes": sizes
        }
        
    except Exception as e:
        print(f"Debug: Scraper method failed: {e}")
        # Fallback to HTML scraping
        return {"error": str(e), "code": getattr(e, "code", "supplier_error")}

def extract_from_json_api(product_json, store, url):
    """Extract product data from Shopify JSON API response"""
    print("Debug: Successfully fetched from JSON API")
    
    product_data = {
        "name": product_json.get("title", ""),
        "sku": "",
        "price": "",
        "color": "",
        "fit": "",
        "features": [],
        "occasions": [],
        "brand": store,
        "material": "",
        "pattern": "",
        "images": [],
        "category": product_json.get("product_type", ""),
        "description": "",
        "url": url,
        "store": store
    }
    
    # Extract description (strip HTML)
    body_html = product_json.get("body_html", "")
    if body_html:
        import re
        product_data["description"] = re.sub(r"<[^>]+>", "", body_html).strip()
    
    # Extract images
    images = []
    for img in product_json.get("images", []):
        src = img.get("src", "")
        if src:
            if src.startswith("//"):
                src = "https:" + src
            images.append(src)
    product_data["images"] = images[:5]
    
    # Extract variant info (price, SKU, etc.)
    variants = product_json.get("variants", [])
    if variants:
        variant = variants[0]  # Use first variant
        product_data["price"] = str(variant.get("price", ""))
        product_data["compare_at_price"] = variant.get("compare_at_price")
        product_data["sku"] = variant.get("sku", "")
        
        # Extract color from variant option
        option1 = variant.get("option1", "")
        option2 = variant.get("option2", "")
        option3 = variant.get("option3", "")
        
        # Try to find color in options
        colors = ['black', 'white', 'navy', 'blue', 'grey', 'gray', 'brown', 'beige', 'charcoal', 'khaki', 'red', 'green', 'burgundy']
        for option in [option1, option2, option3]:
            if option:
                option_lower = option.lower()
                for color in colors:
                    if color in option_lower:
                        product_data["color"] = option
                        break
                if product_data["color"]:
                    break
    
    # Extract tags as features
    tags = product_json.get("tags", "")
    if tags:
        if isinstance(tags, str):
            product_data["features"] = [tag.strip() for tag in tags.split(",")]
        elif isinstance(tags, list):
            product_data["features"] = tags
    
    # Extract sizes from variants
    product_data["sizes"] = _extract_sizes_from_variants(variants)
    
    print(f"Debug: JSON extraction - Name: '{product_data['name']}', Price: '{product_data['price']}', Images: {len(product_data['images'])}, Sizes: {len(product_data['sizes'])}")
    
    return product_data

def scrape_from_html_fallback(url, store):
    """Fallback HTML scraping when JSON API fails"""
    print("Debug: Using HTML fallback scraping")
    
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.9',
        'Accept-Language': 'en-US,en;q=0.9,en-GB;q=0.8,en;q=0.7',
        'Accept-Encoding': 'gzip, deflate, br',
        'DNT': '1',
        'Connection': 'keep-alive',
        'Upgrade-Insecure-Requests': '1',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'none',
        'Cache-Control': 'max-age=0',
        'sec-ch-ua': '"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"',
        'sec-ch-ua-mobile': '?0',
        'sec-ch-ua-platform': '"Windows"'
    }
    
    # Try to get the page content
    try:
        response = requests.get(url, headers=headers, timeout=10, allow_redirects=True)
        response.raise_for_status()
        page_content = response.text
    except Exception as e:
        print(f"Debug: HTML fallback failed: {e}")
        return {"error": f"Failed to fetch page: {str(e)}"}
    
    soup = BeautifulSoup(page_content, 'html.parser')
    
    # Debug: Log what we're seeing
    print(f"Debug: HTML fallback - Page title: {soup.title.string if soup.title else 'No title'}")
    print(f"Debug: HTML fallback - Page content length: {len(page_content)} characters")
    
    # Initialize product data
    product_data = {
        "name": "",
        "sku": "",
        "price": "",
        "color": "",
        "fit": "",
        "features": [],
        "occasions": [],
        "brand": store,
        "material": "",
        "pattern": "",
        "images": [],
        "category": "",
        "description": "",
        "url": url,
        "store": store,
        "sizes": []
    }
    
    # Extract basic product info with enhanced selectors
    # Name
    name_selectors = [
        'h1', '.product-title', '.product_name', '.product-name',
        '[itemprop="name"]', '.product-single__title', '.product__title',
        '.product-page-title', '.product-detail-title', '.product-main-title',
        '.product-page__title', '.product-detail__title', '.product-info h1'
    ]
    for selector in name_selectors:
        element = soup.select_one(selector)
        if element:
            name_text = element.get_text(strip=True)
            if name_text and len(name_text) > 0:
                product_data["name"] = name_text
                print(f"Debug: HTML fallback - Found name: {name_text}")
                break
    
    # Price
    price_selectors = [
        '.price', '[itemprop="price"]', '.product-price',
        '.current-price', '.amount', '[class*="price-item"]',
        '.product-price-current', '.price-sale', '.price-regular',
        '[data-price]', '.price-item', '.money'
    ]
    for selector in price_selectors:
        elements = soup.select(selector)
        for element in elements:
            price_text = element.get_text(strip=True)
            if price_text and len(price_text) > 0 and any(c.isdigit() for c in price_text):
                product_data["price"] = price_text
                print(f"Debug: HTML fallback - Found price: {price_text}")
                break
        if product_data["price"]:
            break
    
    # Description
    desc_selectors = [
        '[itemprop="description"]', '.product-description',
        '.product-single__description', '.description',
        '#product-description', '.product__description',
        '.product-detail-description', '.product-info-description',
        '.product-short-description', '.product-excerpt'
    ]
    for selector in desc_selectors:
        element = soup.select_one(selector)
        if element:
            desc_text = element.get_text(strip=True)
            if desc_text and len(desc_text) > 10:
                product_data["description"] = desc_text
                print(f"Debug: HTML fallback - Found description: {desc_text[:100]}...")
                break
    
    # Images - Enhanced extraction
    images = []
    
    # Method 1: Look for Shopify CDN images
    shopify_images = soup.select('img[src*="cdn.shopify.com"]')
    print(f"Debug: HTML fallback - Found {len(shopify_images)} Shopify CDN images")
    
    for img in shopify_images:
        src = img.get('src') or img.get('data-src')
        if src and ('jpg' in src or 'png' in src or 'webp' in src):
            if src.startswith('//'):
                src = 'https:' + src
            elif src.startswith('/'):
                base_url = "https://hechter.com.au" if "hechter" in url else "https://bostonclothing.com.au"
                src = base_url + src
            if src not in images:
                images.append(src)
    
    product_data["images"] = images[:5]
    
    # Try to extract sizes from HTML (look for size selectors, dropdowns, etc.)
    try:
        size_elements = soup.select('[data-option="option1"], [data-option="option2"], [data-option="option3"], .variant-input, .swatch, .size-option')
        html_sizes = set()
        for element in size_elements:
            size_text = element.get_text(strip=True)
            if size_text:
                # Check if it matches size patterns
                import re
                if re.search(SIZE_PATTERNS['numeric'], size_text) or \
                   re.search(SIZE_PATTERNS['alpha_sizes'], size_text, re.IGNORECASE) or \
                   re.search(SIZE_PATTERNS['waist_inseam'], size_text):
                    html_sizes.add(size_text.strip())
        
        if html_sizes:
            product_data["sizes"] = sorted(list(html_sizes), key=lambda s: (int(s) if s.isdigit() else (0, s)))
            print(f"Debug: HTML fallback - Found sizes from HTML: {product_data['sizes']}")
    
    except Exception as e:
        print(f"Debug: HTML fallback - Could not extract sizes: {e}")
    
    print(f"Debug: HTML fallback - Total images found: {len(images)}")
    
    print(f"Debug: HTML fallback final - Name: '{product_data['name']}', Price: '{product_data['price']}', Sizes: {len(product_data['sizes'])}")
    
    return product_data

@app.route("/download/<filename>")
def download_file(filename):
    return send_from_directory(str(OUTPUT_DIR), filename, as_attachment=True)

# Extract care instruction
def _extract_care(description):
    """Extract care instruction."""
    desc_lower = description.lower()
    for kw in CARE_KEYWORDS:
        if kw in desc_lower:
            return kw.title() + ' Only'
    return ''

def _clean_sku(sku):
    """Clean SKU: remove trailing letters and variant suffix"""
    if not sku:
        return ''
    
    # Step 1: Take everything before the first hyphen
    sku_base = sku.split('-')[0]
    
    # Step 2: Strip only trailing uppercase letters at the very end
    import re
    sku_base = re.sub(r'[A-Z]+$', '', sku_base)
    
    return sku_base

def _build_description(name, colour, style, garment, vendor, fabric, care, bullets):
    """Assemble SEO-optimised WooCommerce product description."""

    colour_str  = colour or 'Classic'
    style_str   = style  or 'Tailored'
    garment_str = garment or 'Menswear'

    intro = (
        f"Elevate your wardrobe with the <strong>{name}</strong> - "
        f"a {style_str.lower()} men's {colour_str.lower()} {garment_str.lower()} "
        f"designed for business, formal, and smart-casual occasions."
    )

    if fabric:
        # Check if it's a single material (100% X) or a blend
        if '%' in fabric and '/' not in fabric:
            # Single material like "100% Silk"
            fabric_line = (
                f"Crafted from premium {fabric}, this {garment_str.lower()} "
                f"delivers lasting comfort and a sharp, polished finish."
            )
        else:
            # Multi-material blend like "50% Wool / 50% Polyester"
            fabric_line = (
                f"Crafted from a premium {fabric} blend, this {garment_str.lower()} "
                f"delivers lasting comfort and a sharp, polished finish."
            )
    else:
        fabric_line = (
            f"Built for the modern man, this {garment_str.lower()} offers a sharp "
            f"silhouette and premium finish for any occasion."
        )

    # Fix bullet HTML builder
    bullets_html = '\n'.join([f'<li>{b}</li>' for b in bullets])
    bullet_block = f'<ul>\n{bullets_html}\n</ul>' if bullets_html else ''

    return f"""<p>{intro}</p>
<p>{fabric_line}</p>
{bullet_block}"""

# SEO Title & Description Generator
@app.route('/api/generate-seo', methods=['POST'])
def generate_seo():
    """
    Generate SEO-optimised title and description from scraped product data.
    Uses internal template logic only - no external APIs.
    """
    data = request.json
    name        = data.get('name', '')
    sku         = data.get('sku', '')
    description = data.get('description', '')
    vendor      = data.get('vendor', '')
    product_type = data.get('product_type', '')
    tags        = data.get('tags', [])  # list of strings
    requested_profile = data.get('profile') or os.environ.get('SEO_PROFILE_DEFAULT', 'v2')

    # Extract key attributes from name/description with mappings for distinct branding
    colour   = _extract_attribute_with_mapping(name, COLOUR_KEYWORDS, COLOR_MAPPINGS)
    style    = _extract_attribute(name + ' ' + description, STYLE_KEYWORDS)
    garment  = _extract_attribute_with_mapping(name, GARMENT_KEYWORDS, GARMENT_MAPPINGS) or product_type

    # Apply color mapping to product name for description consistency
    name_for_description = name
    if colour and colour.lower() != 'classic':
        # Replace original color with mapped color in the product name
        for original_color, mapped_color in COLOR_MAPPINGS.items():
            if original_color.lower() in name.lower():
                name_for_description = name.lower().replace(original_color.lower(), mapped_color.lower())
                # Capitalize properly
                name_for_description = ' '.join(word.capitalize() if word.lower() != mapped_color.lower() else mapped_color.capitalize() 
                                              for word in name_for_description.split())
                break

    # Clean SKU - remove trailing letters and variant suffix
    sku_clean = _clean_sku(sku)

    # Build SEO Title using modular generators
    special_series = is_special_series(name)

    # Special series retain their established v1 formats regardless of switch.
    if requested_profile == 'v2' and not special_series:
        v2_data = dict(data)
        v2_data.update({
            'name': name, 'sku': sku, 'description': description,
            'vendor': vendor, 'product_type': product_type, 'tags': tags,
            'variants': data.get('variants', []),
        })
        result = generate_v2(v2_data)
        result['profile'] = 'v2'
        return jsonify(result)
    
    if special_series == 'millis':
        seo_title = generate_millis_seo_title(name, colour, sku_clean)
    elif special_series == 'liberty_business':
        seo_title = generate_liberty_business_seo_title(name, colour)
    elif special_series == 'lazio':
        seo_title = generate_lazio_seo_title(name, colour)
    else:
        # Standard SEO title generation for non-special series products
        # Start with the original product title as base
        seo_title_base = name
        
        # Apply color mapping if needed (e.g., sand -> beige)
        if colour and colour.lower() != 'classic':
            for original_color, mapped_color in COLOR_MAPPINGS.items():
                if original_color.lower() in seo_title_base.lower():
                    seo_title_base = seo_title_base.lower().replace(original_color.lower(), mapped_color.lower())
                    # Capitalize properly
                    seo_title_base = ' '.join(word.capitalize() if word.lower() != mapped_color.lower() else mapped_color.capitalize() 
                                             for word in seo_title_base.split())
                    break
        
        # Apply garment mapping if needed (e.g., waistcoat -> vest)
        if garment and garment.lower() != 'menswear':
            for original_garment, mapped_garment in GARMENT_MAPPINGS.items():
                if original_garment.lower() in seo_title_base.lower():
                    seo_title_base = seo_title_base.lower().replace(original_garment.lower(), mapped_garment.lower())
                    # Capitalize properly
                    seo_title_base = ' '.join(word.capitalize() if word.lower() != mapped_garment.lower() else mapped_garment.capitalize() 
                                             for word in seo_title_base.split())
                    break
        
        # Remove redundant SKU if already in title (avoid duplication)
        if sku_clean and sku_clean.lower() in seo_title_base.lower():
            sku_clean = ''
        
        # Add SKU at the end if not already present and meaningful
        if sku_clean:
            seo_title = f"{seo_title_base} {sku_clean}"
        else:
            seo_title = seo_title_base
        
        # Ensure important descriptors like "Printed" are preserved
        # If original title contains "printed" but it was lost, restore it
        if 'printed' in name.lower() and 'printed' not in seo_title.lower():
            # Find where to insert "Printed" - typically before the garment type
            words = seo_title.split()
            for i, word in enumerate(words):
                if word.lower() in ['shirt', 'chino', 'trousers', 'jacket', 'blazer']:
                    words.insert(i, 'Printed')
                    break
            seo_title = ' '.join(words)

        # Isolated enhancement (web/product_naming.py): move colour to the end
        # for consistent naming across colour variants. New generations only;
        # disable via COLOUR_SUFFIX_ENABLED in product_naming.py.
        seo_title = colour_suffix_title(seo_title, colour)

    # Build SEO Description using modular generators
    if special_series == 'lazio':
        product_data = {
            'name': name,
            'colour': colour,
            'material': '',
            'description': description
        }
        seo_description = generate_lazio_seo_description(product_data)
    else:
        # Standard description generation for non-Lazio products
        bullet_points = _extract_bullets(description)
        fabric        = _extract_fabric(description)
        care          = _extract_care(description)

        seo_description = _build_description(
            name=name_for_description,
            colour=colour,
            style=style,
            garment=garment,
            vendor=vendor,
            fabric=fabric,
            care=care,
            bullets=bullet_points
        )

    # Fix Issue 4: Generate meta description from first sentence of SEO description
    import re
    # Remove HTML tags and get first sentence
    text_only = re.sub(r'<[^>]+>', '', seo_description)
    first_sentence = text_only.split('.')[0] + '.' if text_only.split('.') else text_only
    meta_description = first_sentence[:160].rstrip() + ('...' if len(first_sentence) > 160 else '')

    return jsonify({
        'seo_title': seo_title,
        'seo_description': seo_description,
        'meta_title': seo_title[:60],           # Google title limit
        'meta_description': meta_description,
        'profile': 'v1',
        'seo_profile_version': '1',
        'focus_keyphrase': '',
        'trace': {'family': {'matched': 'special_series' if special_series else 'v1_standard',
                             'why': 'special series is locked to v1' if special_series else 'v1 default'},
                  'rule': 'v1', 'facts_used': [], 'facts_missing': [],
                  'occasion_words_allowed': [], 'occasion_words_blocked': [],
                  'title_parts': {}, 'flags': availability_flags(data.get('variants')) if special_series else [],
                  **({'category': SPECIAL_CATEGORY[special_series],
                      'category_rule': 'v2 special-series category mapping'} if special_series else {})}
    })

# ---------------------------------------------------------------------------
# Supplier Arrivals Dashboard & Listing Workspace
# ---------------------------------------------------------------------------

app_db.init_db()

_sync_state = {"running": False, "supplier": None, "result": None}


def _listing_status_map(product_ids):
    """Return {product_id: listing dict} for the given product ids."""
    if not product_ids:
        return {}
    placeholders = ",".join("?" for _ in product_ids)
    rows = app_db.query(
        f"SELECT * FROM listings WHERE product_id IN ({placeholders})", tuple(product_ids)
    )
    return {r["product_id"]: app_db.row_to_dict(r) for r in rows}


@app.route("/api/dashboard/products")
def dashboard_products():
    """List supplier products with tab filtering."""
    tab = request.args.get("tab", "all")
    supplier = request.args.get("supplier", "")
    q = request.args.get("q", "").strip()

    where, params = [], []
    if supplier in supplier_sync.SUPPLIERS:
        where.append("p.supplier = ?")
        params.append(supplier)

    if tab == "hechter":
        where.append("p.supplier = 'Hechter Paris'")
    elif tab == "boston":
        where.append("p.supplier = 'Boston Clothing'")
    elif tab == "saved":
        where.append("l.status = 'saved'")
    elif tab == "listed":
        where.append("l.status = 'listed'")
    elif tab == "needs_review":
        where.append("""EXISTS (SELECT 1 FROM change_events ce
                        WHERE ce.product_id = p.id AND ce.acknowledged = 0)""")

    if q:
        where.append("(p.title LIKE ? OR p.style_ref LIKE ? OR p.handle LIKE ?)")
        like = f"%{q}%"
        params += [like, like, like]

    where_sql = ("WHERE " + " AND ".join(where)) if where else ""
    join = "LEFT JOIN listings l ON l.product_id = p.id"

    rows = app_db.query(
        f"""SELECT p.*, l.status AS listing_status, l.listing_title
            FROM products p {join} {where_sql}
            ORDER BY p.last_seen_at DESC LIMIT 500""",
        tuple(params),
    )

    products = []
    for r in rows:
        d = app_db.row_to_dict(r)
        d.pop("raw_json", None)
        d.pop("body_html", None)
        products.append(d)

    counts = {
        "all": app_db.query_one("SELECT COUNT(*) c FROM products")["c"],
        "hechter": app_db.query_one("SELECT COUNT(*) c FROM products WHERE supplier='Hechter Paris'")["c"],
        "boston": app_db.query_one("SELECT COUNT(*) c FROM products WHERE supplier='Boston Clothing'")["c"],
        "saved": app_db.query_one("SELECT COUNT(*) c FROM listings WHERE status='saved'")["c"],
        "listed": app_db.query_one("SELECT COUNT(*) c FROM listings WHERE status='listed'")["c"],
        "needs_review": app_db.query_one(
            """SELECT COUNT(DISTINCT ce.product_id) c FROM change_events ce
               WHERE ce.acknowledged = 0"""
        )["c"],
    }

    return jsonify({"success": True, "data": {"products": products, "counts": counts}})


@app.route("/api/dashboard/product/<int:product_id>")
def dashboard_product_detail(product_id):
    """Full product detail for the listing workspace."""
    row = app_db.query_one("SELECT * FROM products WHERE id=?", (product_id,))
    if not row:
        return jsonify({"error": "Product not found"}), 404
    product = app_db.row_to_dict(row)

    variants = [app_db.row_to_dict(r) for r in app_db.query(
        "SELECT * FROM variants WHERE product_id=? ORDER BY position", (product_id,)
    )]
    images = [app_db.row_to_dict(r) for r in app_db.query(
        "SELECT * FROM images WHERE product_id=? ORDER BY position", (product_id,)
    )]
    listing = app_db.query_one("SELECT * FROM listings WHERE product_id=?", (product_id,))
    duplicates = _find_duplicates(product_id)

    return jsonify({"success": True, "data": {
        "product": product,
        "variants": variants,
        "images": images,
        "listing": app_db.row_to_dict(listing),
        "duplicates": duplicates,
    }})


def _find_duplicates(product_id):
    """Duplicate signals: barcode, exact SKU, style+colour. Title similarity is weak."""
    product = app_db.query_one("SELECT * FROM products WHERE id=?", (product_id,))
    if not product:
        return []
    dupes = []

    # Barcode matches (across all products/variants)
    barcodes = [r["barcode"] for r in app_db.query(
        """SELECT DISTINCT v.barcode FROM variants v JOIN products p ON p.id=v.product_id
           WHERE p.id=? AND v.barcode IS NOT NULL AND v.barcode != ''""", (product_id,))]
    for bc in barcodes:
        rows = app_db.query(
            """SELECT DISTINCT p.id, p.title, p.supplier, v.sku FROM variants v
               JOIN products p ON p.id=v.product_id
               WHERE v.barcode=? AND p.id!=?""", (bc, product_id))
        for r in rows:
            dupes.append({"type": "barcode", "matched": r["sku"], "product_id": r["id"],
                          "title": r["title"], "supplier": r["supplier"]})

    # Exact SKU matches
    skus = [r["sku"] for r in app_db.query(
        "SELECT DISTINCT sku FROM variants WHERE product_id=? AND sku IS NOT NULL AND sku!=''",
        (product_id,))]
    for sku in skus:
        rows = app_db.query(
            """SELECT DISTINCT p.id, p.title, p.supplier FROM variants v
               JOIN products p ON p.id=v.product_id
               WHERE v.sku=? AND p.id!=?""", (sku, product_id))
        for r in rows:
            dupes.append({"type": "exact_sku", "matched": sku, "product_id": r["id"],
                          "title": r["title"], "supplier": r["supplier"]})

    # Style + colour combination matches
    if product["style_ref"] and product["colour"]:
        rows = app_db.query(
            """SELECT id, title, supplier FROM products
               WHERE style_ref=? AND colour=? AND id!=?""",
            (product["style_ref"], product["colour"], product_id))
        for r in rows:
            dupes.append({"type": "style_colour", "matched": f"{product['style_ref']} / {product['colour']}",
                          "product_id": r["id"], "title": r["title"], "supplier": r["supplier"]})

    # Imported listings (already on our site)
    for sku in skus:
        rows = app_db.query(
            "SELECT sku, source FROM imported_listings WHERE sku=?", (sku,))
        for r in rows:
            dupes.append({"type": "already_listed_import", "matched": r["sku"],
                          "product_id": None, "title": f"Imported ({r['source']})", "supplier": ""})

    # Title similarity - weak signal only
    title_words = [w for w in (product["title"] or "").lower().split() if len(w) > 3]
    if len(title_words) >= 2:
        like = f"%{title_words[0]}%"
        rows = app_db.query(
            """SELECT id, title, supplier FROM products
               WHERE id!=? AND lower(title) LIKE ? LIMIT 20""", (product_id, like))
        for r in rows:
            rt = (r["title"] or "").lower()
            score = sum(1 for w in title_words if w in rt)
            if score >= len(title_words) - 1:
                dupes.append({"type": "similar_title", "matched": r["title"],
                              "product_id": r["id"], "title": r["title"], "supplier": r["supplier"]})

    return dupes


@app.route("/api/dashboard/alerts")
def dashboard_alerts():
    """Unacknowledged change events across all products."""
    rows = app_db.query(
        """SELECT ce.*, p.title, p.supplier, p.url
           FROM change_events ce JOIN products p ON p.id = ce.product_id
           WHERE ce.acknowledged = 0
           ORDER BY ce.detected_at DESC LIMIT 200""")
    return jsonify({"success": True, "data": [app_db.row_to_dict(r) for r in rows]})


@app.route("/api/dashboard/alerts/acknowledge", methods=["POST"])
def dashboard_acknowledge():
    data = request.get_json() or {}
    event_id = data.get("event_id")
    product_id = data.get("product_id")
    if event_id:
        app_db.execute("UPDATE change_events SET acknowledged=1 WHERE id=?", (event_id,))
    elif product_id:
        app_db.execute("UPDATE change_events SET acknowledged=1 WHERE product_id=?", (product_id,))
    else:
        app_db.execute("UPDATE change_events SET acknowledged=1")
    return jsonify({"success": True})


@app.route("/api/dashboard/scans")
def dashboard_scans():
    rows = app_db.query("SELECT * FROM scan_runs ORDER BY started_at DESC LIMIT 50")
    return jsonify({"success": True, "data": [app_db.row_to_dict(r) for r in rows]})


@app.route("/api/dashboard/sync", methods=["POST"])
def dashboard_sync():
    """Trigger a supplier sync in a background thread."""
    if _sync_state["running"]:
        return jsonify({"error": "Sync already running", "state": _sync_state}), 409
    data = request.get_json() or {}
    supplier = data.get("supplier", "all")

    targets = list(supplier_sync.SUPPLIERS) if supplier == "all" else [supplier]
    if supplier != "all" and supplier not in supplier_sync.SUPPLIERS:
        return jsonify({"error": "Invalid supplier"}), 400

    def run():
        _sync_state["running"] = True
        results = []
        for s in targets:
            _sync_state["supplier"] = s
            results.append(supplier_sync.sync_supplier(s, log=log_message))
        _sync_state["result"] = results
        _sync_state["running"] = False
        _sync_state["supplier"] = None

    threading.Thread(target=run, daemon=True).start()
    return jsonify({"success": True, "message": f"Sync started for {', '.join(targets)}"})


@app.route("/api/dashboard/sync-status")
def dashboard_sync_status():
    return jsonify({"success": True, "data": _sync_state})


@app.route("/api/dashboard/listing/<int:product_id>/save", methods=["POST"])
def dashboard_save_listing(product_id):
    """Save listing draft. Never touches supplier (products) data."""
    data = request.get_json() or {}
    now = app_db.utcnow()

    existing = app_db.query_one("SELECT id FROM listings WHERE product_id=?", (product_id,))
    fields = {
        "listing_title": data.get("listing_title"),
        "listing_description": data.get("listing_description"),
        "features": json.dumps(data.get("features", [])),
        "category": data.get("category"),
        "tags": data.get("tags"),
        "seo_title": data.get("seo_title"),
        "seo_description": data.get("seo_description"),
        "meta_title": data.get("meta_title"),
        "meta_description": data.get("meta_description"),
        "seo_profile": data.get("seo_profile"),
        "seo_profile_version": data.get("seo_profile_version"),
        "generated_at": data.get("generated_at"),
        "focus_keyphrase": data.get("focus_keyphrase"),
        "my_price": data.get("my_price"),
        "selected_image_ids": json.dumps(data.get("selected_image_ids", [])),
        "selected_variant_ids": json.dumps(data.get("selected_variant_ids", [])),
        "destination_url": data.get("destination_url"),
        "notes": data.get("notes"),
    }

    if existing:
        sets = ", ".join(f"{k}=?" for k in fields)
        app_db.execute(
            f"UPDATE listings SET {sets}, updated_at=? WHERE product_id=?",
            tuple(fields.values()) + (now, product_id),
        )
    else:
        app_db.execute(
            """INSERT INTO listings (product_id, status, created_at, updated_at,
               listing_title, listing_description, features, category, tags,
               seo_title, seo_description, meta_title, meta_description,
               seo_profile, seo_profile_version, generated_at, focus_keyphrase, my_price,
               selected_image_ids, selected_variant_ids, destination_url, notes)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (product_id, "saved", now, now,
             fields["listing_title"], fields["listing_description"], fields["features"],
             fields["category"], fields["tags"], fields["seo_title"],
             fields["seo_description"], fields["meta_title"], fields["meta_description"],
             fields["seo_profile"], fields["seo_profile_version"], fields["generated_at"], fields["focus_keyphrase"],
             fields["my_price"], fields["selected_image_ids"],
             fields["selected_variant_ids"], fields["destination_url"], fields["notes"]),
        )
    return jsonify({"success": True})


@app.route("/api/dashboard/listing/<int:product_id>/status", methods=["POST"])
def dashboard_listing_status(product_id):
    """Manual workflow status: pending / saved / skipped / listed."""
    data = request.get_json() or {}
    status = data.get("status")
    if status not in ("pending", "saved", "skipped", "listed"):
        return jsonify({"error": "Invalid status"}), 400
    now = app_db.utcnow()
    existing = app_db.query_one("SELECT id FROM listings WHERE product_id=?", (product_id,))
    if existing:
        app_db.execute(
            "UPDATE listings SET status=?, destination_url=COALESCE(?, destination_url), updated_at=? WHERE product_id=?",
            (status, data.get("destination_url"), now, product_id),
        )
    else:
        app_db.execute(
            """INSERT INTO listings (product_id, status, destination_url, created_at, updated_at)
               VALUES (?,?,?,?,?)""",
            (product_id, status, data.get("destination_url"), now, now),
        )
    return jsonify({"success": True})


@app.route("/api/dashboard/next-pending")
def dashboard_next_pending():
    """Next product needing work: unlisted, not skipped, prefer needs_review/new."""
    row = app_db.query_one(
        """SELECT p.id FROM products p
           LEFT JOIN listings l ON l.product_id = p.id
           WHERE (l.status IS NULL OR l.status IN ('pending','saved'))
           ORDER BY
             CASE WHEN EXISTS (SELECT 1 FROM change_events ce WHERE ce.product_id=p.id AND ce.acknowledged=0)
                  THEN 0 ELSE 1 END,
             p.arrival_type='new_arrival' DESC,
             p.first_seen_at DESC
           LIMIT 1""")
    if not row:
        return jsonify({"success": True, "data": {"product_id": None}})
    return jsonify({"success": True, "data": {"product_id": row["id"]}})


@app.route("/api/dashboard/import-csv", methods=["POST"])
def dashboard_import_csv():
    """Import an existing-site product CSV to flag already-listed SKUs."""
    if "file" not in request.files:
        return jsonify({"error": "No file uploaded"}), 400
    file = request.files["file"]
    try:
        df = pd.read_csv(file, dtype=str).fillna("")
    except Exception as e:
        return jsonify({"error": f"Could not parse CSV: {e}"}), 400

    sku_col = next((c for c in df.columns if c.strip().lower() in
                    ("sku", "product sku", "variant sku", "item sku")), None)
    barcode_col = next((c for c in df.columns if "barcode" in c.strip().lower()
                        or "ean" in c.strip().lower() or "upc" in c.strip().lower()), None)
    title_col = next((c for c in df.columns if c.strip().lower() in
                      ("title", "product name", "name", "product")), None)

    imported = 0
    now = app_db.utcnow()
    for _, r in df.iterrows():
        sku = (r.get(sku_col, "") if sku_col else "").strip()
        barcode = (r.get(barcode_col, "") if barcode_col else "").strip()
        title = (r.get(title_col, "") if title_col else "").strip()
        if not sku and not barcode:
            continue
        app_db.execute(
            "INSERT INTO imported_listings (sku, barcode, style_ref, colour, source, imported_at) VALUES (?,?,?,?,?,?)",
            (sku, barcode, "", "", "csv_import", now),
        )
        imported += 1

    log_message(f"Imported {imported} listed SKUs from CSV")
    return jsonify({"success": True, "data": {"imported": imported}})


@app.route("/api/dashboard/export-listed", methods=["POST"])
def dashboard_export_listed():
    """Export listed/draft products to CSV for the destination site."""
    data = request.get_json() or {}
    status_filter = data.get("status", "listed")
    rows = app_db.query(
                  l.meta_title, l.meta_description,
        """SELECT p.*, l.listing_title, l.listing_description, l.features, l.category,
                  l.tags AS listing_tags, l.seo_title, l.seo_description, l.my_price,
                  l.selected_variant_ids, l.destination_url, l.status AS listing_status
           FROM listings l JOIN products p ON p.id = l.product_id
           WHERE l.status = ?""", (status_filter,))
    if not rows:
        return jsonify({"error": "No products with that status"}), 404

    records = []
    for r in rows:
        d = app_db.row_to_dict(r)
        # Resolve selected variant SKUs
        sel = d.get("selected_variant_ids") or []
        skus = []
        if sel:
            placeholders = ",".join("?" for _ in sel)
            vrows = app_db.query(
                f"SELECT sku, size, colour FROM variants WHERE id IN ({placeholders})", tuple(sel))
            skus = [v["sku"] for v in vrows if v["sku"]]
        records.append({
            "supplier": d["supplier"],
            "supplier_url": d["url"],
            "original_title": d["title"],
            "listing_title": d.get("listing_title", ""),
            "listing_description": d.get("listing_description", ""),
            "features": d.get("features", ""),
            "ceta_title": d.get("meta_title", ""),
            "meta_description": d.get("meta_description", ""),
            "mategory": d.get("category", ""),
            "tags": d.get("listing_tags", ""),
            "seo_title": d.get("seo_title", ""),
            "seo_description": d.get("seo_description", ""),
            "my_price": d.get("my_price", ""),
            "supplier_price": d.get("price_min", ""),
            "compare_at_price": d.get("compare_at_min", ""),
            "skus": " | ".join(skus),
            "destination_url": d.get("destination_url", ""),
            "status": d.get("listing_status", ""),
        })

    out = OUTPUT_DIR / f"listed_products_{status_filter}.csv"
    pd.DataFrame(records).to_csv(out, index=False, encoding="utf-8-sig")
    log_message(f"Exported {len(records)} {status_filter} products to {out.name}")
    return jsonify({"success": True, "data": {"file": out.name, "count": len(records)}})


if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5000)
