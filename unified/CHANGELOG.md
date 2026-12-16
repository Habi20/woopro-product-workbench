# Changelog

## Desktop staging and supplier listings

- Added a one-command Desktop launcher for Windows staging on port `8448` with HTTPS readiness checks and expired-certificate renewal.
- New supplier listings populate short and meta descriptions from saved supplier data when available. Reopening an existing listing preserves saved edits.
- Backfilled blank meta descriptions on nine saved listings and blank short descriptions on 37. A database backup was taken before each update.

## Initial unified workbench

- Added a local React and Node application with SQLite job history, durable individual write steps, and a desktop entry point.
- Added WooCommerce category, brand and attribute lookup, previewed product creation and updates, staging images, manual and spreadsheet bulk entry, and exportable results.
- Added an authenticated Python adapter that reuses extraction, colour discovery, SEO and an image preset.
- Added a fresh loopback Docker staging configuration. Production writes are disabled.
