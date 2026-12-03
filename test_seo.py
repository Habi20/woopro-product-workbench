#!/usr/bin/env python3
"""Test the SEO generator endpoint"""

import requests
import json

def test_seo_generator():
    """Test the SEO generator with sample data"""
    
    # Sample product data from your log
    test_data = {
        "name": "Peabody Black Double Breasted Overcoat",
        "sku": "W26B734P-01-XS",
        "description": "W26B734P-01 PEABODY \n A timeless outerwear statement, the Peabody Overcoat is tailored in a double-breasted silhouette for a refined and structured look. Crafted from a durable wool blend, it offers warmth, comfort and a polished finish suited to both business and formal styling. \n Featuring a notch lapel and an eight-button double-breasted front, the coat is accented with coordinating marbled buttons that add subtle character to the design. Functional side pockets and strapped cuffs complete the tailored aesthetic, delivering both style and practicality. \n \n Side pockets \n \n Notch lapel \n Strapped cuffs \n Double breasted front \n \n Eight  button closure \n Buttons with coordinating marbled finish \n Dry clean only \n 50% Wool / 50% Polyester",
        "vendor": "Boston Clothing",
        "product_type": "Outerwear",
        "tags": ["Coat", "Outerwear", "WINTER", "2026"]
    }
    
    try:
        response = requests.post('http://localhost:5000/api/generate-seo', 
                              json=test_data, 
                              headers={'Content-Type': 'application/json'})
        
        if response.status_code == 200:
            result = response.json()
            print("SEO Generator Working! Here's the output:")
            print("=" * 50)
            print(f"Title: {result['seo_title']}")
            print(f"Meta Title: {result['meta_title']}")
            print(f"Meta Description: {result['meta_description']}")
            print("\nFull Description:")
            print(result['seo_description'])
            print("=" * 50)
        else:
            print(f"Error: {response.status_code}")
            print(response.text)
            
    except Exception as e:
        print(f"Connection error: {e}")

if __name__ == "__main__":
    test_seo_generator()
