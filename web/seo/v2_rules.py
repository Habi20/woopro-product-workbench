"""Data-driven rules for SEO profile v2."""

WOO_CATEGORIES = (
    "Suits", "Suits Jackets", "Suit Trouser", "Coats", "Business Shirts",
    "Chinos", "Business", "Casual Shirts", "Casual", "Accessories",
    "Shoes", "Kids", "Wedding", "Sports Coats", "Uncategorized",
)

V2_RULES = {
    "formal": {
        "title_parts": ("style", "detail", "garment"),
        "allowed_occasions": ("business", "formal", "wedding"),
        "blocked_combos": (("casual", "formal"),),
        "category": "Suits",
        "meta_hints": "fabric, formal or business occasion, and price",
    },
    "business_casual": {
        "title_parts": ("style", "detail", "garment"),
        "allowed_occasions": ("business", "office", "smart-casual"),
        "blocked_combos": (("formal", "wedding"),),
        "category": "Business Shirts",
        "meta_hints": "fabric, office or business occasion, and price",
    },
    "casual": {
        "title_parts": ("style", "detail", "garment"),
        "allowed_occasions": ("casual", "warm-weather", "everyday"),
        "blocked_combos": (("business", "formal"),),
        "category": "Casual",
        "meta_hints": "fabric, casual occasion, and price",
    },
    "accessory": {
        "title_parts": ("style", "detail", "garment"),
        "allowed_occasions": ("formal", "business", "wedding", "everyday"),
        "blocked_combos": (("business", "casual"),),
        "category": "Accessories",
        "meta_hints": "fabric or material, occasion, and price",
    },
    "shoes": {
        "title_parts": ("style", "detail", "garment"),
        "allowed_occasions": ("formal", "business", "casual", "everyday"),
        "blocked_combos": (("formal", "casual"),),
        "category": "Shoes",
        "meta_hints": "material, occasion, and price",
    },
    "kids": {
        "title_parts": ("style", "detail", "garment"),
        "allowed_occasions": ("casual", "everyday", "wedding"),
        "blocked_combos": (("business", "formal"),),
        "category": "Kids",
        "meta_hints": "fabric, everyday occasion, and price",
    },
    "wedding": {
        "title_parts": ("style", "detail", "garment"),
        "allowed_occasions": ("wedding", "formal"),
        "blocked_combos": (("casual", "everyday"),),
        "category": "Wedding",
        "meta_hints": "fabric, wedding occasion, and price",
    },
    "sports_coats": {
        "title_parts": ("style", "detail", "garment"),
        "allowed_occasions": ("business", "formal", "smart-casual"),
        "blocked_combos": (("wedding", "casual"),),
        "category": "Sports Coats",
        "meta_hints": "fabric, business or smart-casual occasion, and price",
    },
    "uncategorized": {
        "title_parts": ("style", "detail", "garment"),
        "allowed_occasions": (),
        "blocked_combos": (),
        "category": "Uncategorized",
        "meta_hints": "verified supplier facts and price",
    },
}
