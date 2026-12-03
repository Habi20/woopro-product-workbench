"""Read-only catalogue dry-run for SEO profile v2."""

import argparse
import csv
import json
import sqlite3
from collections import Counter, defaultdict
from contextlib import closing
from itertools import combinations
from pathlib import Path
from unittest.mock import patch

from .profile_v2 import COLOUR_MAP, generate_v2
from .utils import is_special_series
from .. import db


def _v1(app, row, variants):
    payload = {
        "profile": "v1",
        "name": row["title"], "sku": variants[0]["sku"] if variants else "",
        "description": row["body_html"] or row["description_text"] or "",
        "vendor": row["vendor"] or "", "product_type": row["product_type"] or "",
        "tags": (row["tags"] or "").split(","), "price": row["price_min"] or "",
        "compare_at_price": row["compare_at_min"] or "", "variants": variants,
        "colour": row["colour"] or "",
    }
    with app.test_client() as client:
        result = client.post("/api/generate-seo", json=payload).get_json()
    return result


def _classify_duplicates(records):
    by_title = defaultdict(list)
    for record in records:
        key = record["v2_title"].strip().casefold()
        if key:
            by_title[key].append(record)
    for group in by_title.values():
        for left, right in combinations(group, 2):
            same_product = (
                left["supplier"] != right["supplier"]
                and (
                    (bool(left["colour"]) and left["colour"].casefold() == right["colour"].casefold()
                     and (left["source_title_colour"].casefold() == right["source_title_colour"].casefold()
                          or left["supplier_colour"].casefold() == right["supplier_colour"].casefold()
                          or left["_variant_skus"] == right["_variant_skus"])
                     and bool(left["_sku_bases"] & right["_sku_bases"]))
                    or (not left["colour"] and not right["colour"]
                        and bool(left["_variant_skus"]) and left["_variant_skus"] == right["_variant_skus"])
                )
            )
            for source, other in ((left, right), (right, left)):
                column = "same_product_ids" if same_product else "title_clash_ids"
                source[column].append(str(other["product_id"]))
                if same_product:
                    pair = sorted((left["product_id"], right["product_id"]))
                    source["equivalent_product_group"].append(f"product-{pair[0]}-{pair[1]}")


def _audit(output, records, products, previous):
    standard = [r for r in records if r["profile"] == "v2"]
    mapped = Counter((r["source_title_colour"].title(), r["colour"]) for r in standard
                     if r["source_title_colour"].title() in COLOUR_MAP)
    source_colours = Counter(r["supplier_colour"] or "(missing)" for r in products)
    options = Counter()
    extra = Counter()
    for product in products:
        raw = json.loads(product["raw_json"] or "{}")
        names = {o["name"].strip().casefold() for o in raw.get("options", []) if o.get("name")}
        options.update(names - {"title"})
        extra.update(names - {"title", "size", "shoe size", "pant size", "jacket size", "accessory size", "color", "colour"})
    fields = ("v2_title", "v2_meta_title", "v2_meta", "description", "focus_keyphrase", "category", "colour",
              "flags", "missing_title_colour", "equivalent_product_group", "same_product_ids", "title_clash_ids")
    changes = []
    if previous:
        with Path(previous).open(encoding="utf-8-sig", newline="") as handle:
            old = {r["product_id"]: r for r in csv.DictReader(handle)}
        for r in records:
            before = old.get(str(r["product_id"]), {})
            changed = [key for key in fields if str(r[key]) != before.get(key, "")]
            if changed:
                changes.append({"product_id": r["product_id"], "title": r["title"],
                                "changed_fields": {key: {"before": before.get(key), "after": r[key]} for key in changed}})
    report = {
        "products": len(records),
        "category_counts": dict(Counter(r["category"] for r in records)),
        "flagged_products": sum(bool(r["flags"]) for r in records),
        "flags": dict(Counter(reason for r in records for reason in r["flags"].split("; ") if reason)),
        "configured_colour_mappings": [{"supplier_colour": source, "display_colour": target,
                                         "products": mapped[source, target]} for source, target in COLOUR_MAP.items()],
        "supplier_colours_without_mapping": {k: v for k, v in sorted(source_colours.items()) if k not in COLOUR_MAP},
        "supplier_title_colour_conflicts": [
            {k: r[k] for k in ("product_id", "title", "supplier_colour", "source_title_colour", "colour")}
            for r in standard if "supplier_colour_conflict" in r["flags"]
        ],
        "title_clash_resolutions": [{k: r[k] for k in ("product_id", "base_title", "v2_title", "title_clash_style_code")}
                                    for r in standard if r["title_clash_style_code"]],
        "remaining_title_clash_ids": [r["product_id"] for r in standard if r["title_clash_ids"]],
        "variant_option_product_counts": dict(options.most_common()),
        "extra_variant_option_product_counts": dict(extra.most_common()),
        "changed_product_count": len(changes),
        "changed_rows": changes,
    }
    Path(output).write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run(output, audit_output=None, previous=None):
    # Import the existing generator route without initializing the live DB.
    with patch.object(db, "init_db"):
        from ..app import app
    with closing(sqlite3.connect(db.DB_PATH.as_uri() + "?mode=ro", uri=True)) as connection:
        connection.row_factory = sqlite3.Row
        rows = connection.execute("SELECT * FROM products ORDER BY id").fetchall()
        all_variants = defaultdict(list)
        for variant in connection.execute("SELECT * FROM variants ORDER BY position, id"):
            all_variants[variant["product_id"]].append(dict(variant))
    records = []
    for row in rows:
        variants = all_variants[row["id"]]
        data = {
            "name": row["title"], "description": row["body_html"] or row["description_text"] or "",
            "product_id": row["id"],
            "sku": variants[0]["sku"] if variants else "",
            "product_type": row["product_type"] or "", "tags": (row["tags"] or "").split(","),
            "price": row["price_min"] or "", "compare_at_price": row["compare_at_min"] or "",
            "variants": variants, "colour": row["colour"] or "",
        }
        v1 = _v1(app, row, variants)
        special = is_special_series(row["title"])
        v2 = v1 if special else generate_v2(data)
        trace = v2["trace"]
        sku_bases = {v["sku"].split("-")[0].strip().casefold() for v in variants if v["sku"]}
        records.append({"product_id": row["id"], "title": row["title"],
                        "supplier": row["supplier"], "profile": v2["profile"],
                        "family": trace["family"]["matched"], "category": trace.get("category", ""),
                        "colour": trace.get("colour", row["colour"] or ""),
                        "supplier_colour": trace.get("supplier_colour", row["colour"] or ""),
                        "source_title_colour": trace.get("source_title_colour", ""),
                        "base_title": trace.get("base_title", v2["seo_title"]),
                        "title_clash_style_code": trace.get("title_clash_style_code", ""),
                        "missing_title_colour": v2["profile"] == "v2" and not trace.get("colour"),
                        "v1_title": v1.get("seo_title", ""), "v2_title": v2["seo_title"],
                        "v1_meta": v1.get("meta_description", ""), "v2_meta": v2["meta_description"],
                        "v2_meta_title": v2["meta_title"], "description": v2["seo_description"],
                        "focus_keyphrase": v2["focus_keyphrase"],
                        "flags": "; ".join(trace["flags"]),
                        "sku_bases": "; ".join(sorted(sku_bases)), "_sku_bases": sku_bases,
                        "_variant_skus": {v["sku"].strip().casefold() for v in variants if v["sku"]},
                        "equivalent_product_group": [], "same_product_ids": [], "title_clash_ids": []})
    _classify_duplicates([record for record in records if record["profile"] == "v2"])
    for record in records:
        del record["_sku_bases"]
        del record["_variant_skus"]
        for column in ("equivalent_product_group", "same_product_ids", "title_clash_ids"):
            record[column] = "; ".join(record[column])
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(records[0]) if records else
                                ["product_id", "title", "family", "v1_title", "v2_title", "v1_meta", "v2_meta", "flags"])
        writer.writeheader()
        writer.writerows(records)
    if audit_output:
        _audit(audit_output, records, [dict(row, supplier_colour=row["colour"]) for row in rows], previous)
    return len(records), output


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", default="output/seo_profile_v2_dry_run.csv")
    parser.add_argument("--audit-output")
    parser.add_argument("--previous")
    args = parser.parse_args()
    count, path = run(args.output, args.audit_output, args.previous)
    print(f"Wrote {count} rows to {path}")
