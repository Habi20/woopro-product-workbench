"""
SEO Utility Functions
Helper functions for SEO processing and attribute extraction
"""

from .keywords import *

def extract_attribute_with_mapping(text, attribute_type, mappings=None):
    """Extract attribute from text with optional mappings"""
    if not text:
        return ''
    
    text_lower = text.lower()
    
    if attribute_type == 'color':
        for color in COLOUR_KEYWORDS:
            if color in text_lower:
                # Apply mapping if provided
                if mappings and color.lower() in mappings:
                    return mappings[color.lower()]
                return color.title()
    
    elif attribute_type == 'garment':
        for garment in GARMENT_KEYWORDS:
            if garment in text_lower:
                # Apply mapping if provided
                if mappings and garment.lower() in mappings:
                    return mappings[garment.lower()]
                return garment.title()
    
    return ''

def build_description(product_data):
    """Build SEO description from product data"""
    name = product_data.get('name', '')
    colour = product_data.get('colour', '')
    garment = product_data.get('garment', '')
    description = product_data.get('description', '')
    
    # Extract and map color
    color = extract_attribute_with_mapping(name, 'color', COLOR_MAPPINGS)
    if not color:
        color = extract_attribute_with_mapping(colour, 'color', COLOR_MAPPINGS)
    
    # Extract and map garment
    garment_type = extract_attribute_with_mapping(name, 'garment', GARMENT_MAPPINGS)
    if not garment_type:
        garment_type = extract_attribute_with_mapping(garment, 'garment', GARMENT_MAPPINGS)
    
    # Build description
    desc_parts = []
    
    if color and garment_type:
        desc_parts.append(f"Elevate your wardrobe with the {color} {garment_type} - designed for both professional settings and elevated occasions.")
    
    if description:
        # Clean up description
        cleaned_desc = description.replace('\n', ' ').replace('\r', ' ').strip()
        desc_parts.append(cleaned_desc)
    
    return ' '.join(desc_parts)

def is_special_series(name):
    """Check if product belongs to a special series that needs custom handling"""
    if not name:
        return None
    
    name_lower = name.lower()
    
    if 'millis' in name_lower:
        return 'millis'
    elif 'liberty business' in name_lower:
        return 'liberty_business'
    elif 'lazio' in name_lower:
        return 'lazio'
    
    return None
