# 🚀 Professional Product Scraper | Hechter & Boston

A modern web-based scraper with advanced image processing capabilities for extracting product catalogs from `hechter.com.au` and `bostonclothing.com.au`, plus a **Supplier Arrivals Dashboard** for preparing reseller product listings.

The [Product Workbench](unified/README.md) adds local WooCommerce product management, bulk imports, and integration with this supplier engine. Use the [isolated staging setup](unified/staging/README.md) for store write tests.

See the [2 December 2026 change log](docs/changelog/2026-12-02.md) for the Workbench and supplier changes through 21:52 Sri Lanka time.

See the [3 December 2026 change log](docs/changelog/2026-12-03.md) for destination tags, searchable attribute terms, and supplier collection checklists.

## 🆕 Supplier Arrivals Dashboard (v3.0)

A persistent catalogue tracker and listing-preparation workspace, accessible via the **"Supplier Dashboard"** tab in the web UI.

### Features

- **Supplier sync** — paginated `products.json` scans for Hechter Paris and Boston Clothing with retries, 429 backoff, and per-run logging. First completed scan creates a baseline (nothing is marked "new"); later scans detect new products, price changes, availability changes, content changes, and products missing after a *complete* scan only.
- **Dashboard tabs** — All suppliers, Hechter, Boston, Saved for later, Listed, Needs review — with image, title, style reference, colour, supplier price vs. compare-at price, availability summary, first-seen / last-checked timestamps, and workflow status.
- **Listing workspace** — side-by-side view: supplier source data, image gallery, variant/SKU table on the left; editable website title, description, features, category, tags, SEO fields, your price, size selection (full variant SKUs preserved), and destination URL on the right.
- **Draft safety** — autosave (2s debounce), drafts stored separately from supplier data so refreshes never overwrite edits.
- **Workflow actions** — Save draft, Copy title/description, Download selected images, Mark listed & next, Skip. "Mark listed" is a manual status, not proof of publication.
- **Duplicate checks** — warns on barcode matches, exact SKU matches, style+colour combinations, and title similarity (weak signal). Import an existing-site product CSV to flag already-listed SKUs.
- **Change alerts** — unacknowledged new-product / price / availability / content / missing alerts with acknowledge controls.
- **Export** — listed/draft products export to CSV including resolved variant SKUs.

### Storage

SQLite database at `output/products.db` (stdlib `sqlite3`, no new dependencies). Tables: `products`, `variants`, `images`, `listings` (drafts), `scan_runs`, `change_events`, `imported_listings`. Raw supplier JSON is preserved alongside normalized fields; `first_seen_at`, `last_seen_at`, and `last_successfully_checked_at` are tracked independently.

### New files

- `web/db.py` — SQLite schema and helpers
- `web/sync.py` — supplier sync engine (baseline + change detection)
- `web/static/js/dashboard.js` — dashboard/workspace frontend

### New API endpoints

`GET /api/dashboard/products` · `GET /api/dashboard/product/<id>` · `GET /api/dashboard/alerts` · `POST /api/dashboard/alerts/acknowledge` · `GET /api/dashboard/scans` · `POST /api/dashboard/sync` · `GET /api/dashboard/sync-status` · `POST /api/dashboard/listing/<id>/save` · `POST /api/dashboard/listing/<id>/status` · `GET /api/dashboard/next-pending` · `POST /api/dashboard/import-csv` · `POST /api/dashboard/export-listed`

## ✨ **Key Features**

### 🎯 **Core Scraping**
- **Single Product Scraping**: Extract detailed product information from URLs
- **Advanced Search**: Search by product name or SKU with smart filtering
- **Colour Variant Detection**: Find all colour variants using HTML parsing and SKU grouping
- **Real-time Progress**: Live scraping status and detailed logs

### 🎨 **Professional Image Processing**
- **9 Platform-Specific Presets**: E-commerce, Instagram Complete, YouTube Thumbnails, Print Ready, and more
- **Intelligent Resizing**: Maintains aspect ratio with smart padding for consistent dimensions
- **Multiple Formats**: JPG, PNG, WebP with optimized compression
- **Quality Control**: Multiple quality levels with file size optimization

### 🔍 **Search Capabilities**
- **Name Search**: Fast search using Shopify API with relevance filtering
- **SKU Search**: Exact SKU matching with full catalog scan
- **Store Selection**: Choose between Hechter Paris and Boston Clothing

---

## 🚀 **Quick Start Guide**

### **Step 1: Setup Environment**
```bash
# Create virtual environment
python -m venv venv

# Activate environment
# Windows:
venv\Scripts\Activate.ps1
# Mac/Linux:
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt
```

### **Step 2: Start the Web Application**
```bash
python run_web.py
```

### **Step 3: Access the Interface**
Open your browser and navigate to:
```
http://localhost:5000
```

### **Step 4: Start Using the Scraper**

#### **🔗 Method 1: Paste URL**
1. Enter a product URL (e.g., `https://hechter.com.au/products/jacque-business-navy-striped-cotton-shirt`)
2. Click **"Scrape Single Product"**
3. View product details and download images

#### **🔍 Method 2: Search Products**
1. Toggle to **"Search Products"** mode
2. Select store (Hechter Paris or Boston Clothing)
3. Choose search type (Name or SKU)
4. Enter search term and click **"Search Products"**
5. Browse results and download images

#### **🎨 Method 3: Find Colour Variants**
1. After scraping a product, click **"Find Colour Variants"**
2. View all colour options with SKU grouping
3. Download variant images

---

## 🎯 **Image Processing Presets**

### **🛒 E-commerce Standard** (800×1200, 2:3)
- Perfect for WooCommerce, Shopify, and most e-commerce platforms
- Format: JPG | Quality: 85%

### **📱 Social Media Pack** (1080×1080, 1:1)
- Instagram, Facebook, Twitter optimized images
- Format: JPG | Quality: 90%

### **📷 Instagram Complete** (1080×1350, 4:5)
- All Instagram formats: posts, stories, reels, and profile
- Format: JPG | Quality: 90%

### **🚀 WebP High Resolution** (800×1200, 2:3)
- Modern web optimization with smaller file sizes
- Format: WebP | Quality: 80%

### **🎬 YouTube Thumbnails** (1280×720, 16:9)
- Optimized for YouTube thumbnails and channel banners
- Format: JPG | Quality: 90%

### **🖨️ Print Ready** (6000×9000, 2:3)
- High resolution 300 DPI images for professional printing
- Format: PNG | Quality: 100%

### **🔧 Custom Sizes** (Various ratios)
- Flexible sizing for specific needs
- Format: JPG | Quality: 85%

---

## 📁 **Project Structure**

```
timothy/
├── README.md                    # This file
├── IMPROVEMENTS_DOCUMENTATION.md # Complete development log
├── requirements.txt             # Python dependencies
├── run_web.py                  # Web server entry point
├── scraper/                    # Core scraping functionality
│   ├── boston_json.py         # Boston Clothing scraper
│   └── hechter_json.py        # Hechter Paris scraper
├── web/                        # Web application
│   ├── app.py                 # Flask backend with all API endpoints
│   ├── image_processor.py     # Enhanced image processing engine
│   ├── templates/             # HTML templates
│   │   └── index.html        # Main UI with all features
│   └── static/                # CSS/JS assets
│       └── js/
│           └── app.js         # Frontend JavaScript
├── output/                     # Generated image downloads
└── venv/                       # Python virtual environment
```

---

## 🎨 **Image Processing Features**

### **Intelligent Resizing**
- **Any Input Size**: Handles images larger or smaller than target
- **Aspect Ratio Preservation**: Maintains proportions without distortion
- **Smart Padding**: Centers images on white canvas for exact dimensions
- **High Quality**: LANCZOS resampling for best results

### **Format Optimization**
- **JPG**: Progressive loading with optimization
- **PNG**: Maximum compression with transparency support
- **WebP**: Advanced compression with `method=6` and `lossless=False`

### **Quality Levels**
- **👍 Good (85%)**: Recommended balance of quality and file size
- **🌟 Best (95%)**: Maximum quality with larger files
- **📦 Fast (70%)**: Smaller files for quick loading

---

## 🔍 **Search & Detection Features**

### **Name Search**
- Uses Shopify's search API with smart filtering
- Requires 2+ word matches for relevance
- Client-side filtering for accuracy

### **SKU Search**
- Full catalog scan for exact matches
- Prefix matching for partial SKUs
- Case-insensitive search

### **Colour Variant Detection**
- **Hechter Paris**: HTML parsing of colour swatch links
- **Boston Clothing**: Handle pattern matching
- **SKU Grouping**: Groups variants by SKU base prefix
- **Method Indicators**: Shows detection method used

---

## 📊 **CSV Export Schema**

| Column | Description |
|--------|-------------|
| store | Store name (Hechter Paris / Boston Clothing) |
| url | Product page URL |
| handle | Product handle (slug) |
| name | Product name |
| price | Parsed numeric price |
| description | Product description (HTML stripped) |
| image_urls | Pipe-separated image URLs |
| sku | SKU if available |
| vendor | Vendor/brand |
| product_type | Product type |
| available | 'true' if in stock |
| total_stock | Total inventory count |

---

## 🛠️ **Tech Stack**

- **Backend**: Flask (Python) with RESTful API
- **Frontend**: Bootstrap 5 + Vanilla JavaScript
- **Image Processing**: Pillow (PIL) with advanced algorithms
- **Scraping**: Shopify JSON API + HTML parsing
- **Data**: Pandas for CSV export

---

## 🚨 **Troubleshooting**

### **Common Issues**

#### **Server Won't Start**
```bash
# Check if port is in use
netstat -ano | findstr :5000

# Kill existing process
taskkill /f /im python.exe
```

#### **JavaScript Errors**
- Refresh the page after server restart
- Check browser console for specific errors
- Ensure all files are saved properly

#### **Image Processing Issues**
- Verify Pillow installation: `pip install Pillow`
- Check output folder permissions
- Ensure sufficient disk space

### **Getting Help**
1. Check the browser console for JavaScript errors
2. Review server logs in the terminal
3. Consult `IMPROVEMENTS_DOCUMENTATION.md` for detailed development log

---

## 📋 **Requirements**

### **Python Dependencies**
```
flask>=2.3.0
requests>=2.31.0
pandas>=2.0.0
beautifulsoup4>=4.12.0
pillow>=10.0.0
```

### **System Requirements**
- Python 3.8 or higher
- 2GB+ RAM for image processing
- 1GB+ disk space for outputs
- Internet connection for scraping

---

## 🔄 **Development & Extension**

### **Adding New Stores**
1. Create new scraper in `scraper/` following existing patterns
2. Add store detection logic in `web/app.py`
3. Update UI with store options

### **Adding Image Presets**
1. Edit `web/image_processor.py` in `SIZE_PRESETS` section
2. Add option to `web/templates/index.html`
3. Update documentation

---

## SEO, Title and Description Generation

The listing workspace's **Generate SEO** button calls `POST /api/generate-seo`.
It fills the SEO and meta fields. The editable website title starts from the
supplier title. Saving a draft records the generated fields and their provenance.

### Profiles

- **v2** is the default for new generations. The standard product branch uses
  the family rules in `web/seo/v2_rules.py` and the generator in
  `web/seo/profile_v2.py`.
- **v1** remains available per request with `"profile": "v1"`. Its standard
  branch maps supplier title terms, appends the SKU, and moves the distinguishing
  colour to the suffix. Its legacy meta fields use character cuts.
- **Millis, Liberty Business, and Lazio** always use their established v1
  formats. Millis includes brand and SKU, Liberty Business uses its series
  title formula, and Lazio uses its own title and description templates.

The default is read from `SEO_PROFILE_DEFAULT` in `web/app.py`. To revert in
PowerShell, stop the current server and start it from the project directory:

```powershell
$env:SEO_PROFILE_DEFAULT = 'v1'; .\venv\Scripts\python.exe run_web.py
```

### V2 family rules

Every family uses `Style Detail Garment - Colour`. The meta description uses
the product name, available fabric and feature facts, and supplier-stated use.

| Family | Match examples | Configured occasion words | Category in the current generator |
|---|---|---|---|
| Formal | Suit, suit jacket, suit trousers, waistcoat, overcoat | business, formal, wedding | Suits, Suits Jackets, Suit Trouser, or Coats |
| Business casual | Shirt, chino, standalone trousers or pants, polo | business, office, smart-casual | Business Shirts, Casual Shirts, Chinos, or Business |
| Casual | Short-sleeve shirt, tee, shorts, jeans, sweatshirt, cardigan | casual, warm-weather, everyday | Casual Shirts or Casual |
| Accessory | Tie, pocket square, belt, socks | formal, business, wedding, everyday | Accessories |
| Shoes | Shoe, loafer, trainer, sneaker, boot | formal, business, casual, everyday | Shoes |
| Kids | Kids, children, boys, girls | casual, everyday, wedding | Kids |
| Wedding | Wedding-related suit, jacket, waistcoat, or outfit | wedding, formal | Wedding |
| Sports coats | Sports coat, jacket, or blazer | business, formal, smart-casual | Sports Coats |
| Uncategorized | No clear match | None | Uncategorized |

The category table describes the current implementation. The decision record
also specifies finer mappings for items such as coats, chinos, and polos.

### Title, description, and meta rules

- V2 standard titles omit the SKU and brand and move the full distinguishing
  colour phrase to the suffix. Missing colours, Classic, and Multi have no suffix.
- Descriptions use supplier facts and configured occasion wording. Missing
  fabric is omitted and flagged. Supplier feature bullets are carried through.
  Review generated copy for supplier shipping, returns, promotions, payment
  plans, or brand-history text before publishing.
- Meta titles use a roughly 60-character word boundary and omit the site name.
  Meta descriptions use fewer than 155 characters and omit price. The
  product name comes first, followed by short material and feature details
  where available. Fabric percentages in descriptions require a recognized fibre.

### Decision trace and draft storage

The workspace shows the matched family and rule, facts used and missing,
allowed and blocked occasion words, title parts, and review flags. V2
suggests a focus keyphrase. The `listings` table stores `seo_profile`,
`seo_profile_version`, `generated_at`, and `focus_keyphrase` with the draft.
The default applies when generation is explicitly requested. Previously
saved SEO stays as stored.

Regression tests are in `tests/test_profile_v2.py`. The catalogue comparison
command is `python -m web.seo.dry_run`, which writes
`output/seo_profile_v2_dry_run.csv`. The comparison reports the applied
profile, category, missing colour, and duplicate-title classifications.
An equivalent product pair shares a SKU base and colour across suppliers.
See `SEO_Audit_Report_01122026.md` for the legacy audit and
`docs/seo_decisions.md` for the approved v2 decisions.

Upload WordPress image files using the filename as the title and leave alt
text, caption, and description unset for this workflow. Colour-variant
detection can bypass the shared supplier client, and availability can show
Unknown when supplier inventory data is absent. Use supplier content with
written reseller permission and respect supplier rate limits.

## 🎨 Legacy v1 Colour-Suffix Product Naming

Newly generated SEO titles now place the distinguishing colour at the end for
consistent naming across colour variants:

- `Sel Black Cotton Linen Casual Shirt` → `Sel Cotton Linen Casual Shirt - Black`
- `Sel White Cotton Linen Casual Shirt` → `Sel Cotton Linen Casual Shirt - White`

### How it works

- Isolated pure function `colour_suffix_title()` in `web/product_naming.py`.
- Called once inside `/api/generate-seo` (`web/app.py`), **standard title
  branch only** — after SKU append and the "Printed" restore, before the
  description is built. `meta_title` inherits the result automatically.
- The colour word/phrase (e.g. `Black`, `Light Blue`) is moved only when it
  appears as a whole word in the title. Products where colour is absent,
  non-differentiating (`Classic`, `Multi`), or already suffixed are returned
  unchanged. Special-series generators (Millis, Liberty Business, Lazio) are
  untouched.

### Scope & preserved behaviour

- Affects **new generations only**: titles produced by clicking "Generate SEO"
  in the listing workspace. Existing drafts, saved listings, supplier product
  titles, CSV exports, images, sync, and dashboard data are never modified.
- `listing_title` (website title field) still defaults to the supplier title
  and remains manually editable — unchanged.

### Revert / disable

- Quick disable: set `COLOUR_SUFFIX_ENABLED = False` in `web/product_naming.py`.
- Full revert: delete `web/product_naming.py`, remove the import and the
  `seo_title = colour_suffix_title(seo_title, colour)` line in `web/app.py`,
  and delete `tests/test_product_naming.py`.

---

## ⚖️ **Compliance & Usage**

- **Public APIs Only**: Uses Shopify's public JSON endpoints
- **Rate Limiting**: Respects robots.txt and implements delays
- **Personal Use**: Intended for personal/internal use only
- **Data Responsibility**: Users are responsible for data usage compliance

---

## Interface styling and rollback

The optional `web/static/css/workbench.css` stylesheet gives the dashboard
and listing workspace a flat desktop layout with quieter surfaces, more compact
table controls, visible keyboard focus, and mobile spacing. It is loaded after
`style.css` in `web/templates/index.html`.

To restore the original appearance, remove the single `css/workbench.css`
stylesheet link from that template and refresh the browser. Re-add the link
after `style.css` to enable the layout again. The base stylesheet and app
workflows are shared by both appearances.

## 📞 **Support**

For issues and questions:
1. Check this README first
2. Review `IMPROVEMENTS_DOCUMENTATION.md` for technical details
3. Check browser console and server logs
4. Verify all dependencies are installed correctly

---

See [Run.md](Run.md) for staging startup. To start Desktop Workbench from `unified`, run `.\start-staging.ps1 -Desktop`.

**Version**: 3.2 - SEO Profile v2  
**Last Updated**: December 1, 2026  
**Status**: Production Ready ✅
