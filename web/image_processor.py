import os
import requests
from PIL import Image, ImageOps, ImageEnhance
from io import BytesIO
from pathlib import Path
import hashlib
import json

class ImageProcessor:
    def __init__(self, download_dir="downloads"):
        self.download_dir = Path(download_dir)
        self.download_dir.mkdir(exist_ok=True)
        
    def download_image(self, url, filename=None, save_dir=None):
        """Download an image from URL and save to disk"""
        try:
            response = requests.get(url, timeout=15, headers={
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
            })
            response.raise_for_status()
            
            # Generate filename if not provided
            if not filename:
                filename = self.generate_filename(url)
            
            target_dir = Path(save_dir) if save_dir else self.download_dir
            target_dir.mkdir(parents=True, exist_ok=True)
            filepath = target_dir / filename
            with open(filepath, 'wb') as f:
                f.write(response.content)
            
            return str(filepath)
        except Exception as e:
            print(f"Error downloading image {url}: {e}")
            return None
    
    def generate_filename(self, url):
        """Generate a safe filename from URL"""
        # Extract filename from URL or create hash
        if '/' in url:
            potential_name = url.split('/')[-1]
            if '.' in potential_name and any(potential_name.lower().endswith(ext) for ext in ['.jpg', '.jpeg', '.png', '.webp']):
                # Clean the filename
                safe_name = "".join(c for c in potential_name if c.isalnum() or c in '.-_')
                return safe_name[:50]  # Limit length
        
        # Fallback to hash
        hash_obj = hashlib.md5(url.encode())
        ext = '.jpg'  # Default extension
        return f"image_{hash_obj.hexdigest()[:8]}{ext}"
    
    def resize_image(self, image_path, sizes, output_format='jpg', quality=85, enhance=False):
        """Resize image to multiple sizes with intelligent aspect ratio handling"""
        try:
            with Image.open(image_path) as img:
                # Convert to RGB if necessary (for PNG with transparency)
                if img.mode in ('RGBA', 'LA', 'P'):
                    background = Image.new('RGB', img.size, (255, 255, 255))
                    if img.mode == 'P':
                        img = img.convert('RGBA')
                    background.paste(img, mask=img.split()[-1] if img.mode == 'RGBA' else None)
                    img = background
                
                # Optional enhancement
                if enhance:
                    enhancer = ImageEnhance.Sharpness(img)
                    img = enhancer.enhance(1.1)  # Slight sharpening
                
                resized_images = {}
                original_name = Path(image_path).stem
                
                for size_name, size_config in sizes.items():
                    # Handle both tuple and dict formats
                    if isinstance(size_config, dict):
                        target_width = size_config.get('width')
                        target_height = size_config.get('height')
                        size_display_name = size_config.get('name', size_name)
                    else:
                        # Legacy tuple format (width, height)
                        target_width, target_height = size_config
                        size_display_name = size_name
                    
                    # Create a copy for resizing
                    img_copy = img.copy()
                    
                    # Intelligent resizing to exact target dimensions
                    if target_width and target_height:
                        # Calculate the target aspect ratio
                        target_ratio = target_width / target_height
                        original_ratio = img_copy.width / img_copy.height
                        
                        if original_ratio > target_ratio:
                            # Original is wider than target - fit to width
                            new_width = target_width
                            new_height = int(target_width / original_ratio)
                        else:
                            # Original is taller than target - fit to height
                            new_height = target_height
                            new_width = int(target_height * original_ratio)
                        
                        # First resize to fit within target dimensions
                        img_copy = img_copy.resize((new_width, new_height), Image.Resampling.LANCZOS)
                        
                        # Create canvas with target dimensions and center the image
                        canvas = Image.new('RGB', (target_width, target_height), (255, 255, 255))
                        
                        # Calculate position to center the image
                        x_offset = (target_width - new_width) // 2
                        y_offset = (target_height - new_height) // 2
                        
                        # Paste the resized image onto canvas
                        canvas.paste(img_copy, (x_offset, y_offset))
                        img_copy = canvas
                        
                    elif target_width:
                        # Width-only resize (maintain aspect ratio)
                        ratio = target_width / img_copy.width
                        target_height = int(img_copy.height * ratio)
                        img_copy = img_copy.resize((target_width, target_height), Image.Resampling.LANCZOS)
                        
                    elif target_height:
                        # Height-only resize (maintain aspect ratio)
                        ratio = target_height / img_copy.height
                        target_width = int(img_copy.width * ratio)
                        img_copy = img_copy.resize((target_width, target_height), Image.Resampling.LANCZOS)
                    
                    # Save resized image with selected format
                    resized_filename = f"{original_name}_{size_display_name}.{output_format}"
                    resized_path = self.download_dir / resized_filename
                    
                    # Save based on format with optimization
                    if output_format.lower() == 'png':
                        img_copy.save(resized_path, 'PNG', optimize=True)
                    elif output_format.lower() == 'webp':
                        # Better WebP compression with smaller file sizes
                        img_copy.save(resized_path, 'WEBP', quality=quality, optimize=True, method=6, lossless=False)
                    else:  # JPG
                        img_copy.save(resized_path, 'JPEG', quality=quality, optimize=True, progressive=True)
                    
                    resized_images[size_display_name] = str(resized_path)
                
                return resized_images
        except Exception as e:
            print(f"Error resizing image {image_path}: {e}")
            return {}
    
    def process_product_images(self, image_urls, product_name=None, preset_config=None):
        """Download and resize all product images with custom configuration"""
        if not image_urls:
            return {}
        
        # Get configuration from preset
        sizes = preset_config.get('sizes', {})
        output_format = preset_config.get('format', 'jpg')
        quality = preset_config.get('quality', 85)
        enhance = preset_config.get('enhance', False)
        
        results = {
            'original': [],
            'resized': {},
            'errors': [],
            'config': preset_config
        }
        
        # Create product subdirectory
        product_dir = self.download_dir
        if product_name:
            safe_name = "".join(c for c in product_name if c.isalnum() or c in ' _-').strip()
            product_dir = self.download_dir / safe_name
            product_dir.mkdir(exist_ok=True)
        
        for i, url in enumerate(image_urls):
            try:
                # Download original image with correct format extension
                format_extension = output_format.lower()
                filename = f"product_{i+1}.{format_extension}" if not product_name else f"{product_name}_{i+1}.{format_extension}"
                original_path = self.download_image(url, filename, save_dir=product_dir)
                
                if original_path:
                    results['original'].append(original_path)
                    
                    # Convert sizes dict to proper format for resize function
                    resize_sizes = {}
                    for size in sizes:
                        if isinstance(size, dict):
                            size_name = size.get('name', f"size_{len(resize_sizes)}")
                            resize_sizes[size_name] = size
                        else:
                            # Legacy format - should not happen with new presets
                            resize_sizes[f"size_{len(resize_sizes)}"] = {'width': size[0], 'height': size[1], 'name': f"size_{len(resize_sizes)}"}
                    
                    # Resize image
                    resized = self.resize_image(original_path, resize_sizes, output_format, quality, enhance)
                    if resized:
                        results['resized'][f"image_{i+1}"] = resized
                else:
                    results['errors'].append(f"Failed to download image {i+1}: {url}")
                    
            except Exception as e:
                results['errors'].append(f"Error processing image {i+1}: {str(e)}")
        
        return results

# Enhanced size presets based on scale-tool analysis
SIZE_PRESETS = {
    'ecommerce': {
        'name': 'E-commerce Standard',
        'description': 'Standard product images for online stores (2:3 ratio)',
        'sizes': [
            {'width': 800, 'height': 1200, 'name': 'Standard'},
            {'width': 600, 'height': 900, 'name': 'Medium'},
            {'width': 400, 'height': 600, 'name': 'Thumbnail'}
        ],
        'format': 'jpg',
        'quality': 85,
        'aspect_ratio': '2:3'
    },
    'social_media': {
        'name': 'Social Media Pack',
        'description': 'Instagram, Facebook, Twitter optimized images',
        'sizes': [
            {'width': 1080, 'height': 1080, 'name': 'Instagram Square'},
            {'width': 1080, 'height': 1350, 'name': 'Instagram Portrait'},
            {'width': 1080, 'height': 1920, 'name': 'Instagram Story'},
            {'width': 1200, 'height': 630, 'name': 'Facebook Post'},
            {'width': 1200, 'height': 675, 'name': 'Twitter/X Post'}
        ],
        'format': 'jpg',
        'quality': 90,
        'aspect_ratio': 'Various'
    },
    'web_optimized': {
        'name': 'Web Optimized',
        'description': 'Fast loading WebP images for websites',
        'sizes': [
            {'width': 1200, 'height': 1200, 'name': 'Large'},
            {'width': 800, 'height': 800, 'name': 'Medium'},
            {'width': 400, 'height': 400, 'name': 'Small'}
        ],
        'format': 'webp',
        'quality': 75,  # Reduced from 80 for smaller files
        'aspect_ratio': '1:1'
    },
    'webp_high_resolution': {
        'name': 'WebP High Resolution',
        'description': 'High quality WebP images with larger dimensions',
        'sizes': [
            {'width': 1600, 'height': 2400, 'name': 'Extra Large'},
            {'width': 1200, 'height': 1800, 'name': 'Large'},
            {'width': 800, 'height': 1200, 'name': 'Standard'},
            {'width': 600, 'height': 900, 'name': 'Medium'},
            {'width': 400, 'height': 600, 'name': 'Thumbnail'}
        ],
        'format': 'webp',
        'quality': 80,  # Reduced from 90 for better compression
        'aspect_ratio': '2:3'
    },
    'high_quality': {
        'name': 'High Quality',
        'description': 'Maximum quality PNG images for professional use',
        'sizes': [
            {'width': 2000, 'height': 2000, 'name': 'Extra Large'},
            {'width': 1500, 'height': 1500, 'name': 'Large'},
            {'width': 1000, 'height': 1000, 'name': 'Medium'},
            {'width': 500, 'height': 500, 'name': 'Small'}
        ],
        'format': 'png',
        'quality': 95,
        'aspect_ratio': '1:1'
    },
    'print_ready': {
        'name': 'Print Ready',
        'description': 'High resolution 300 DPI images for printing',
        'sizes': [
            {'width': 6000, 'height': 9000, 'name': 'A1 (707x1060mm)'},
            {'width': 4960, 'height': 7016, 'name': 'A2 (420x594mm)'},
            {'width': 3508, 'height': 4961, 'name': 'A3 (297x420mm)'},
            {'width': 2480, 'height': 3508, 'name': 'A4 (210x297mm)'}
        ],
        'format': 'png',
        'quality': 100,
        'aspect_ratio': '2:3',
        'dpi': 300
    },
    'instagram_pack': {
        'name': 'Instagram Complete',
        'description': 'All Instagram formats for maximum reach',
        'sizes': [
            {'width': 1080, 'height': 1080, 'name': 'Post Square'},
            {'width': 1080, 'height': 1350, 'name': 'Post Portrait'},
            {'width': 1080, 'height': 608, 'name': 'Post Landscape'},
            {'width': 1080, 'height': 1920, 'name': 'Story/Reels'},
            {'width': 640, 'height': 640, 'name': 'Profile Picture'}
        ],
        'format': 'jpg',
        'quality': 90,
        'aspect_ratio': 'Various'
    },
    'pinterest_optimized': {
        'name': 'Pinterest Optimized',
        'description': 'Vertical images optimized for Pinterest',
        'sizes': [
            {'width': 1000, 'height': 1500, 'name': 'Standard Pin'},
            {'width': 1080, 'height': 1920, 'name': 'Tall Pin'},
            {'width': 800, 'height': 1200, 'name': 'Mobile Pin'}
        ],
        'format': 'jpg',
        'quality': 85,
        'aspect_ratio': '2:3'
    },
    'youtube_thumbnails': {
        'name': 'YouTube Thumbnails',
        'description': 'Optimized for YouTube thumbnails and banners',
        'sizes': [
            {'width': 1280, 'height': 720, 'name': 'Thumbnail (16:9)'},
            {'width': 1920, 'height': 1080, 'name': 'HD Banner'},
            {'width': 2560, 'height': 1440, 'name': '2K Banner'}
        ],
        'format': 'jpg',
        'quality': 90,
        'aspect_ratio': '16:9'
    },
    'custom_sizes': {
        'name': 'Custom Sizes',
        'description': 'Flexible sizing for specific needs',
        'sizes': [
            {'width': 1200, 'height': 800, 'name': 'Landscape (3:2)'},
            {'width': 800, 'height': 1200, 'name': 'Portrait (2:3)'},
            {'width': 1200, 'height': 1200, 'name': 'Square (1:1)'},
            {'width': 1600, 'height': 900, 'name': 'Widescreen (16:9)'},
            {'width': 900, 'height': 1600, 'name': 'Vertical (9:16)'}
        ],
        'format': 'jpg',
        'quality': 85,
        'aspect_ratio': 'Various'
    }
}

# Additional format options
FORMAT_OPTIONS = {
    'jpg': {
        'name': 'JPEG',
        'description': 'Best for photos, smaller file size',
        'extension': '.jpg',
        'max_quality': 95
    },
    'png': {
        'name': 'PNG',
        'description': 'Best for graphics, supports transparency',
        'extension': '.png',
        'max_quality': 100
    },
    'webp': {
        'name': 'WebP',
        'description': 'Modern format, smaller size with good quality',
        'extension': '.webp',
        'max_quality': 100
    }
}

# Quality presets
QUALITY_PRESETS = {
    'low': {'name': 'Low (Fast)', 'value': 60, 'description': 'Smallest file size'},
    'medium': {'name': 'Medium', 'value': 80, 'description': 'Good balance'},
    'high': {'name': 'High', 'value': 90, 'description': 'Better quality'},
    'maximum': {'name': 'Maximum', 'value': 95, 'description': 'Best quality'}
}
