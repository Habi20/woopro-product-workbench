"""
Supplier catalogue sync for the arrivals dashboard.

Paginates each supplier's Shopify products.json endpoint, upserts products
into SQLite and records change events. A scan only marks products as missing
after it completes fully - incomplete/failed scans never remove anything.
"""

import hashlib
import json
import logging
import re
from datetime import datetime

try:
    from . import db
    from scraper.hechter_json import HechterJsonScraper
    from scraper.boston_json import BostonJsonScraper
except ImportError:
    import db
    from scraper.hechter_json import HechterJsonScraper
    from scraper.boston_json import BostonJsonScraper

logger = logging.getLogger(__name__)

SUPPLIERS = {
    "Hechter Paris": {
        "domain": "hechter.com.au",
        "scraper": HechterJsonScraper,
    },
    "Boston Clothing": {
        "domain": "bostonclothing.com.au",
        "scraper": BostonJsonScraper,
    },
}

PAGE_LIMIT = 250
MAX_PAGES = 40  # safety cap (~10k products)


def _clean_html(html):
    if not html:
        return ""
    from bs4 import BeautifulSoup
    return BeautifulSoup(html, "html.parser").get_text(separator=" ").strip()


def _derive_style_and_colour(title, handle):
    """Best-effort style reference / colour derivation. Never invents data."""
    colour = ""
    # Hechter handles embed colour as a hyphenated word (e.g. sel-sand-cotton-linen-casual-shirt)
    parts = handle.split("-")
    known_colours = {
        "navy", "sand", "white", "black", "grey", "gray", "blue", "light", "dark",
        "olive", "tan", "stone", "ivory", "cream", "beige", "brown", "pink",
        "green", "red", "yellow", "purple", "orange", "charcoal", "khaki",
    }
    for p in parts:
        if p.lower() in known_colours:
            colour = p.title()
            break
    style_ref = handle.upper() if handle else ""
    return style_ref, colour


def _content_hash(product):
    """Hash of listing-relevant content (excludes price/stock - tracked separately)."""
    images = [img.get("src", "") for img in product.get("images", [])]
    variants_sig = [
        (v.get("id"), v.get("sku"), v.get("price"), v.get("compare_at_price"),
         v.get("available"), v.get("option1"), v.get("option2"), v.get("option3"))
        for v in product.get("variants", [])
    ]
    payload = json.dumps({
        "title": product.get("title", ""),
        "body_html": product.get("body_html", ""),
        "images": images,
        "variants": variants_sig,
        "product_type": product.get("product_type", ""),
        "tags": product.get("tags", []),
    }, sort_keys=True, default=str)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _price_summary(variants):
    prices = [float(v["price"]) for v in variants if v.get("price") not in (None, "")]
    compare = [float(v["compare_at_price"]) for v in variants
               if v.get("compare_at_price") not in (None, "")]
    return {
        "price_min": str(min(prices)) if prices else "",
        "price_max": str(max(prices)) if prices else "",
        "compare_at_min": str(min(compare)) if compare else "",
        "compare_at_max": str(max(compare)) if compare else "",
    }


def _normalise_product(supplier, product):
    variants = product.get("variants", [])
    images = product.get("images", [])
    available_count = sum(1 for v in variants if v.get("available"))
    prices = _price_summary(variants)
    style_ref, colour = _derive_style_and_colour(product.get("title", ""), product.get("handle", ""))
    tags = product.get("tags", [])
    if isinstance(tags, list):
        tags = ", ".join(tags)

    return {
        "supplier": supplier,
        "supplier_product_id": product.get("id"),
        "handle": product.get("handle", ""),
        "url": f"https://{SUPPLIERS[supplier]['domain']}/products/{product.get('handle', '')}",
        "title": product.get("title", ""),
        "vendor": product.get("vendor", ""),
        "product_type": product.get("product_type", ""),
        "tags": tags,
        "body_html": product.get("body_html", ""),
        "description_text": _clean_html(product.get("body_html", "")),
        "raw_json": json.dumps(product, default=str),
        "content_hash": _content_hash(product),
        **prices,
        "currency": "AUD",
        "available_count": available_count,
        "variant_count": len(variants),
        "image_count": len(images),
        "supplier_created_at": product.get("created_at", ""),
        "style_ref": style_ref,
        "colour": colour,
    }


def _upsert_variants(conn, product_row_id, variants):
    conn.execute("DELETE FROM variants WHERE product_id = ?", (product_row_id,))
    for v in variants:
        opts = [v.get("option1"), v.get("option2"), v.get("option3")]
        # Size/colour best-effort from Shopify options
        size = colour = ""
        for o in opts:
            if not o:
                continue
            ol = o.lower()
            if any(k in ol for k in ("size",)) or re.fullmatch(r"(xxs|xs|s|m|l|xl|xxl|xxxl|\d{2}x\d{2}|\d{2})", ol):
                size = o
            elif ol in {"white", "navy", "black", "grey", "gray", "blue", "sand", "olive",
                        "tan", "stone", "ivory", "cream", "beige", "brown", "pink", "green",
                        "red", "yellow", "purple", "orange", "charcoal", "khaki", "light blue"}:
                colour = o.title()
        conn.execute(
            """INSERT INTO variants
               (product_id, supplier_variant_id, sku, barcode, title,
                option1, option2, option3, size, colour, price, compare_at_price,
                available, inventory_quantity, position)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (product_row_id, v.get("id"), v.get("sku"), v.get("barcode"), v.get("title"),
             v.get("option1"), v.get("option2"), v.get("option3"), size, colour,
             str(v.get("price", "")), str(v.get("compare_at_price") or ""),
             1 if v.get("available") else 0, v.get("inventory_quantity"), v.get("position")),
        )


def _upsert_images(conn, product_row_id, images):
    conn.execute("DELETE FROM images WHERE product_id = ?", (product_row_id,))
    for pos, img in enumerate(images):
        src = img.get("src", "")
        if src:
            conn.execute(
                "INSERT OR REPLACE INTO images (product_id, position, src) VALUES (?,?,?)",
                (product_row_id, pos, src),
            )


def _record_change(conn, product_id, scan_run_id, change_type, old_value, new_value):
    conn.execute(
        """INSERT INTO change_events (product_id, scan_run_id, change_type, old_value, new_value, detected_at)
           VALUES (?,?,?,?,?,?)""",
        (product_id, scan_run_id, change_type, old_value, new_value, db.utcnow()),
    )


def sync_supplier(supplier, log=None):
    """
    Run a full catalogue sync for one supplier.
    Returns a summary dict. Marks scan_run complete only on full success.
    """
    log = log or (lambda m: logger.info(m))
    cfg = SUPPLIERS[supplier]
    scraper = cfg["scraper"](delay=0.5)
    conn = db.get_conn()

    run_id = db.execute(
        "INSERT INTO scan_runs (supplier, started_at, status) VALUES (?,?,?)",
        (supplier, db.utcnow(), "running"),
    ).lastrowid

    seen_ids = set()
    new_count = 0
    changed_count = 0
    products_seen = 0
    error = None

    try:
        page = 1
        while page <= MAX_PAGES:
            url = f"https://{cfg['domain']}/products.json?limit={PAGE_LIMIT}&page={page}"
            data = scraper._get_json(url)
            products = data.get("products", [])
            if not products:
                break

            for product in products:
                pid = product.get("id")
                if pid is None:
                    continue
                seen_ids.add(pid)
                products_seen += 1
                norm = _normalise_product(supplier, product)
                now = db.utcnow()

                existing = db.query_one(
                    "SELECT * FROM products WHERE supplier=? AND supplier_product_id=?",
                    (supplier, pid),
                )

                if existing is None:
                    # Determine arrival type: baseline only if no prior completed scan
                    prior = db.query_one(
                        "SELECT id FROM scan_runs WHERE supplier=? AND status='complete' LIMIT 1",
                        (supplier,),
                    )
                    norm["arrival_type"] = "new_arrival" if prior else "initial_import"
                    norm["first_seen_at"] = now
                    norm["last_seen_at"] = now
                    norm["last_successfully_checked_at"] = now
                    norm["missing_since"] = None

                    cur = conn.execute(
                        """INSERT INTO products
                           (supplier, supplier_product_id, handle, url, title, vendor,
                            product_type, tags, body_html, description_text, raw_json,
                            content_hash, price_min, price_max, compare_at_min, compare_at_max,
                            currency, available_count, variant_count, image_count,
                            supplier_created_at, style_ref, colour, arrival_type,
                            first_seen_at, last_seen_at, last_successfully_checked_at)
                           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                        tuple(norm[k] for k in (
                            "supplier", "supplier_product_id", "handle", "url", "title",
                            "vendor", "product_type", "tags", "body_html", "description_text",
                            "raw_json", "content_hash", "price_min", "price_max",
                            "compare_at_min", "compare_at_max", "currency", "available_count",
                            "variant_count", "image_count", "supplier_created_at",
                            "style_ref", "colour", "arrival_type", "first_seen_at",
                            "last_seen_at", "last_successfully_checked_at")),
                    )
                    row_id = cur.lastrowid
                    _upsert_variants(conn, row_id, product.get("variants", []))
                    _upsert_images(conn, row_id, product.get("images", []))
                    _record_change(conn, row_id, run_id, "new_product", None, norm["title"])
                    new_count += 1
                else:
                    row_id = existing["id"]
                    # Price change
                    if (existing["price_min"] != norm["price_min"] or
                            existing["compare_at_min"] != norm["compare_at_min"]):
                        _record_change(
                            conn, row_id, run_id, "price_change",
                            f"{existing['price_min']}/{existing['compare_at_min']}",
                            f"{norm['price_min']}/{norm['compare_at_min']}",
                        )
                        changed_count += 1
                    # Availability change
                    if existing["available_count"] != norm["available_count"]:
                        _record_change(
                            conn, row_id, run_id, "availability_change",
                            str(existing["available_count"]), str(norm["available_count"]),
                        )
                        changed_count += 1
                    # Content change (title/description/images/variants structure)
                    if existing["content_hash"] != norm["content_hash"]:
                        _record_change(
                            conn, row_id, run_id, "content_change",
                            existing["content_hash"], norm["content_hash"],
                        )
                        changed_count += 1

                    conn.execute(
                        """UPDATE products SET
                           title=?, vendor=?, product_type=?, tags=?, body_html=?,
                           description_text=?, raw_json=?, content_hash=?,
                           price_min=?, price_max=?, compare_at_min=?, compare_at_max=?,
                           available_count=?, variant_count=?, image_count=?,
                           supplier_created_at=?, style_ref=?, colour=?,
                           last_seen_at=?, last_successfully_checked_at=?,
                           missing_since=NULL
                           WHERE id=?""",
                        (norm["title"], norm["vendor"], norm["product_type"], norm["tags"],
                         norm["body_html"], norm["description_text"], norm["raw_json"],
                         norm["content_hash"], norm["price_min"], norm["price_max"],
                         norm["compare_at_min"], norm["compare_at_max"],
                         norm["available_count"], norm["variant_count"], norm["image_count"],
                         norm["supplier_created_at"], norm["style_ref"], norm["colour"],
                         now, now, row_id),
                    )
                    _upsert_variants(conn, row_id, product.get("variants", []))
                    _upsert_images(conn, row_id, product.get("images", []))

            conn.commit()
            log(f"{supplier}: page {page} - {len(products)} products")
            page += 1

        # Complete scan: mark products not seen as missing
        missing = conn.execute(
            "SELECT id, title, supplier_product_id FROM products WHERE supplier=?",
            (supplier,),
        ).fetchall()
        for m in missing:
            if m["supplier_product_id"] not in seen_ids:
                conn.execute(
                    "UPDATE products SET missing_since=? WHERE id=? AND missing_since IS NULL",
                    (db.utcnow(), m["id"]),
                )
                _record_change(conn, m["id"], run_id, "missing_after_scan", m["title"], None)
        conn.commit()

        db.execute(
            """UPDATE scan_runs SET finished_at=?, status='complete',
               products_seen=?, new_count=?, changed_count=? WHERE id=?""",
            (db.utcnow(), products_seen, new_count, changed_count, run_id),
        )
        log(f"{supplier}: sync complete - {products_seen} seen, {new_count} new, {changed_count} changed")
        return {"supplier": supplier, "status": "complete", "seen": products_seen,
                "new": new_count, "changed": changed_count}

    except Exception as e:
        error = str(e)
        logger.exception("Sync failed for %s", supplier)
        log(f"{supplier}: sync FAILED - {error}")
        db.execute(
            """UPDATE scan_runs SET finished_at=?, status='failed', error=?,
               products_seen=?, new_count=?, changed_count=? WHERE id=?""",
            (db.utcnow(), error, products_seen, new_count, changed_count, run_id),
        )
        return {"supplier": supplier, "status": "failed", "error": error,
                "seen": products_seen, "new": new_count, "changed": changed_count}
