from io import BytesIO

import pytest
from PIL import Image

from web import unified_adapter


@pytest.fixture
def adapter(monkeypatch):
    monkeypatch.setattr(unified_adapter, "TOKEN", "test-token-" * 4)
    return unified_adapter.app.test_client(), {"Authorization": "Bearer " + unified_adapter.TOKEN}


def test_auth_and_supplier_permission(adapter, monkeypatch):
    client, headers = adapter
    monkeypatch.setattr(unified_adapter, "APPROVED", set())
    assert client.get("/internal/v1/health").status_code == 401
    assert client.get("/internal/v1/health", headers=headers).status_code == 200
    response = client.post("/internal/v1/scrape/url", headers=headers, json={
        "supplier": "hechter", "url": "https://hechter.com.au/products/shirt"})
    assert response.status_code == 403


@pytest.mark.parametrize("supplier,url", [
    ("hechter", "https://bostonclothing.com.au/products/shirt"),
    ("boston", "https://bostonclothing.com.au@example.test/products/shirt"),
    ("hechter", "https://hechter.com.au/products/two/segments"),
])
def test_supplier_url_is_validated(adapter, monkeypatch, supplier, url):
    client, headers = adapter
    monkeypatch.setattr(unified_adapter, "APPROVED", {"hechter", "boston"})
    response = client.post("/internal/v1/scrape/url", headers=headers, json={"supplier": supplier, "url": url})
    assert response.status_code == 400


def test_collection_pagination_keeps_feed_order_and_deduplicates(adapter, monkeypatch, tmp_path):
    from contextlib import nullcontext
    from types import SimpleNamespace

    client, headers = adapter
    monkeypatch.setattr(unified_adapter, "APPROVED", {"hechter"})
    pages = iter([
        [{"handle": "blue", "title": "Blue"}, {"handle": "navy", "title": "Navy"}],
        [{"handle": "navy", "title": "Navy"}, {"handle": "white", "title": "White"}],
        [],
    ])
    requested = []

    def fetch(url):
        requested.append(url)
        return nullcontext(SimpleNamespace(status_code=200, headers={}, json=lambda: {"products": next(pages)}))

    monkeypatch.setenv("WOPRO_DATA_DIR", str(tmp_path))
    monkeypatch.setattr(unified_adapter, "send_collection", fetch)
    loader = unified_adapter.CollectionLoader
    monkeypatch.setattr(unified_adapter, "CollectionLoader",
                        lambda directory, send, **kw: loader(directory, send, sleep=lambda _: None, **kw))
    response = client.post("/internal/v1/collection", headers=headers, json={
        "supplier": "hechter", "url": "https://hechter.com.au/collections/new-arrivals?sort_by=manual"})
    assert response.status_code == 200
    assert response.json["complete"] is True
    assert [product["title"] for product in response.json["products"]] == ["Blue", "Navy", "White"]
    assert all("sort_by=manual" in url and "limit=250" in url for url in requested)


@pytest.mark.parametrize("name", ["Sel Black Cotton Linen Casual Shirt", "Millis Black Wool Suit Jacket", "Lazio Navy Suit"])
def test_seo_is_same_as_legacy(adapter, name):
    client, headers = adapter
    payload = {"name": name, "description": "100% cotton", "sku": "T100", "profile": "v2"}
    legacy = unified_adapter.legacy.app.test_client().post("/api/generate-seo", json=payload)
    response = client.post("/internal/v1/seo/generate", headers=headers, json=payload)
    assert response.status_code == 200
    assert response.get_json() == legacy.get_json()


def test_new_listing_defaults_fill_sparse_copy_from_supplier_prose(adapter):
    client, headers = adapter
    payload = {"name": "Grey Shirt", "description": "A soft brushed finish gives this shirt extra texture."}
    response = client.post("/internal/v1/seo/generate", headers=headers, json={**payload, "listingDefaults": True})
    assert response.status_code == 200
    copy = response.get_json()
    assert copy["short_description"] == payload["description"]
    assert copy["meta_description"] == payload["description"]


def test_existing_image_preset(adapter):
    client, headers = adapter
    original = BytesIO()
    Image.new("RGB", (160, 80), "red").save(original, "PNG")
    original.seek(0)
    response = client.post("/internal/v1/images/process", headers=headers, data={"image": (original, "example.png")})
    assert response.status_code == 200
    import base64
    image = Image.open(BytesIO(base64.b64decode(response.get_json()["data"])))
    assert image.size == (800, 1200)
    assert image.getpixel((0, 0)) == (255, 255, 255)
    assert image.getpixel((400, 600))[0] > 240

def test_pasted_supplier_details_preserve_facts(adapter):
    client, headers = adapter
    response = client.post("/internal/v1/seo/generate", headers=headers, json={
        "name": "Navy Cotton Pocket Tee", "sku": "S26DT893-11-S",
        "description": "Soft cotton with a tonal pocket.", "vendor": "Boston Clothing",
        "product_type": "T-Shirt", "profile": "v2", "listingDefaults": True,
        "detailsText": "##### **COMPOSITION**\nNatural fibre\n100% Cotton\n##### FIT\nModern slim fit\n##### CARE\nMachine wash cold with similar colours\nDo not bleach\nDo not tumble dry\nLine dry in shade\nWarm iron\n##### STYLE CODE\nS26DT893-11 TEE POCKET\n##### SPECIFICATIONS\nSet in sleeve\nBound crew neck\nChest pocket\nStraight hemline",
    })
    assert response.status_code == 200
    copy = response.json
    for fact in ("100% Cotton", "Modern slim fit", "Chest pocket", "Straight hemline", "Bound crew neck", "Set-in sleeves", "Warm iron", "Do not bleach", "Natural fibre", "Do not tumble dry", "Line dry in shade", "Machine wash cold with similar colours"):
        assert fact in copy["seo_description"]
    assert "S26DT893" not in copy["seo_description"]
    assert copy["meta_description"]
    assert copy["short_description"]
