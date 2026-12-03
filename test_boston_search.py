#!/usr/bin/env python3
"""Test script to debug Boston Clothing SKU search"""

import requests
import json

def test_boston_api():
    """Test Boston Clothing API accessibility"""
    print("=== Testing Boston Clothing API ===")
    
    try:
        # Test basic API access
        url = "https://bostonclothing.com.au/products.json?limit=5"
        response = requests.get(url, timeout=10)
        response.raise_for_status()
        
        data = response.json()
        products = data.get("products", [])
        
        print(f"API Status: Working")
        print(f"Total products returned: {len(products)}")
        
        if products:
            first_product = products[0]
            print(f"\nFirst product sample:")
            print(f"Title: {first_product.get('title', 'N/A')}")
            print(f"Handle: {first_product.get('handle', 'N/A')}")
            
            variants = first_product.get("variants", [])
            if variants:
                first_variant = variants[0]
                print(f"First SKU: {first_variant.get('sku', 'N/A')}")
                print(f"Price: {first_variant.get('price', 'N/A')}")
        
        return True
        
    except Exception as e:
        print(f"API Error: {e}")
        return False

def test_sku_search(target_sku="W26B734-01"):
    """Test SKU search for the specific product"""
    print(f"\n=== Testing SKU Search for: {target_sku} ===")
    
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
                
            print(f"Checking page {page} with {len(products)} products...")
            
            for product in products:
                for variant in product.get("variants", []):
                    sku = variant.get("sku", "")
                    
                    # Debug: Print first few SKUs we encounter
                    if len(found_products) < 5:
                        print(f"  Found SKU: {sku}")
                    
                    # Check for exact match or partial match
                    if target_sku.upper() in sku.upper():
                        print(f"\n*** MATCH FOUND! ***")
                        print(f"Product: {product.get('title', 'N/A')}")
                        print(f"Handle: {product.get('handle', 'N/A')}")
                        print(f"SKU: {sku}")
                        print(f"Price: {variant.get('price', 'N/A')}")
                        print(f"URL: https://bostonclothing.com.au/products/{product.get('handle', '')}")
                        
                        found_products.append({
                            'title': product.get('title', ''),
                            'handle': product.get('handle', ''),
                            'sku': sku,
                            'price': variant.get('price', ''),
                            'url': f"https://bostonclothing.com.au/products/{product.get('handle', '')}"
                        })
                        break  # Found matching variant, move to next product
            
            page += 1
            if page > 3:  # Limit for testing
                break
        
        print(f"\nSearch complete. Found {len(found_products)} matching products:")
        for i, product in enumerate(found_products, 1):
            print(f"{i}. {product['title']} (SKU: {product['sku']})")
        
        return found_products
        
    except Exception as e:
        print(f"Search Error: {e}")
        return []

def test_name_search(query="peabody"):
    """Test name search for the product"""
    print(f"\n=== Testing Name Search for: {query} ===")
    
    try:
        import urllib.parse
        url = f"https://bostonclothing.com.au/products.json?limit=20&q={urllib.parse.quote(query)}"
        
        response = requests.get(url, timeout=10)
        response.raise_for_status()
        
        data = response.json()
        products = data.get("products", [])
        
        print(f"Name search returned {len(products)} products:")
        
        for i, product in enumerate(products[:5], 1):
            print(f"{i}. {product.get('title', 'N/A')}")
            variants = product.get("variants", [])
            if variants:
                print(f"   SKU: {variants[0].get('sku', 'N/A')}")
        
        return products
        
    except Exception as e:
        print(f"Name Search Error: {e}")
        return []

if __name__ == "__main__":
    # Test API connectivity
    if test_boston_api():
        # Test SKU search
        test_sku_search("W26B734-01")
        
        # Test name search
        test_name_search("peabody")
    else:
        print("Cannot proceed with search tests - API not accessible")
