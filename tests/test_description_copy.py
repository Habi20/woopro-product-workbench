"""Offline fixtures for Workbench description generation."""
import pytest

from web import unified_adapter

CASES = [
    ("Blue Business Shirt", "Shirt", "100% cotton\nCutaway collar\nTwo-button cuff\nModern slim fit", "office"),
    ("White Casual Shirt", "Shirt", "55% linen / 45% cotton\nChest pocket\nStraight hemline", "everyday"),
    ("Navy Stretch Shirt", "Shirt", "Stretch fabric\nButton-down collar\nRounded cuff", "movement"),
    ("Stone Chinos", "Chinos", "Tapered fit\nBelt loops\nSlanted side pockets", "smart-casual"),
    ("Olive Shorts", "Shorts", "100% cotton\nDrawstring waistband\nRear welt pockets", "warm-weather"),
    ("Grey Waistcoat", "Waistcoat", "Wool blend\nButton fastening\nAdjustable back strap", "wedding"),
    ("Navy Sports Jacket", "Jacket", "Notch lapel\nSingle breasted\nSide vents", "layering"),
    ("Navy Cotton Pocket Tee", "T-Shirt", "100% cotton\nBound crew neck\nChest pocket\nModern slim fit", "everyday"),
]


def payload(case, index):
    name, kind, facts, _ = case
    return {"name": name, "product_type": kind, "sku": f"FIXTURE-{index}",
            "description": facts, "bullets": facts.splitlines(), "profile": "v2", "listingDefaults": True}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(unified_adapter, "TOKEN", "test-token-" * 4)
    return unified_adapter.app.test_client(), {"Authorization": "Bearer " + unified_adapter.TOKEN}


def generate(client, data):
    browser, headers = client
    response = browser.post("/internal/v1/seo/generate", headers=headers, json=data)
    assert response.status_code == 200
    return response.json


@pytest.mark.parametrize("index,case", list(enumerate(CASES)))
def test_each_garment_category(client, index, case):
    data = payload(case, index)
    first = generate(client, data)
    assert case[3] in first["seo_description"].lower()
    assert first == generate(client, data)
    assert "Product features" in first["seo_description"]


def test_name_and_colour_only(client):
    result = generate(client, {"name": "Navy Tee", "sku": "ONLY-NAME", "listingDefaults": True})
    assert result["seo_description"].count("<p>") == 2
    assert "<ul>" not in result["seo_description"]
    assert "Navy" in result["seo_description"]


@pytest.mark.parametrize("profile", ["v1", "v2"])
def test_metadata_unchanged(client, profile):
    data = {"name": "Blue Business Shirt", "sku": "META", "description": "100% cotton",
            "product_type": "Shirt", "profile": profile}
    original = generate(client, data)
    actual = generate(client, {**data, "listingDefaults": True})
    for key in ("seo_title", "meta_title", "focus_keyphrase"):
        assert actual[key] == original[key]
    if original["meta_description"]:
        assert actual["meta_description"] == original["meta_description"]


def test_promotions_and_missing_facts(client):
    data = {"name": "Navy Tee", "description": "Free shipping on cotton orders. No stretch. Returns available.",
            "sku": "NO-FABRIC", "listingDefaults": True}
    copy = generate(client, data)["seo_description"]
    assert all(term not in copy.lower() for term in ("shipping", "returns", "cotton", "stretch", "care instructions"))


@pytest.mark.parametrize("negation", ["non-stretch", "no stretch", "no added stretch", "not stretch", "without stretch"])
def test_negated_stretch(client, negation):
    data = {"name": "Navy Stretch Shirt", "description": f"This shirt has {negation} fabric.",
            "sku": "STRETCH-TEST", "listingDefaults": True}
    assert "allows ease of movement" not in generate(client, data)["seo_description"]


def test_positive_stretch_and_unstated_stretch(client):
    data = {"name": "Navy Shirt", "sku": "STRETCH-TEST", "listingDefaults": True}
    assert "allows ease of movement" in generate(client, {**data, "description": "Stretch cotton fabric"})["seo_description"]
    assert "allows ease of movement" not in generate(client, {**data, "description": "100% cotton"})["seo_description"]


@pytest.mark.parametrize("name,source,expected", [
    ("Ryan 106 Grey Wool Waistcoat",
     "Made from 100% Australian Merino wool.\n100% Australian Merino wool shell\n100% Polyester lining",
     ["Shell: 100% Australian Merino wool", "Lining: 100% Polyester"]),
    ("Moss Navy Jacket", "91% Polyester, 9% Nylon shell\n100% Polyester lining",
     ["Shell: 91% Polyester, 9% Nylon", "Lining: 100% Polyester"]),
    ("Navy Jacket", "Shell: 80% wool / 20% nylon\nLining: 100% polyester\nFilling: 100% cotton",
     ["Shell: 80% wool / 20% nylon", "Lining: 100% polyester", "Filling: 100% cotton"]),
])
def test_component_composition(client, name, source, expected):
    from bs4 import BeautifulSoup
    output = generate(client, {"name": name, "description": source, "listingDefaults": True})["seo_description"]
    soup = BeautifulSoup(output, "html.parser")
    composition = soup.find("strong", string="Composition").parent.find_next_sibling("ul")
    assert [item.get_text() for item in composition.select("li")] == expected


def test_no_verbatim_supplier_sentences(client):
    import re
    from bs4 import BeautifulSoup
    source = "French placket creates a clean, refined finish. The classic peak collar gives this shirt a polished appearance."
    result = generate(client, {"name": "Navy Shirt", "description": source, "bullets": source.split(". "),
                              "listingDefaults": True})["seo_description"]
    sentences = lambda text: {re.sub(r"[^\w\s]", "", line).strip().casefold()
                              for line in re.split(r"[.!?\n]", text) if len(line.split()) >= 6}
    assert not sentences(source) & sentences(BeautifulSoup(result, "html.parser").get_text("\n"))
    assert "French placket" in result
    assert "Classic peak collar" in result


def test_internal_codes_removed_and_colour_preserved(client):
    from web.seo.description_copy import build_description
    output = build_description({"name": "Stone 490 Cotton Stretch Slim Chino", "sku": "STDH490SC-05-30",
                                "description": "97% cotton / 3% spandex"},
                               "490 Cotton Stretch Slim Chino (STDH490SC-05) - Beige", {})
    assert "STDH490SC" not in output
    assert "490" in output and "Beige" in output


def test_known_fit_and_construction(client):
    source = "Modern fit\nSlim leg\nAdjustable waist\nClassic collar\nRounded cuff\nZip security pockets\nButton and zip closure"
    output = generate(client, {"name": "Navy Jacket", "description": source, "listingDefaults": True})["seo_description"]
    for fact in ("Modern fit", "Slim leg", "Adjustable waist", "Classic collar", "Rounded cuffs", "Zip security pockets", "Button and zip closure"):
        assert fact in output


def test_four_deterministic_openings_and_closings(client):
    from bs4 import BeautifulSoup
    openings, closings = set(), set()
    for index in range(30):
        data = {"name": "Navy Tee", "sku": f"VARIANT-{index}", "listingDefaults": True}
        first = generate(client, data)["seo_description"]
        assert first == generate(client, data)["seo_description"]
        paragraphs = BeautifulSoup(first, "html.parser").select("p")
        openings.add(paragraphs[0].get_text())
        closings.add(paragraphs[-1].get_text())
    assert len(openings) == len(closings) == 4
