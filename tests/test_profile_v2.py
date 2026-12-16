import re

import pytest

from web.seo.profile_v2 import generate_v2


@pytest.mark.parametrize("name,colour,expected", [
    ("Edward Ice Blue Super 80 Wool Suit", "Blue", "Edward Super 80 Wool Suit - Ice Blue"),
    ("Cam 5ZS Light Pink Suit Trouser S26DH806", "Light", "Cam 5ZS Suit Trouser - Light Pink"),
])
def test_title_preserves_specs_and_moves_whole_colour(name, colour, expected):
    assert generate_v2({"name": name, "colour": colour})["seo_title"] == expected


@pytest.mark.parametrize("description,expected", [
    ("<p>100% Australian <strong>wool</strong></p>", "100% Australian wool"),
    ("100% Australian", None),
    ("55% linen, 45% cotton", "55% linen, 45% cotton"),
])
def test_fabric_percentages_require_fibre(description, expected):
    result = generate_v2({"name": "Edward Suit", "description": description, "price": "119"})
    if expected:
        assert expected in result["seo_description"]
    else:
        assert "%" not in result["meta_description"]
        assert "fabric" in result["trace"]["facts_missing"]


FAMILY_CASES = [
    ("Bula Tropical Cotton Linen Stretch Short Sleeve Shirt", "Shirt", "casual", "White"),
    ("Sel White Cotton Linen Casual Shirt", "Shirt", "business_casual", "White"),
    ("Modern Wool Suit", "Suit", "formal", "Navy"),
    ("Wool Sports Coat", "Sports Coat", "sports_coats", "Charcoal"),
    ("Silk Tie", "Tie", "accessory", "Blue"),
    ("Leather Loafer", "Shoes", "Shoes", "Brown"),
    ("Cotton Sock", "Socks", "Accessory", "Black"),
    ("Kids Cotton Polo", "Kids", "kids", "Red"),
    ("Wedding Dinner Jacket", "Wedding", "wedding", "Black"),
    ("Cotton Blazer", "Blazer", "formal", "Navy"),
    ("Linen Chino", "Chinos", "business_casual", "Stone"),
    ("Merino Polo", "Polo", "business_casual", "Grey"),
    ("Denim Jeans", "Jeans", "casual", "Blue"),
    ("Linen Shorts", "Shorts", "casual", "Beige"),
    ("Cotton Sweatshirt", "Sweatshirt", "casual", "Green"),
    ("Wool Trousers", "Trousers", "business_casual", "Black"),
    ("Cotton Cardigan", "Cardigan", "casual", "Brown"),
    ("Leather Belt", "Belt", "accessory", "Brown"),
    ("Silk Bow Tie", "Bow Tie", "accessory", "Burgundy"),
    ("Cotton Pocket Square", "Pocket Square", "accessory", "White"),
    ("Leather Boot", "Boots", "shoes", "Black"),
    ("Canvas Sneaker", "Sneakers", "shoes", "White"),
    ("Suede Trainer", "Trainers", "shoes", "Tan"),
    ("Kids Denim Jeans", "Kids Jeans", "kids", "Blue"),
    ("Boys Cotton Shirt", "Boys Shirt", "kids", "White"),
    ("Girls Cotton Cardigan", "Girls Cardigan", "kids", "Pink"),
    ("Wedding Wool Trousers", "Wedding Trousers", "business_casual", "Black"),
    ("Wedding Wool Suit Trousers", "Suit Trousers", "wedding", "Black"),
    ("Father of the Groom Socks", "Socks", "accessory", "Black"),
    ("Wool Pants", "Pants", "business_casual", "Black"),
    ("Wool Suit Pants", "Pants", "formal", "Black"),
    ("Formal Wedding Waistcoat", "Wedding Waistcoat", "wedding", "Grey"),
    ("Sports Linen Jacket", "Sports Jacket", "sports_coats", "Stone"),
    ("Checked Sports Coat", "Sports Coat", "sports_coats", "Navy"),
    ("Tailored Sports Blazer", "Sports Blazer", "sports_coats", "Brown"),
    ("Formal Three Piece Suit", "Suit", "formal", "Charcoal"),
    ("Slim Fit Dinner Suit", "Suit", "formal", "Black"),
    ("Wool Overcoat", "Overcoat", "formal", "Camel"),
    ("Cotton Casual Tee", "T-Shirt", "casual", "White"),
    ("Printed Casual Tee", "Tee", "casual", "Green"),
    ("Cotton Office Shirt", "Shirt", "business_casual", "Blue"),
    ("Linen Business Shirt", "Shirt", "business_casual", "White"),
    ("Classic Silk Tie", "Tie", "accessory", "Red"),
    ("Formal Leather Loafer", "Loafer", "shoes", "Black"),
]


@pytest.mark.parametrize("name,product_type,family,colour", FAMILY_CASES)
def test_families_titles_and_price(name, product_type, family, colour):
    result = generate_v2({"name": name, "product_type": product_type, "colour": colour,
                          "description": "100% Cotton\n· Machine washable", "price": "119",
                          "variants": [{"price": "129", "compare_at_price": "139"}]})
    assert result["trace"]["family"]["matched"] == family.lower()
    assert "SKU" not in result["seo_title"].upper()
    expected_colour = "Beige" if colour in {"Stone", "Sand"} else colour
    assert result["seo_title"].endswith(" - " + expected_colour)
    assert result["trace"]["supplier_colour"] == colour
    assert "$" not in result["meta_description"]
    assert "Shop at" not in result["meta_description"]
    assert len(result["meta_description"]) < 155
    assert len(result["meta_title"]) <= 60
    assert result["meta_title"] == result["meta_title"].rstrip("-").rstrip()


def test_bula_has_no_v1_fallback_words():
    result = generate_v2({"name": FAMILY_CASES[0][0], "product_type": "Shirt", "colour": "White",
                          "description": "67% Cotton / 30% Linen / 3% Spandex\n· Short sleeve"})
    lower = result["seo_description"].lower()
    assert all(word not in lower for word in ("classic", "tailored", "menswear"))


def test_meta_is_not_first_description_sentence_and_has_word_boundary():
    result = generate_v2({"name": "Cotton Casual Shirt", "product_type": "Shirt", "colour": "Blue",
                          "description": "100% Cotton", "price": "119"})
    first = re.sub(r"<[^>]+>", "", result["seo_description"]).split(".", 1)[0] + "."
    assert result["meta_description"] != first
    assert not result["meta_title"].endswith(" ")


@pytest.mark.parametrize("name,kind,colour,description,category,keyphrase", [
    (FAMILY_CASES[0][0], "Shirt", "",
     "<p>Tropical print for warm-weather dressing.</p><ul><li>67% cotton / 30% linen / 3% spandex</li><li>Peak collar</li><li>Modern slim fit</li></ul>",
     "Casual Shirts", "bula tropical short sleeve shirt"),
    ("Shape 106 Charcoal Wool Suit Jacket", "Suit Jacket", "Charcoal",
     "<p>A single-breasted jacket.</p><ul><li>STDH106SH-02 SHAPE</li><li>Flap pockets</li><li>100% Australian Merino wool</li></ul>",
     "Suits Jackets", "shape 106 wool suit jacket charcoal"),
    ("Jude White Cotton Stretch Chino", "Chino", "White",
     "<p>For warm-weather dressing.</p><ul><li>97% cotton / 3% elastane</li><li>Elasticated side waistband</li></ul>",
     "Chinos", "jude cotton stretch chino white"),
    ("Yellow Silk Pocket Square", "Pocket Square", "Yellow",
     "<p>Handmade from 100% silk for business and occasion dressing.</p>",
     "Accessories", "silk pocket square yellow"),
])
def test_catalogue_examples(name, kind, colour, description, category, keyphrase):
    data = dict(name=name, product_type=kind, colour=colour, description=description, price="119")
    result = generate_v2(data)
    assert result["trace"]["category"] == category
    assert result["focus_keyphrase"] == keyphrase
    assert "Slim Fit" not in result["seo_title"]
    assert "Supplier-listed fabric" not in result["seo_description"]
    assert "&lt;" not in result["seo_description"]
    assert "STDH106SH" not in result["seo_description"]
    assert result["seo_title"] == generate_v2(dict(data, name=result["seo_title"]))["seo_title"]
    if name.startswith("Bula"):
        assert "<li>67% cotton / 30% linen / 3% spandex</li>" in result["seo_description"]
        assert "tropical print" in result["meta_description"]
        assert "warm-weather dressing" in result["meta_description"]


def test_waistcoats_use_suits_category():
    assert generate_v2({"name": "Wool Waistcoat"})["trace"]["category"] == "Suits"


def test_boston_sparse_shorts_keep_verified_construction_and_styling():
    data = {
        "name": "Bravo White Cotton Stretch Chino Shorts",
        "product_type": "Shorts",
        "description": ("The Bravo White Cotton Stretch Chino Shorts are a fresh summer staple. "
                        "Stretch through the fabric and elasticated side panels at the waist add extra comfort. "
                        "Pair them with a polo, linen shirt or tee for holidays and weekends."),
    }
    boston = "https://bostonclothing.com.au/products/bravo-white-cotton-stretch-chino-shorts"
    hechter = boston.replace("bostonclothing.com.au", "hechter.com.au")
    original = generate_v2(data)
    assert generate_v2(dict(data, sourceUrl=hechter)) == original
    result = generate_v2(dict(data, sourceUrl=boston))
    assert "combine stretch fabric with elasticated side panels" in result["seo_description"]
    assert "Pair them with a polo or a linen shirt." in result["seo_description"]
    assert "%" not in result["seo_description"]
    assert result["seo_title"] == original["seo_title"]
    assert result["focus_keyphrase"] == original["focus_keyphrase"]
    with_composition = dict(data, description=data["description"] + " Made from 97% cotton / 3% elastane.")
    assert "97% cotton / 3% elastane" in generate_v2(dict(with_composition, sourceUrl=boston))["seo_description"]
    detailed = dict(data, bullets=["Stretch fabric", "Elasticated side panels", "Belt loops"])
    assert generate_v2(dict(detailed, sourceUrl=boston)) == generate_v2(detailed)


def test_boston_liberty_prose_supplies_a_description_and_meta_without_bullets():
    data = {
        "name": "Liberty Grey Stripe Button Down Business Shirt",
        "sku": "S26HSC3LD-04-38",
        "product_type": "Business Shirt",
        "description": ("A fine grey stripe and button-down collar give it a slightly relaxed edge. "
                        "The easycare finish keeps it practical. "
                        "Wear it with a tie for the office, or open-neck with chinos."),
    }
    boston = "https://bostonclothing.com.au/products/liberty-grey-stripe-button-down-business-shirt"
    original = generate_v2(data)
    result = generate_v2(dict(data, sourceUrl=boston))
    assert "fine grey stripe, a button-down collar and an easy-care finish" in result["seo_description"]
    assert "Wear it with a tie to the office, or open at the neck with chinos." in result["seo_description"]
    assert "button-down collar" in result["meta_description"]
    assert "cotton" not in result["seo_description"].lower()
    assert result["seo_title"] == original["seo_title"]
    assert generate_v2(dict(data, sourceUrl=boston.replace("bostonclothing", "hechter"))) == original


@pytest.mark.parametrize("construction", ["cotton stretch fabric", "cotton-rich fabric with added stretch"])
def test_boston_savvy_prose_supplies_fit_and_stretch(construction):
    result = generate_v2({
        "name": "Savvy Blue Cotton Stretch Shirt",
        "product_type": "Shirt",
        "description": f"A modern fit and {construction}. Pair it with tailoring or with chinos.",
        "sourceUrl": "https://bostonclothing.com.au/products/savvy-blue-cotton-stretch-shirt",
    })
    assert "stretch fabric and a modern fit" in result["seo_description"]
    assert "pair it with chinos" in result["seo_description"]
    assert "stretch fabric" in result["meta_description"]
    assert len(result["meta_description"]) <= 154
