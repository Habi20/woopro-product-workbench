"""
SQLite persistence layer for the supplier arrivals dashboard.

Stores supplier products, variants, images, listing drafts, scan history
and change events. Uses stdlib sqlite3 only - no external dependencies.
"""

import json
import sqlite3
import threading
from datetime import datetime
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent / "output" / "products.db"
DB_PATH.parent.mkdir(exist_ok=True)

_local = threading.local()

SCHEMA = """
CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier TEXT NOT NULL,
    supplier_product_id INTEGER NOT NULL,
    handle TEXT NOT NULL,
    url TEXT NOT NULL,
    title TEXT NOT NULL,
    vendor TEXT,
    product_type TEXT,
    tags TEXT,
    body_html TEXT,
    description_text TEXT,
    raw_json TEXT,
    content_hash TEXT,
    price_min TEXT,
    price_max TEXT,
    compare_at_min TEXT,
    compare_at_max TEXT,
    currency TEXT,
    available_count INTEGER DEFAULT 0,
    variant_count INTEGER DEFAULT 0,
    image_count INTEGER DEFAULT 0,
    supplier_created_at TEXT,
    style_ref TEXT,
    colour TEXT,
    arrival_type TEXT DEFAULT 'initial_import',
    first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    last_successfully_checked_at TEXT,
    missing_since TEXT,
    UNIQUE(supplier, supplier_product_id)
);

CREATE TABLE IF NOT EXISTS variants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    supplier_variant_id INTEGER NOT NULL,
    sku TEXT,
    barcode TEXT,
    title TEXT,
    option1 TEXT,
    option2 TEXT,
    option3 TEXT,
    size TEXT,
    colour TEXT,
    price TEXT,
    compare_at_price TEXT,
    available INTEGER DEFAULT 0,
    inventory_quantity INTEGER,
    position INTEGER,
    UNIQUE(product_id, supplier_variant_id)
);

CREATE TABLE IF NOT EXISTS images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    src TEXT NOT NULL,
    UNIQUE(product_id, position)
);

CREATE TABLE IF NOT EXISTS listings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL UNIQUE REFERENCES products(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending',
    listing_title TEXT,
    listing_description TEXT,
    features TEXT,
    category TEXT,
    tags TEXT,
    seo_title TEXT,
    seo_description TEXT,
    my_price TEXT,
    selected_image_ids TEXT,
    selected_variant_ids TEXT,
    destination_url TEXT,
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scan_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier TEXT NOT NULL,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    status TEXT NOT NULL DEFAULT 'running',
    products_seen INTEGER DEFAULT 0,
    new_count INTEGER DEFAULT 0,
    changed_count INTEGER DEFAULT 0,
    error TEXT
);

CREATE TABLE IF NOT EXISTS change_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
    scan_run_id INTEGER REFERENCES scan_runs(id) ON DELETE SET NULL,
    change_type TEXT NOT NULL,
    old_value TEXT,
    new_value TEXT,
    detected_at TEXT NOT NULL,
    acknowledged INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS imported_listings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sku TEXT,
    barcode TEXT,
    style_ref TEXT,
    colour TEXT,
    source TEXT DEFAULT 'csv_import',
    imported_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_products_supplier ON products(supplier);
CREATE INDEX IF NOT EXISTS idx_products_status ON products(arrival_type);
CREATE INDEX IF NOT EXISTS idx_variants_sku ON variants(sku);
CREATE INDEX IF NOT EXISTS idx_variants_barcode ON variants(barcode);
CREATE INDEX IF NOT EXISTS idx_change_events_type ON change_events(change_type, acknowledged);
"""


def utcnow():
    return datetime.utcnow().isoformat(timespec="seconds")


def get_conn():
    """Return a thread-local sqlite connection."""
    conn = getattr(_local, "conn", None)
    if conn is None:
        conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA journal_mode = WAL")
        _local.conn = conn
    return conn


def init_db():
    conn = get_conn()
    conn.executescript(SCHEMA)
    # Lightweight migrations for DBs created before new columns existed
    for col in ("meta_title", "meta_description", "seo_profile", "seo_profile_version", "generated_at", "focus_keyphrase"):
        try:
            conn.execute(f"ALTER TABLE listings ADD COLUMN {col} TEXT")
        except sqlite3.OperationalError:
            pass  # column already exists
    conn.commit()


def query(sql, params=()):
    return get_conn().execute(sql, params).fetchall()


def query_one(sql, params=()):
    return get_conn().execute(sql, params).fetchone()


def execute(sql, params=()):
    cur = get_conn().execute(sql, params)
    get_conn().commit()
    return cur


def execute_many(sql, params_list):
    conn = get_conn()
    conn.executemany(sql, params_list)
    conn.commit()


def row_to_dict(row):
    if row is None:
        return None
    d = dict(row)
    for key in ("raw_json", "features", "selected_image_ids", "selected_variant_ids"):
        if key in d and isinstance(d[key], str) and d[key]:
            try:
                d[key] = json.loads(d[key])
            except (ValueError, TypeError):
                pass
    return d
