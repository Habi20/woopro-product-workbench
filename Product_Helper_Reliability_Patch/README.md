# Product Helper: targeted reliability patch

## Scope and status
Prepared from the seven uploaded files, NOT from a running copy of your project.
Uses the existing Flask + requests + supplier Shopify JSON methods.
This is a patch bundle for an existing project, not a standalone complete app.
12 offline tests passed before final packaging; final Python syntax rechecked.
Live supplier traffic, real browser behaviour, full Flask integration, image processing,
SEO output and sync integration have NOT been tested in this environment.
No guarantee of instant responses or perfect output is possible.

## IMPORTANT: version mismatch
The supplied app.py still fetches a product twice. Neither supplied scraper returns
variants from scrape_single_product. That differs from Windsurf's claimed latest fix.
Compare/merge against the current working tree; DO NOT blindly overwrite newer files.

## Install safely
1. Stop run_web.py. Back up or commit the ENTIRE existing project and database.
2. Ask Windsurf to diff this bundle against your current working tree.
3. Add scraper/supplier_http.py.
4. Merge the replacements at their matching paths:
   scraper/hechter_json.py
   scraper/boston_json.py
   web/app.py
   web/static/js/app.js
5. web/templates/index.html is an unchanged reference copy; no replacement is necessary.
6. reference_unchanged contains the old HTML scrapers unchanged, for comparison only.
   Do NOT move these into use or change imports to activate them.
7. Run: python -m unittest discover -s tests -v
8. Start the existing launcher: python run_web.py
9. Hard refresh the browser with Ctrl+F5.
10. Run the manual acceptance checks below before using real listing data.

## Changes
- Shared per-supplier JSON client, request spacing, reused connection pool.
- Per-process bounded response cache: product JSON 5 minutes; other JSON 30 seconds.
- Concurrent identical requests are serialized and reuse the cached successful response.
- 429 starts a shared supplier cooldown instead of repeatedly sleeping inside the request.
- Retry-After seconds and HTTP-date supported; long supplier waits are NOT shortened.
- No automatic immediate retries of timeouts or other upstream failures.
- Exact supplier hostname checking; canonical product paths; no external redirects followed.
- Product JSON is fetched once; variants reused for sizes; selected variant query retained.
- Unknown inventory remains unknown instead of being rendered as zero stock.
- Explicit variant available flag takes precedence over inventory heuristics.
- Get Sizes reuses loaded data; no further supplier request for an already loaded product.
- Search result buttons no longer rely on the browser's implicit global event variable.
- One-word name searches no longer require two matching words.
- Larger clothing sizes including 10XL recognized by the conservative fallback parser.
- JSON pagination in scraper helper methods uses the common client where patched.
- Supplier timing/cache source logged via Python logging; configure INFO logging to see it.

## Limitations and tradeoffs
- Only one Python process is supported for shared throttling/cache; multiple processes
  need coordinated persistent scheduling. Cache and cooldown reset on restart.
- Bulk scans and interactive requests share the supplier lock. Large background scans
  can still delay interactive work. Do not run full sync while reviewing products.
- Existing sync.py was not supplied and has NOT been audited. Verify it uses the same
  client and does not bypass pacing before enabling combined/background operations.
- SKU search still scans catalogue pages (now briefly cached); persistent indexed SKU
  search should be integrated into the existing database, whose code was not supplied.
- Cache can serve supplier details up to five minutes old. This is not live stock.
- Cached results do not currently display an as-of timestamp in the UI.
- Existing colour-swatch HTML code is retained for compatibility, not redesigned; it can
  make extra requests and is not covered by the JSON-only guarantee. Do not use Find
  Variants during diagnosis. If strict JSON-only scope is required, disable that route
  until local-catalogue colour matching is implemented and tested.
- Legacy HTML fallback for scrape_product_from_url is disabled; there is no retry via
  another endpoint when a product JSON request fails.
- Conservative size inference can omit unusual sizes; explicit product option-name
  mapping is a future improvement. Full variant records remain in the response.
- This patch does not add image encoding parallelism or change image/SEO presets.
  Image downloads/resizing are separate operations and can still take time.
- Existing app.py imports db.py, sync.py, SEO modules, image_processor.py and base.py;
  those project dependencies were not uploaded and are deliberately not replaced.
- Existing frontend HTML interpolation/security is not comprehensively audited.

## Manual acceptance checks
1. Bare and HTTPS product URLs both work. Unsupported hosts fail locally.
2. First product open makes ONE JSON request, not two.
3. Open the same product again within five minutes: no new supplier JSON request.
4. Get Sizes after loading product: no supplier request.
5. 429: UI displays cooldown; repeated clicks do not send another supplier JSON request
   during the cooldown. Do not restart to defeat supplier waits.
6. Confirm selected variant SKU/price match ?variant= when supplied.
7. Check a known sold-out product and a product without quantity fields.
8. Check 46, 50, 3XL and 10XL, as applicable to real products.
9. Verify SEO output, all image presets/downloads, CSV export and dashboard unchanged.
10. Verify full sync on a separate test run, then inspect request count and delays.

## Windsurf handoff
Review and merge this patch, do not overwrite newer fixes. Run its tests, then add
full Flask integration/browser tests using the real db/sync/SEO/image modules.
Measure cold/warm product load and count upstream requests. Verify all outbound
supplier requests use the shared client. Implement indexed local SKU search using
the current database schema, rather than inventing a second catalogue database.
Report actual measurements and failures; do not promise a fixed supplier response time.
