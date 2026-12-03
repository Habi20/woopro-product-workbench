"""
SEO Title and Description Generators
Modular functions for generating SEO titles and descriptions for different product series
"""

from .keywords import *

def generate_millis_seo_title(name, colour, sku_clean):
    """Generate SEO title for Millis series products"""
    # Millis series format: [Brand] [Style] [SKU] [Color] [Material] [Garment]
    words = name.split()
    
    # Extract components
    brand = words[0] if words else 'Millis'
    
    # Extract style descriptors (excluding color, material, garment)
    style_words = []
    color_found = False
    material_found = False
    garment_found = False
    
    for word in words[1:]:
        word_lower = word.lower()
        
        # Check if it's a color
        if any(color in word_lower for color in COLOUR_KEYWORDS):
            color_found = True
            continue
            
        # Check if it's a material
        if word_lower in MATERIAL_KEYWORDS:
            if not material_found:
                material = word
                material_found = True
            continue
            
        # Check if it's a garment type
        if word_lower in ['shirt', 'chino', 'trousers', 'jacket', 'blazer', 'vest']:
            garment = word
            garment_found = True
            continue
            
        # Otherwise it's a style descriptor
        style_words.append(word)
    
    # Apply color mapping
    color = colour
    if color and color.lower() != 'classic':
        for original_color, mapped_color in COLOR_MAPPINGS.items():
            if original_color.lower() in color.lower():
                color = mapped_color
                break
    
    # Build Millis-style title
    style_part = ' '.join(style_words) if style_words else ''
    sku_part = sku_clean if sku_clean else ''
    color_part = color if color else ''
    material_part = material if material_found else ''
    garment_part = garment if garment_found else ''
    
    # Assemble: [Brand] [Style] [SKU] [Color] [Material] [Garment]
    parts = [brand, style_part, sku_part, color_part, material_part, garment_part]
    return ' '.join(filter(None, parts))

def generate_liberty_business_seo_title(name, colour):
    """Generate SEO title for Liberty Business series products"""
    # Liberty Business format: [Color] [Weight] [Pattern] [Material] Liberty Business Shirt
    words = name.split()
    
    # Extract components
    color = ''
    weight = ''
    pattern = ''
    material = ''
    
    # Find color, weight, pattern, and material from the name
    # Check for multi-word colors first
    name_lower = ' '.join(words).lower()
    for color_keyword in COLOUR_KEYWORDS:
        if ' ' in color_keyword and color_keyword in name_lower:
            # Found multi-word color
            color = color_keyword.title()
            break
    else:
        # Check single-word colors, patterns, weights, and materials
        for i, word in enumerate(words):
            word_lower = word.lower()
            
            # Check if it's a color
            if any(color == word_lower for color in COLOUR_KEYWORDS):
                color = word
                continue
                
            # Check if it's a weight (like 5WT, 5Wt)
            if 'wt' in word_lower and any(char.isdigit() for char in word):
                weight = word.upper()
                continue
                
            # Check if it's a pattern
            if any(pattern in word_lower for pattern in PATTERN_KEYWORDS):
                pattern = word
                continue
                
            # Check if it's a material
            if word_lower in MATERIAL_KEYWORDS:
                material = word
                continue
    
    # Apply color mapping
    if color and color.lower() != 'classic':
        for original_color, mapped_color in COLOR_MAPPINGS.items():
            if original_color.lower() in color.lower():
                color = mapped_color
                break
    
    # Build Liberty Business style title
    color_part = color if color else ''
    weight_part = weight if weight else ''
    pattern_part = pattern if pattern else ''
    material_part = material if material else ''
    
    # Assemble: [Color] [Weight] [Pattern] [Material] Liberty Business Shirt
    parts = [color_part, weight_part, pattern_part, material_part, 'Liberty Business Shirt']
    return ' '.join(filter(None, parts))

def generate_lazio_seo_title(name, colour):
    """Generate SEO title for Lazio series products"""
    # Lazio format: [Brand] [Color] [Material] [Garment]
    words = name.split()
    
    # Extract components
    brand = ''
    material = ''
    garment = ''
    
    # Use the passed color parameter first, then extract from name
    color = colour
    
    # Find brand, material, and garment from the name
    name_lower = ' '.join(words).lower()
    
    for i, word in enumerate(words):
        word_lower = word.lower()
        
        # Check if it's Lazio brand
        if 'lazio' in word_lower:
            brand = 'Lazio'
            continue
            
        # Check if it's a material (check multi-word combinations first)
        if i < len(words) - 1:
            two_word = f"{word_lower} {words[i+1].lower()}"
            if two_word in ['wool blend', 'cotton blend', 'linen blend']:
                material = two_word.title()
                continue
        
        # Check single-word materials
        if word_lower in MATERIAL_KEYWORDS:
            # Only set if we haven't found a multi-word material
            if not material:
                material = word
            continue
            
        # Check if it's a garment type (check multi-word combinations first)
        if i < len(words) - 1:
            two_word = f"{word_lower} {words[i+1].lower()}"
            if two_word == 'sports jacket':
                garment = 'Sports Jacket'
                continue
            elif two_word == 'sports coat':
                garment = 'Sports Coat'
                continue
        
        # Check single-word garment types
        if word_lower in ['suit', 'jacket', 'trousers', 'pants']:
            # Only set garment if we haven't already found a multi-word one
            if not garment:
                garment = word
            continue
    
    # If no color found from parameter, extract from name
    if not color:
        for word in words:
            word_lower = word.lower()
            if any(color_keyword == word_lower for color_keyword in COLOUR_KEYWORDS):
                color = word
                break
    
    # Apply color mapping
    if color and color.lower() != 'classic':
        for original_color, mapped_color in COLOR_MAPPINGS.items():
            if original_color.lower() in color.lower():
                color = mapped_color
                break
    
    # Build Lazio-style title
    brand_part = brand if brand else ''
    color_part = color if color else ''
    material_part = material if material else ''
    garment_part = garment if garment else ''
    
    # Assemble: [Brand] [Color] [Material] [Garment]
    parts = [brand_part, color_part, material_part, garment_part]
    return ' '.join(filter(None, parts))

def generate_lazio_seo_description(product_data):
    """Generate SEO description for Lazio series products with structured format"""
    name = product_data.get('name', '')
    colour = product_data.get('colour', '')
    material = product_data.get('material', '')
    description = product_data.get('description', '')
    
    # Extract bullet points from description
    bullet_points = _extract_bullets(description)
    
    # Extract color and material
    color = colour
    if color and color.lower() != 'classic':
        for original_color, mapped_color in COLOR_MAPPINGS.items():
            if original_color.lower() in color.lower():
                color = mapped_color
                break
    
    # Extract material from description or product data
    if not material and description:
        # Look for material percentages in description
        import re
        material_match = re.search(r'(\d+%.*?Wool.*?\d+%.*?Polyester)', description)
        if material_match:
            material = material_match.group(1)
    
    # Generate structured description
    garment_type = 'Suit' if 'suit' in name.lower() else 'Jacket'
    
    # Build HTML description with proper structure
    html_parts = []
    html_parts.append(f"<p>Elevate your wardrobe with the {name} - a single breasted men's {color.lower() if color else ''} {garment_type.lower()} designed for business, formal, and smart-casual occasions.</p>")
    
    if material:
        html_parts.append(f"<p>Crafted from a premium {material}, this {garment_type.lower()} delivers lasting comfort and a sharp, polished finish.</p>")
    
    html_parts.append("<p>Slim fit</p>")
    
    # Add structured sections for suits
    if 'suit' in name.lower():
        # Categorize bullet points accurately
        jacket_bullets = []
        trouser_bullets = []
        fabric_care_bullets = []
        
        # Standard jacket features
        standard_jacket = [
            "Single breasted front with 2 button closure",
            "Notch lapel", 
            "Flap pockets",
            "Ticket chest pocket",
            "Side vents at the back",
            "4 buttons on sleeves"
        ]
        
        # Standard trouser features
        standard_trousers = [
            "Tapered leg",
            "Hook and eye closure",
            "Front pockets",
            "Buttoned rear pockets"
        ]
        
        # Categorize extracted bullet points
        for bullet in bullet_points:
            bullet_lower = bullet.lower()
            
            # Jacket-specific features
            if any(feature in bullet_lower for feature in ['lapel', 'chest pocket', 'vents at the back', 'buttons on sleeves', 'single breasted']):
                if bullet not in jacket_bullets:
                    jacket_bullets.append(bullet)
            # Trouser-specific features  
            elif any(feature in bullet_lower for feature in ['tapered leg', 'hook and eye', 'front pockets', 'rear pockets', 'buttoned rear']):
                if bullet not in trouser_bullets:
                    trouser_bullets.append(bullet)
            # Fabric and care
            elif any(feature in bullet_lower for feature in ['%', 'polyester', 'wool', 'elastane', 'lining', 'dry clean']):
                if bullet not in fabric_care_bullets:
                    fabric_care_bullets.append(bullet)
        
        # Add standard features if not already present
        for feature in standard_jacket:
            if feature not in jacket_bullets:
                jacket_bullets.append(feature)
                
        for feature in standard_trousers:
            if feature not in trouser_bullets:
                trouser_bullets.append(feature)
        
        # Jacket section
        html_parts.append("<p>Jacket</p>")
        html_parts.append("<ul>")
        for bullet in jacket_bullets:
            html_parts.append(f"<li>{bullet}</li>")
        html_parts.append("</ul>")
        
        # Trousers section
        html_parts.append("<p>Trousers</p>")
        html_parts.append("<ul>")
        for bullet in trouser_bullets:
            html_parts.append(f"<li>{bullet}</li>")
        html_parts.append("</ul>")
        
        # Fabric & Care section
        if fabric_care_bullets:
            html_parts.append("<p>Fabric & Care</p>")
            html_parts.append("<ul>")
            for bullet in fabric_care_bullets:
                html_parts.append(f"<li>{bullet}</li>")
            html_parts.append("</ul>")
    else:
        # For jackets only
        html_parts.append("<ul>")
        jacket_bullets = [
            "Internal security zip pocket",
            "Side vents in the back",
            "Flap pockets", 
            "Ticket chest pocket",
            "Single breasted front with 2 button closure",
            "Dry clean only"
        ]
        
        # Add extracted bullet points
        for bullet in bullet_points:
            if bullet not in jacket_bullets:
                jacket_bullets.append(bullet)
        
        for bullet in jacket_bullets:
            html_parts.append(f"<li>{bullet}</li>")
        html_parts.append("</ul>")
    
    return ''.join(html_parts)

def _extract_bullets(description):
    """Extract bullet point features from description text."""
    bullets = []
    lines = description.replace('·', '\n·').split('\n')
    
    for line in lines:
        line = line.strip()
        # Look for bullet points starting with common bullet characters
        if line.startswith(('·', '-', 'â¢', 'â', 'â¢', '*')):
            # Clean up the bullet point
            bullet = line.lstrip('·-â¢â*').strip()
            if bullet and len(bullet) > 2:  # Avoid empty or very short bullets
                bullets.append(bullet)
        # Also look for lines that seem like features (short, descriptive)
        elif len(line) < 100 and line and not line.endswith(('.', ':', ',', ';')):
            # Likely a feature line without bullet marker
            bullets.append(line)
    
    return bullets
