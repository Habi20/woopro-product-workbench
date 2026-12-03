# Men's Wearhouse Unified Product Management Engine

## Complete Implementation Specification

**Document version:** 1.0\
**Status:** Approved implementation blueprint --- not yet implemented\
**Target store:** https://menswearwarehouse.com.au\
**Initial deployment:** Windows computer (local-first)\
**Future deployment:** Hosted web application\
**Primary destination:** Existing live WordPress + WooCommerce store

------------------------------------------------------------------------

## 1. Purpose and outcomes

Build one unified product-management application for Men's Wearhouse
that supports:

1.  Manual creation and management of WooCommerce products.
2.  Single-product and bulk product entry.
3.  Excel/CSV import and export.
4.  Simple and variable products, including existing WooCommerce global
    size attributes and terms.
5.  Featured images and multiple gallery images.
6.  Draft or Publish selection for each product.
7.  Supplier product extraction from approved Shopify and WooCommerce
    sources.
8.  Reuse of the existing supplier scraper, image-processing and SEO V2
    engines described in the supplied `README.md`.
9.  Grouped colour-variant discovery with individual review before
    import.
10. Reseller listing generation that preserves the supplier's original
    data separately from the edited/generated WooCommerce listing.
11. A Windows desktop application initially, with a supported path to
    hosted web deployment.

The application must not damage, replace, or unnecessarily modify the
existing live store or the existing supplier project.

## 2. Confirmed requirements

### 2.1 Platform and hosting

-   Initial use: Windows computer.
-   Provide both a browser-based local interface and a Windows desktop
    package.
-   The desktop and browser interfaces must use the same application
    services and business rules.
-   Plan for later online deployment without rewriting the product
    workflows.
-   Do not expose WooCommerce credentials in browser JavaScript, desktop
    renderer code, source control, CSV files, or logs.

### 2.2 WooCommerce product management

-   Connect to `menswearwarehouse.com.au`.
-   Retrieve existing WooCommerce product categories.
-   Retrieve existing global product attributes and their terms,
    especially sizes.
-   Retrieve existing brands/taxonomies where the store exposes them
    through supported APIs or a documented integration.
-   Create simple and variable products.
-   Create variations as actual WooCommerce variations, not as size text
    in the description.
-   Default variable-product pricing: one shared price copied to all
    selected variations.
-   Allow individual variation price overrides.
-   Support product title, short description, full description,
    category, brand where available, SKU, regular price, sale price,
    stock settings, featured image and gallery images.
-   Allow Draft or Publish selection for every product.
-   Support product search and editing as a planned product-management
    capability.
-   Detect duplicate SKUs and likely duplicate listings before creation.
-   Provide preview, validation, submission progress and per-item
    results.

### 2.3 Bulk entry

Support both: - Manual multi-product entry in the application. -
Excel/CSV import using a documented downloadable template.

Bulk workflow must validate and preview rows before writing to
WooCommerce. Invalid rows must be identifiable and correctable without
discarding valid rows. Process large imports in controlled batches. Keep
an import report with product IDs and errors.

### 2.4 Supplier integration decisions

-   Reuse the existing supplier application rather than duplicating its
    folder or reimplementing its working logic.
-   Use the existing SEO V2 automatically for new supplier listing
    generation, while allowing manual editing before submission.
-   Preserve original supplier title, description, SKU, URL, price and
    source image references as supplier/source data.
-   Generate a separate WooCommerce listing title, description and SEO
    fields. Never overwrite the stored supplier source data when editing
    the destination listing.
-   Detect all supported colour variants for a supplier product and
    present them together in a review workspace.
-   Allow individual colour selection, correction and approval.
-   Each approved colour can be created as its own WooCommerce product,
    with its own sizes/variations, images, SKU mapping, price, stock and
    SEO. Do not assume all colours share the same size availability,
    inventory or price.
-   Preserve supplier permission and rate-limit safeguards. Only use
    supplier content and images when the store has appropriate reseller
    permission.

## 3. Existing supplier project: preserve and integrate

The supplied supplier `README.md` describes an existing Python/Flask
application with:

-   `run_web.py`
-   `web/app.py`
-   `web/image_processor.py`
-   `web/templates/index.html`
-   `web/static/js/app.js`
-   `scraper/boston_json.py`
-   `scraper/hechter_json.py`
-   SEO modules under `web/seo/`
-   `web/product_naming.py`
-   CSV export and image output workflows
-   Python dependencies including Flask, requests, pandas, BeautifulSoup
    and Pillow.

Documented supplier features include: - Paste a product URL and scrape
one product. - Search Hechter Paris or Boston Clothing by name or SKU. -
Detect colour variants and group related SKUs. - Download product and
variant images. - Image presets for e-commerce, social media, Instagram,
WebP, YouTube, print and custom sizes. - Image resizing with
aspect-ratio preservation and padding, LANCZOS resampling and format
optimisation. - CSV export with store, URL, handle, name, price,
description, image URLs, SKU, vendor, product type, availability and
stock fields. - Existing SEO V1 and V2 profiles, family rules,
special-series generators and decision trace. - Existing regression
tests for SEO V2 and product naming. - Existing source-data,
reseller-permission and rate-limit cautions.

### 3.1 Preservation rules

1.  Treat the existing supplier project as a separately maintained
    subsystem.
2.  Do not copy its folder to create a second independent scraper.
3.  Do not replace the Flask application or rewrite scrapers merely to
    match the new UI.
4.  Keep existing scraper behaviour, image presets, SEO profiles, family
    rules, special-series rules and tests working.
5.  Add an integration adapter/API around the existing Python
    functionality.
6.  Before modifying the supplier project, inspect its actual current
    source files, dependencies, tests and runtime. The README is
    documentation, not proof that every described feature is currently
    working.
7.  Make changes in a version-controlled branch or a full backup copy.
    Do not overwrite the user's current working project.
8.  Run existing tests before and after integration and compare outputs
    on representative supplier products.
9.  If a feature cannot be verified in the actual source code, mark it
    as unverified and inspect it rather than assuming it exists.

### 3.2 Existing SEO rules that must be retained

The supplied README documents: - V2 as the default profile for new
standard product generations. - V1 remains selectable per request. -
Millis, Liberty Business and Lazio use their established V1 formats. -
V2 family rules cover Formal, Business casual, Casual, Accessory, Shoes,
Kids, Wedding, Sports coats and Uncategorized. - Standard V2 titles use
the configured style/detail/garment/colour structure and omit SKU and
brand according to the documented rules. - Special-series formats must
remain isolated from standard title logic. - V2 description generation
uses supplier facts and configured occasion wording; missing fabric is
omitted and flagged. - Supplier feature bullets are carried through. -
Supplier shipping, returns, promotions, payment plans and brand-history
copy must be reviewed before publication. - Meta title and description
length rules and focus-keyphrase suggestion are documented. - The
listing workspace records the applied profile/version, generation time,
focus keyphrase and decision trace. - Existing drafts and saved SEO are
not silently regenerated or changed. - The legacy colour-suffix naming
function affects new generations only and must retain its documented
scope and tests.

Do not silently change these rules. Any proposed SEO rule change must be
separately documented, approved and regression-tested.

## 4. Recommended architecture

### 4.1 Architecture principle

Use one product-management platform with two workspaces and a shared
product processing pipeline:

-   Workspace A: Manual WooCommerce Product Manager.
-   Workspace B: Supplier Import.
-   Shared services: product data model, SEO integration, image
    processing, validation, duplicate detection, approval, audit history
    and WooCommerce publishing.

### 4.2 Recommended components

**Frontend** - React + TypeScript. - Responsive web UI. - Reusable forms
and review tables. - Local browser access during Windows-first phase.

**Desktop shell** - Electron, packaging the same frontend. - Electron
main process owns desktop lifecycle and communicates with the local
backend. - Renderer must not hold WooCommerce consumer secrets. - Use a
secure preload bridge with a narrow, explicit API; disable Node
integration in renderer and enable context isolation.

**New application backend** - Node.js + TypeScript. - Owns
authentication/session, WooCommerce API calls, product orchestration,
import queues, validation, logs and application settings. - Uses a
WooCommerce client wrapper and typed service layer. - Calls the existing
Python supplier engine through a defined local/internal API.

**Existing Python subsystem** - Keep Flask/Python scraper and SEO/image
logic as a separately deployable service. - Add a versioned integration
API or adapter rather than importing fragile internal functions across
runtimes. - Restrict the integration API to localhost during local use,
or private network/authenticated service-to-service access when
hosted. - Validate request schemas and return structured errors.

**Local persistence** - SQLite for local settings, job history, source
records, import drafts, mapping tables and audit history. - Do not treat
local SQLite as the authoritative WooCommerce product database. - Use
migrations and backups.

**Image handling** - Reuse existing image processor where appropriate. -
Use temporary staging directories and stable file identifiers. - Verify
MIME type, actual file format, dimensions, file size and successful
upload. - Preserve original supplier image URL/reference separately from
processed local file and WordPress media ID.

### 4.3 Deployment topology

**Initial Windows mode** - Electron desktop shell. - Local Node backend
bound to `127.0.0.1` only. - Existing Python service bound to
`127.0.0.1` only. - SQLite database and protected local
secrets/configuration. - Browser mode may access the same local service
through localhost.

**Future hosted mode** - React frontend hosted over HTTPS. - Node
backend hosted on a supported server/container platform. - Python
supplier service deployed as a private internal service. - Managed
database may replace SQLite after a planned migration. - Secrets stored
in hosting secret manager/environment configuration. - Authenticated
user access, role permissions, rate limits, monitoring and backups. -
Never expose the Python scraper integration API or WooCommerce
credentials publicly.

## 5. Main application modules

### 5.1 Dashboard

Show: - Total products created through the app. - Drafts created. -
Published products. - Recent import jobs. - Failed/requires-review
items. - Supplier source breakdown. - Quick actions: Add Product, Bulk
Entry, Supplier Import.

Counts must be based on verified local job history or WooCommerce API
responses, and must be labelled accordingly.

### 5.2 WooCommerce connection and settings

-   Store URL configuration.
-   Consumer key and secret entry with masked display.
-   Connection test.
-   Read-only capability check.
-   Retrieve categories, attributes, terms, brands and relevant store
    settings.
-   Show last successful sync time.
-   Allow credential rotation.
-   Provide a disconnect action that removes local credentials.
-   Store secrets outside the repository and outside frontend bundles.
-   Use least-privilege credentials dedicated to this integration.

### 5.3 Single product editor

Fields: - Product type: Simple or Variable. - Product title. - Slug
(optional; allow WooCommerce to generate if blank). - Short
description. - Full description. - Category selection from live store
data. - Brand selection if supported. - SKU. - Regular price. - Sale
price and optional sale schedule if implemented. - Stock management
toggle, quantity and stock status. - Featured image. - Multiple gallery
images. - Status: Draft or Publish. - SEO title, meta description and
focus keyphrase if a supported SEO plugin integration is confirmed. -
Internal notes/source fields not sent to the public listing.

### 5.4 Variable product editor

-   Select existing global WooCommerce attribute, especially Size.
-   Retrieve terms from the store; do not hardcode S/M/L/XL or create
    duplicate global attributes.
-   Allow choosing the existing size terms.
-   Set attribute visible and used-for-variations flags correctly.
-   Generate one variation per selected size.
-   Default price copied from parent/default price to each variation.
-   Allow individual variation price override.
-   Support per-variation SKU, stock quantity/status, image if required
    and enabled.
-   Validate unique variation SKUs.
-   Show a variation matrix before creation.
-   Do not assume a size term exists merely because it appears in the UI
    cache; validate against current store data before submission.
-   For products with more than one attribute, provide a controlled
    combination builder and prevent accidental combinatorial explosion.

### 5.5 Product image manager

-   Upload one featured image.
-   Upload multiple gallery images.
-   Drag/reorder gallery images.
-   Remove or replace an image before submission.
-   Preview each image.
-   Optionally apply existing e-commerce image preset.
-   Preserve aspect ratio; do not distort product images.
-   Show image processing errors individually.
-   Upload to WordPress Media Library and use returned media IDs in
    product payloads.
-   For the existing documented WordPress image workflow, use the
    filename as the media title and leave alt text, caption and
    description unset unless a later approved requirement changes this.

### 5.6 Manual bulk entry

-   Add multiple product rows/cards.
-   Duplicate a row as a starting point.
-   Set common defaults for selected rows (category, status, price,
    brand) while allowing per-row overrides.
-   Support simple and variable products.
-   Support per-row image selection.
-   Validate each row independently.
-   Show a review table and errors before submission.
-   Allow removal or correction of rows without losing the rest of the
    batch.

### 5.7 Excel/CSV import

Provide: - Downloadable template. - Template version number. -
Required/optional field documentation. - Import preview and column
mapping. - Validation report. - Row-level errors. - Support image URLs
only where permitted and reliably accessible; otherwise accept local
file mapping or a separate image manifest. - Clear handling of multiple
gallery images (documented delimiter or companion sheet). - Support
simple and variable product rows, with a stable parent/group identifier
for variations. - Do not infer variable product groupings from similar
titles alone. - Provide an exportable error report. - Never submit until
the user confirms.

### 5.8 Product search and editing

-   Search WooCommerce products by name, SKU and product ID.
-   Filter by product type, category, status and date where supported.
-   Display product IDs and edit links.
-   Load existing product data before editing.
-   Show a before/after diff for changes.
-   Require explicit confirmation before updating a live product.
-   Do not silently replace existing gallery images, descriptions,
    prices or stock.
-   Keep an audit record of changes made by the application.

### 5.9 Import history and job manager

For each job record: - Job ID. - Date/time. - Source type (manual, CSV,
supplier). - Supplier/store name where relevant. - Number of
rows/products. - Created, skipped, failed and awaiting-review counts. -
WooCommerce product IDs and URLs returned by the API. - Error details
and retry eligibility. - User-selected Draft/Publish status. - Source
references and processing version.

Retries must be idempotent: retrying a failed job must not create
duplicate products or variations.

## 6. Supplier Import workspace

### 6.1 Supplier registry

Create a supplier connector registry. Each connector should declare: -
Supplier ID and display name. - Base domain and allowed domains. -
Connector type (Shopify public endpoint, WooCommerce public endpoint,
permitted HTML parser, approved API). - Authentication requirements if
any. - Rate limits and delays. - Supported search modes. - Supported
product extraction fields. - Image extraction method. - Colour-variant
detection method. - Availability/stock data reliability. -
Terms/permission notes. - Connector version and health status.

Initial connectors: - Hechter Paris. - Boston Clothing.

Future Shopify/WooCommerce suppliers must be added as separate connector
modules following the same interface. Do not assume every Shopify or
WooCommerce store exposes the same endpoints or data. Public
availability does not automatically grant permission to reuse supplier
content or images.

### 6.2 Supplier product discovery

Support: - Paste supplier product URL. - Search supplier catalogue by
product name. - Search by SKU. - Choose supplier. - Browse results and
inspect extracted fields. - Download/preview images only where
permitted. - Show missing/unavailable fields explicitly. - Respect
robots.txt, supplier terms, rate limits and access controls. - Do not
bypass login, paywalls, anti-bot controls or other technical
restrictions.

### 6.3 Supplier source record

Store immutable/original source information separately: - Supplier
ID/name. - Canonical source URL. - Supplier product handle/ID. -
Original title. - Original description (and extracted plain-text version
if useful). - Original SKU and SKU base/grouping. - Original
vendor/brand. - Original price and currency. - Original
availability/stock when available. - Original product type. - Original
image URLs and source references. - Extraction timestamp. - Connector
version. - Permission/provenance notes. - Extraction warnings and
missing fields.

The source record must not be overwritten by generated SEO or
destination editing. If a new extraction is performed, store a new
snapshot/version or a clearly audited update.

### 6.4 Listing generation

-   Create a separate destination listing draft from the source record.
-   Use existing SEO V2 automatically for new supplier listing
    generation.
-   Allow the user to edit generated website title, description and
    supported SEO fields.
-   Display matched family, rule, facts used/missing and review flags
    where the existing engine provides them.
-   Keep V1 selection available where the existing engine supports it.
-   Preserve special-series SEO formats and current defaults.
-   Never regenerate previously saved SEO silently.
-   Do not publish supplier shipping, returns, promotions, payment plans
    or brand-history copy without review.
-   Flag unsupported claims and missing material/fabric information.
-   Do not invent fabric, features, stock, price, origin, warranty or
    other product facts.

### 6.5 Colour-variant discovery and review

-   Run the existing supplier-specific colour-variant detection.
-   Group detected variants using the connector's verified grouping
    method.
-   Show the detection method and confidence/evidence.
-   Show colour name, supplier SKU, SKU base, URL and images for each
    colour.
-   Allow the user to include/exclude each colour.
-   Allow manual correction of colour labels and SKU mappings.
-   Allow image review and assignment.
-   Do not assume every colour has the same sizes or availability.
-   For each approved colour, create a separate destination product by
    default.
-   Allow each colour to have separate title, SEO, images, price, stock
    and size availability.
-   Detect duplicate destination products before creation.
-   Show all approved colours in one batch review before submitting.

## 7. Shared product data model

Use distinct entities for source data, destination listings and
WooCommerce records.

Suggested entities:

### `suppliers`

-   `id`
-   `name`
-   `base_domain`
-   `connector_type`
-   `connector_version`
-   `enabled`
-   `permission_status`
-   `rate_limit_config`
-   `created_at`
-   `updated_at`

### `supplier_products`

-   `id`
-   `supplier_id`
-   `source_url`
-   `source_product_id`
-   `source_handle`
-   `source_title`
-   `source_description`
-   `source_sku`
-   `source_sku_base`
-   `source_brand`
-   `source_price`
-   `source_currency`
-   `source_availability`
-   `source_stock`
-   `source_product_type`
-   `source_snapshot_json`
-   `extracted_at`
-   `connector_version`
-   `provenance_notes`

### `supplier_product_images`

-   `id`
-   `supplier_product_id`
-   `source_image_url`
-   `local_file_path`
-   `processed_file_path`
-   `media_type`
-   `width`
-   `height`
-   `checksum`
-   `sort_order`
-   `processing_preset`
-   `wordpress_media_id`

### `supplier_variants`

-   `id`
-   `supplier_product_id`
-   `colour_name`
-   `source_variant_id`
-   `source_sku`
-   `source_sku_base`
-   `source_url`
-   `availability`
-   `variant_snapshot_json`
-   `review_status`

### `listings`

-   `id`
-   `supplier_product_id` (nullable for manual products)
-   `listing_title`
-   `listing_slug`
-   `short_description`
-   `description`
-   `brand_mapping`
-   `category_mapping`
-   `sku`
-   `regular_price`
-   `sale_price`
-   `currency`
-   `product_type`
-   `status_requested`
-   `seo_profile`
-   `seo_profile_version`
-   `seo_title`
-   `meta_description`
-   `focus_keyphrase`
-   `seo_generation_trace`
-   `manual_edits_json`
-   `review_status`
-   `created_at`
-   `updated_at`

### `listing_variations`

-   `id`
-   `listing_id`
-   `global_attribute_id`
-   `attribute_term_id`
-   `attribute_name`
-   `attribute_value`
-   `sku`
-   `regular_price`
-   `sale_price`
-   `stock_managed`
-   `stock_quantity`
-   `stock_status`
-   `image_id`
-   `override_flags`

### `woocommerce_records`

-   `id`
-   `listing_id`
-   `woocommerce_product_id`
-   `woocommerce_variation_id`
-   `product_permalink`
-   `published_status`
-   `last_synced_at`
-   `last_payload_hash`
-   `sync_state`

### `import_jobs`

-   `id`
-   `job_type`
-   `source_type`
-   `supplier_id`
-   `status`
-   `total_items`
-   `created_count`
-   `skipped_count`
-   `failed_count`
-   `requested_status`
-   `started_at`
-   `completed_at`
-   `error_summary`

### `import_job_items`

-   `id`
-   `job_id`
-   `listing_id`
-   `row_number`
-   `status`
-   `woocommerce_product_id`
-   `error_code`
-   `error_message`
-   `retry_count`
-   `idempotency_key`

### `audit_events`

-   `id`
-   `actor`
-   `action`
-   `entity_type`
-   `entity_id`
-   `before_json`
-   `after_json`
-   `created_at`

Use migrations, foreign keys and appropriate indexes. Do not store API
secrets in these ordinary business tables.

## 8. API and integration contracts

Use versioned endpoints and schema validation. Exact route names may be
adapted during implementation, but the contracts and responsibilities
must remain.

### 8.1 New application API

-   `GET /api/v1/health`
-   `POST /api/v1/woocommerce/test-connection`
-   `GET /api/v1/woocommerce/categories`
-   `GET /api/v1/woocommerce/attributes`
-   `GET /api/v1/woocommerce/attributes/:id/terms`
-   `GET /api/v1/woocommerce/brands` (only if supported)
-   `POST /api/v1/products/validate`
-   `POST /api/v1/products`
-   `POST /api/v1/products/bulk`
-   `GET /api/v1/products`
-   `GET /api/v1/products/:id`
-   `PATCH /api/v1/products/:id`
-   `POST /api/v1/imports/preview`
-   `POST /api/v1/imports`
-   `GET /api/v1/imports/:jobId`
-   `POST /api/v1/imports/:jobId/retry`
-   `POST /api/v1/suppliers/:supplierId/scrape`
-   `POST /api/v1/suppliers/:supplierId/search`
-   `POST /api/v1/supplier-products/:id/variants/discover`
-   `POST /api/v1/supplier-products/:id/listing-drafts`
-   `POST /api/v1/listings/:id/generate-seo`
-   `POST /api/v1/listings/:id/preview`
-   `POST /api/v1/listings/:id/submit`
-   `GET /api/v1/jobs/:jobId`

### 8.2 Existing Python integration API

Add a small adapter layer around the existing Flask project. Suggested
internal routes:

-   `GET /internal/v1/health`
-   `POST /internal/v1/scrape/url`
-   `POST /internal/v1/search`
-   `POST /internal/v1/variants/discover`
-   `POST /internal/v1/images/process`
-   `POST /internal/v1/seo/generate`
-   `GET /internal/v1/capabilities`

Use typed request/response schemas, connector identifiers, timeouts and
structured error responses. Bind to localhost initially. Require an
internal token or equivalent service authentication even on the local
integration boundary.

The Node backend must not scrape supplier websites itself if the
existing Python connector is the approved implementation for that
supplier. It should call the Python adapter and orchestrate the returned
source data.

## 9. WooCommerce integration behaviour

### 9.1 Connection

-   Use the official WooCommerce REST API over HTTPS.
-   Create a dedicated API key with only the permissions required for
    product/media workflows.
-   Test read access before enabling write actions.
-   Confirm API compatibility and store configuration.
-   Keep secrets server-side.
-   Never log secrets or include them in error messages.

### 9.2 Product creation

-   Create parent product with correct type and attributes.
-   For variable products, create the parent first and then variations.
-   Use existing global attribute IDs and existing term values.
-   Attach media using WordPress media IDs returned from successful
    uploads.
-   Record returned product and variation IDs.
-   Verify created product status and permalink after submission.

### 9.3 Draft and Publish

-   Each product/listing must have an explicit requested status.
-   Default new supplier imports to Draft unless the user explicitly
    selects Publish.
-   Bulk jobs may contain a mixture of Draft and Publish items.
-   Do not infer approval from a successful preview.
-   Show a final confirmation screen before any live publishing.
-   A failed variation must not be silently reported as a fully
    successful variable product.

### 9.4 Updates

-   Separate create and update operations.
-   Require explicit selection of an existing destination product.
-   Display a before/after diff.
-   Do not overwrite stock, price, description or images without showing
    the proposed changes.
-   Provide a safe way to leave existing fields unchanged.

## 10. SKU and duplicate management

-   Check SKU uniqueness against WooCommerce before creation.
-   Check the local source/listing history.
-   Check supplier product ID, canonical URL and supplier SKU.
-   Use a deterministic idempotency key for each source/listing
    operation.
-   Do not assume that matching product titles mean duplicates.
-   Colour variants may have distinct SKUs and must be handled
    separately.
-   If a duplicate is found, offer review/skip/update only where update
    is explicitly confirmed.
-   Never silently overwrite an existing product.
-   Preserve supplier SKU separately from the destination SKU.

## 11. Resale pricing and margin support

The data model should preserve supplier cost and currency separately
from WooCommerce selling price.

A later resale-pricing module may support: - Supplier cost. - Supplier
currency. - Exchange rate and rate timestamp/source. - Freight, duty,
tax and other landed-cost inputs. - Desired margin or markup. -
Suggested retail price. - Manual selling-price override. - Estimated
gross profit and margin.

Do not invent exchange rates, taxes, freight or customs costs. All
calculations must show their inputs and assumptions. The initial release
may store source cost and destination price without implementing a full
landed-cost calculator.

## 12. Image processing and media rules

-   Reuse the existing image-processing engine and presets where
    appropriate.
-   Preserve originals and record processed derivatives.
-   Keep aspect ratio; never stretch product imagery.
-   Support featured image and ordered gallery.
-   Validate image type, dimensions, file size and content.
-   Use safe filenames and avoid overwriting unrelated files.
-   Record source URL and local checksum.
-   Upload to WordPress Media Library and store returned media ID.
-   Set filename as media title and leave alt text, caption and
    description unset for the documented existing workflow unless a
    separately approved SEO/accessibility requirement changes this.
-   Do not scrape or reuse images without appropriate rights.

## 13. Security and privacy

Mandatory: - WooCommerce secrets only in protected backend
configuration. - No secrets in frontend, Electron renderer, README
examples, CSV templates, screenshots or logs. - Local backend binds to
`127.0.0.1` in Windows-first mode. - Protect local API endpoints against
cross-origin requests and unauthorized calls. - Use Electron context
isolation and a narrow preload bridge. - Validate all inputs
server-side. - Restrict supplier connectors to approved domains. - Apply
timeouts and rate limits. - Avoid arbitrary URL fetching to prevent
SSRF; validate schemes, DNS/IP ranges and redirects. - Store uploaded
files in controlled directories and validate content. - Use HTTPS for
all external services. - Provide credential rotation and removal. -
Audit product creation and updates. - Back up the local database and
configuration (excluding plaintext secrets). - Future hosted mode must
include user authentication, authorization, secure secret storage,
monitoring and backups.

## 14. Error handling and recovery

Use structured error categories: - Connection/authentication error. -
Permission error. - Invalid category/attribute/term. - SKU conflict. -
Image download/processing/upload error. - Supplier extraction failure. -
SEO generation failure. - WooCommerce validation error. - Variation
creation failure. - Rate limit/temporary service error. - Unknown error.

For each failed item: - Show a readable explanation. - Preserve
user-entered data. - Preserve source record and processing results. -
Offer retry only when safe. - Use idempotency to avoid duplicate
creation. - Do not claim success until WooCommerce confirms it. -
Provide a downloadable error report.

## 15. Testing and quality assurance

### 15.1 Existing supplier project regression

Before integration: - Run the existing test suite. - Run documented SEO
tests such as `tests/test_profile_v2.py` and product-naming tests if
present. - Run the documented SEO dry-run comparison if available. -
Capture representative outputs for standard products and special
series. - Test Hechter and Boston extraction, SKU search and colour
grouping. - Test image presets and output formats.

After integration: - Repeat the same tests and compare results. -
Confirm the new adapter has not changed SEO output unexpectedly. -
Confirm supplier source data remains unchanged by listing edits.

### 15.2 WooCommerce integration tests

Use a staging/test store wherever possible. If only the live store is
available, first perform read-only connection tests. Do not create test
products on the live store without explicit approval.

Test: - Connection and permissions. - Category and attribute
retrieval. - Existing size term retrieval. - Simple product Draft
creation. - Simple product Publish creation (only with approval). -
Variable product with multiple sizes. - Shared variation pricing. -
Individual price override. - Featured and gallery images. - Duplicate
SKU rejection. - Product update diff. - Mixed Draft/Publish bulk job. -
Partial failure and retry. - Import report accuracy.

### 15.3 Supplier workflow tests

-   URL scrape for each supported supplier.
-   Search by name and SKU.
-   Variant discovery and grouping.
-   Missing colour/SKU handling.
-   Separate listing creation.
-   SEO V2 generation and manual edit.
-   Source data immutability.
-   Supplier permission/rate-limit safeguards.
-   Duplicate re-import prevention.

### 15.4 UI and packaging tests

-   Windows supported-version installation.
-   First launch and configuration.
-   Browser local access.
-   Desktop app and backend startup/shutdown.
-   Image upload and large gallery.
-   Keyboard navigation and validation messages.
-   Long-running import progress.
-   App restart during/after a job.
-   Backup and restore.

## 16. Implementation phases and exit criteria

### Phase 0 --- Inspect and baseline existing projects

Tasks: - Obtain the actual current supplier project folder/ZIP. -
Inspect code, dependencies, tests and current working tree. - Confirm
current README against implementation. - Run baseline tests. - Create
backup/version-control branch. - Confirm WooCommerce API availability
with read-only calls.

Exit criteria: - Existing supplier functionality is understood and
baseline captured. - No live store writes performed.

### Phase 1 --- Core application foundation

Tasks: - Create React/TypeScript frontend. - Create Node/TypeScript
backend. - Create SQLite schema and migrations. - Add
configuration/secrets handling. - Add WooCommerce connection test. -
Retrieve categories, attributes and terms. - Add health and diagnostics
screen.

Exit criteria: - Secure read-only connection works. - Existing sizes and
categories display accurately.

### Phase 2 --- Single product manager

Tasks: - Simple product editor. - Variable product editor. - Existing
global size selection. - Shared and overridden variation pricing. -
Featured and gallery image handling. - Draft/Publish choice. - Preview
and validation.

Exit criteria: - Approved test product can be created correctly in a
staging store or after explicit live-store approval.

### Phase 3 --- Bulk product manager

Tasks: - Manual multi-product entry. - Excel/CSV template and parser. -
Column mapping and validation. - Preview. - Batch queue. - Row-level
results and retry. - Idempotency and duplicate detection.

Exit criteria: - Mixed valid/invalid batch is handled without losing
valid data or creating duplicates.

### Phase 4 --- Supplier integration adapter

Tasks: - Add versioned internal API to existing Python project. -
Connect Node backend to Python service. - Integrate existing URL scrape,
search, image processing and variant discovery. - Keep existing scraper
implementation intact.

Exit criteria: - Supplier data can be extracted through the new
application without changing existing scraper results.

### Phase 5 --- SEO and listing pipeline

Tasks: - Integrate SEO V2. - Preserve V1 and special-series rules. -
Keep source and destination records separate. - Add manual editing and
decision trace. - Add review warnings.

Exit criteria: - Generated output matches existing SEO engine rules and
passes regression tests.

### Phase 6 --- Colour variant review and supplier publishing

Tasks: - Group colour variants. - Individual selection and correction. -
Separate destination listing per approved colour. - Independent size,
price, stock, image and SEO review. - Batch Draft/Publish confirmation.

Exit criteria: - All selected colours can be reviewed and submitted
independently with correct mappings.

### Phase 7 --- Windows packaging

Tasks: - Electron integration. - Secure preload and context isolation. -
Windows installer. - Local service lifecycle. - Local database
backup/restore. - First-run setup.

Exit criteria: - A clean Windows machine can install and run the
application with documented setup.

### Phase 8 --- Web deployment readiness

Tasks: - Externalise configuration. - Add authentication/roles. - Deploy
Node and Python services privately. - Replace local-only assumptions. -
Add managed persistence and backup. - Add HTTPS, monitoring and rate
limiting.

Exit criteria: - Hosted deployment works without changing core product
or supplier business rules.

## 17. Definition of done / acceptance checklist

### WooCommerce

-   [ ] Secure connection to `menswearwarehouse.com.au`.
-   [ ] Existing categories load.
-   [ ] Existing global sizes load.
-   [ ] Existing brand taxonomy loads where supported.
-   [ ] Simple product creation works.
-   [ ] Variable product creation works.
-   [ ] Variation pricing defaults to shared price.
-   [ ] Individual variation overrides work.
-   [ ] Featured image and gallery work.
-   [ ] Draft and Publish work per product.
-   [ ] SKU duplicate detection works.
-   [ ] Product search and safe editing work.

### Bulk

-   [ ] Manual bulk entry works.
-   [ ] Excel/CSV template downloads.
-   [ ] CSV/XLSX import preview works.
-   [ ] Row-level validation works.
-   [ ] Mixed product statuses work.
-   [ ] Job progress and results work.
-   [ ] Retry is idempotent.

### Supplier

-   [ ] Existing Hechter connector works.
-   [ ] Existing Boston connector works.
-   [ ] Supplier URL scrape works.
-   [ ] Name/SKU search works.
-   [ ] Colour variants are grouped and reviewable.
-   [ ] Supplier source data remains preserved.
-   [ ] Separate WooCommerce listing is generated.
-   [ ] Existing SEO V2 runs automatically.
-   [ ] SEO output remains manually editable.
-   [ ] Special-series SEO rules remain intact.
-   [ ] Existing tests pass.
-   [ ] Supplier rate limits and permissions are respected.

### Deployment and security

-   [ ] Local browser app works.
-   [ ] Windows desktop package works.
-   [ ] Secrets are not exposed in client code.
-   [ ] Local backend is restricted to localhost.
-   [ ] Error handling and logs are useful and safe.
-   [ ] Database backup/restore works.
-   [ ] Web deployment path is documented.

## 18. Explicit non-goals for the first release

Unless separately approved, do not: - Replace the WordPress theme or
storefront. - Rebuild the existing supplier scraper from scratch. -
Rewrite the SEO V2 rules. - Automatically publish every imported
supplier product. - Automatically update existing WooCommerce products
on supplier re-scrape. - Assume every supplier supports the same
Shopify/WooCommerce endpoints. - Bypass supplier authentication, rate
limits, robots directives or technical restrictions. - Invent missing
product facts, fabric composition, sizes, stock or prices. - Implement a
full accounting, purchasing or warehouse system. - Deploy publicly
before security and authentication review.

## 19. Required project handover documents

The implementation repository should contain: - `README.md` --- setup,
run, build and troubleshooting. - `IMPLEMENTATION_SPEC.md` --- this
approved specification. - `ARCHITECTURE.md` --- components and service
boundaries. - `API_CONTRACTS.md` --- endpoint schemas and examples. -
`DATA_MODEL.md` --- entities, relationships and migrations. -
`SECURITY.md` --- secrets, permissions and threat controls. -
`SUPPLIER_CONNECTORS.md` --- connector rules and supported
capabilities. - `SEO_INTEGRATION.md` --- existing SEO V1/V2 integration
and preserved rules. - `TEST_PLAN.md` --- test cases and results. -
`.env.example` --- variable names only; never real credentials. -
`CHANGELOG.md` --- implementation changes and migrations.

## 20. Implementation instructions for the coding agent

1.  Read this specification completely before editing.
2.  Inspect the actual existing supplier project and its current
    version. Do not rely on README claims alone.
3.  Do not invent missing files, API capabilities, supplier endpoints or
    WooCommerce taxonomies.
4.  Establish a baseline and backup before changes.
5.  Implement in the phases above. Do not skip directly to supplier
    publishing.
6.  Keep the existing Python supplier/SEO engine isolated behind a
    versioned adapter.
7.  Keep the new Node backend responsible for WooCommerce operations.
8.  Keep all secrets server-side.
9.  Use the actual store's existing categories and global attribute
    terms; never create duplicates automatically.
10. Make all write operations previewable and explicitly confirmed.
11. Do not write to the live WooCommerce store until the user explicitly
    authorises a test or production write.
12. Run relevant tests after each phase and report exact results.
13. If a requirement conflicts with existing source behaviour, stop and
    explain the conflict rather than silently changing the old engine.
14. Do not claim a phase is complete until its acceptance criteria have
    been tested.
15. Keep implementation documentation and changelog current.

------------------------------------------------------------------------

## Appendix A --- Source and assumption boundaries

### Confirmed by the user

-   Live WooCommerce store: `menswearwarehouse.com.au`.
-   Existing categories and sizes are configured.
-   Windows computer first; web deployment later.
-   Both browser and desktop application.
-   Single and manual bulk entry plus Excel/CSV.
-   Simple and variable products.
-   Shared default variation price with individual overrides.
-   Draft/Publish choice per product.
-   Integrate existing supplier extraction project.
-   Existing SEO V2 automatically, with manual editing.
-   Preserve supplier source information and generate separate
    destination listing.
-   Import all detected colour variants together for individual review.

### Derived from the supplied supplier README

-   Existing Python/Flask application and project layout.
-   Hechter Paris and Boston Clothing scraper modules.
-   URL scraping, name/SKU search and colour-variant discovery.
-   Existing image-processing presets and CSV schema.
-   Existing SEO V1/V2 profiles, family rules, special-series behaviour,
    decision trace and tests.
-   Supplier permission and rate-limit cautions.

### Proposed engineering decisions

-   React/TypeScript frontend.
-   Node/TypeScript WooCommerce backend.
-   Electron Windows packaging.
-   SQLite local persistence initially.
-   Versioned internal API between Node and Python.
-   Separate source, listing and WooCommerce record entities.
-   Idempotent bulk processing and explicit approval gates.

These engineering decisions are recommendations for implementation, not
claims that the software already exists.

## Appendix B --- Important operational note

This document is an implementation specification, not a completed
application. The actual current supplier source project, WooCommerce API
access and store configuration must be inspected and tested before
implementation claims can be made.
