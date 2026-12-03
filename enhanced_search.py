#!/usr/bin/env python3
"""Enhanced search to find Peabody overcoat and similar SKUs"""

import requests
import json

def find_similar_skus(target_sku="W26B734"):
    """Find SKUs that contain the target pattern"""
    print(f"=== Finding SKUs containing: {target_sku} ===")
    
    try:
        page = 1
        found_products = []
        
        while True:
            url = f"https://bostonclothing.com.au/products.json?limit=250&page={page}"
            response = requests.get(url, timeout=10)
            response.raise_for_status()
            
            data = response.json()
            products = data.get("products", [])
            
            if not products:
                break
                
            for product in products:
                for variant in product.get("variants", []):
                    sku = variant.get("sku", "")
                    
                    # Look for partial matches
                    if target_sku.upper() in sku.upper():
                        print(f"Found: {sku} - {product.get('title', 'N/A')}")
                        found_products.append({
                            'title': product.get('title', ''),
                            'handle': product.get('handle', ''),
                            'sku': sku,
                            'price': variant.get('price', ''),
                            'url': f"https://bostonclothing.com.au/products/{product.get('handle', '')}"
                        })
            
            page += 1
            if page > 5:  # Limit for testing
                break
        
        print(f"\nFound {len(found_products)} products with similar SKUs:")
        for i, product in enumerate(found_products, 1):
            print(f"{i}. {product['title']}")
            print(f"   SKU: {product['sku']}")
            print(f"   URL: {product['url']}")
        
        return found_products
        
    except Exception as e:
        print(f"Error: {e}")
        return []

def find_peabody_products():
    """Find all Peabody products"""
    print(f"\n=== Finding All Peabody Products ===")
    
    try:
        page = 1
        peabody_products = []
        
        while True:
            url = f"https://bostonclothing.com.au/products.json?limit=250&page={page}"
            response = requests.get(url, timeout=10)
            response.raise_for_status()
            
            data = response.json()
            products = data.get("products", [])
            
            if not products:
                break
                
            for product in products:
                title = product.get('title', '').lower()
                if 'peabody' in title:
                    print(f"Found Peabody: {product.get('title', 'N/A')}")
                    
                    for variant in product.get("variants", []):
                        peabody_products.append({
                            'title': product.get('title', ''),
                            'handle': product.get('handle', ''),
                            'sku': variant.get('sku', ''),
                            'price': variant.get('price', ''),
                            'url': f"https://bostonclothing.com.au/products/{product.get('handle', '')}"
                        })
            
            page += 1
            if page > 5:  # Limit for testing
                break
        
        print(f"\nFound {len(peabody_products)} Peabody variants:")
        for i, product in enumerate(peabody_products, 1):
            print(f"{i}. {product['title']}")
            print(f"   SKU: {product['sku']}")
            print(f"   Price: ${product['price']}")
            print(f"   URL: {product['url']}")
        
        return peabody_products
        
    except Exception as e:
        print(f"Error: {e}")
        return []

def search_by_handle(handle="peabody-black-double-breasted-overcoat"):
    """Search by product handle directly"""
    print(f"\n=== Searching by Handle: {handle} ===")
    
    try:
        url = f"https://bostonclothing.com.au/products/{handle}.json"
        response = requests.get(url, timeout=10)
        response.raise_for_status()
        
        data = response.json()
        product = data.get('product', {})
        
        print(f"Product found: {product.get('title', 'N/A')}")
        
        variants = product.get('variants', [])
        print(f"Available variants ({len(variants)}):")
        
        for i, variant in enumerate(variants, 1):
            print(f"{i}. SKU: {variant.get('sku', 'N/A')}")
            print(f"   Price: ${variant.get('price', 'N/A')}")
            print(f"   Available: {variant.get('available', 'N/A')}")
            print(f"   Inventory: {variant.get('inventory_quantity', 'N/A')}")
        
        return product
        
    except Exception as e:
        print(f"Error: {e}")
        return None

if __name__ == "__main__":
    # Test different search approaches
    find_similar_skus("W26B734")
    find_peabody_products()
    search_by_handle("peabody-black-double-breasted-overcoat")
