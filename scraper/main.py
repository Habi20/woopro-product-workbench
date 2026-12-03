import pandas as pd
from pathlib import Path

# Choose JSON-based scrapers for efficiency and reliability
from .hechter_json import HechterJsonScraper
from .boston_json import BostonJsonScraper

OUTPUT_DIR = Path(__file__).resolve().parent.parent / "output"
OUTPUT_DIR.mkdir(exist_ok=True)

def export_to_csv(records, filename):
    if not records:
        print(f"No records to save for {filename}")
        return
    # Define column order for consistency
    columns = [
        "store",
        "url",
        "handle",
        "name",
        "price_raw",
        "price",
        "currency",
        "description",
        "image_urls",
        "sku",
        "vendor",
        "product_type",
        "tags",
        "available",
    ]
    df = pd.DataFrame(records)
    # Ensure all expected columns exist, fill missing with empty strings
    for col in columns:
        if col not in df.columns:
            df[col] = ""
    df = df[columns]
    out_path = OUTPUT_DIR / filename
    df.to_csv(out_path, index=False, encoding="utf-8-sig")
    print(f"Saved {len(df)} rows to {out_path}")

def main():
    print("Starting Hechter JSON scraper...")
    hechter = HechterJsonScraper(delay=0.5)
    hechter_products = hechter.scrape_all_products()
    export_to_csv(hechter_products, "hechter_products.csv")

    print("\nStarting Boston JSON scraper...")
    boston = BostonJsonScraper(delay=0.5)
    boston_products = boston.scrape_all_products()
    export_to_csv(boston_products, "boston_products.csv")

    print("\nExporting combined CSV...")
    all_products = hechter_products + boston_products
    export_to_csv(all_products, "all_products.csv")

if __name__ == "__main__":
    main()
