# Product Workbench input, process and output

Updated 3 December 2026. Covers the Windows Workbench and its staging, supplier and WordPress handoff workflows.

## System boundary

The React interface opens in a browser or Electron. The local Node/Express server validates entries, owns WooCommerce calls, and schedules and records jobs. A local Python adapter handles supplier extraction and SEO generation. SQLite holds the workspace and job history. Media and checklist progress also have files in the destination data directory. Use a separate directory for each store.

The Workbench typically listens on `http://127.0.0.1:4173`. The existing local WordPress staging instance uses `https://127.0.0.1:8448`. The alternate Docker staging setup uses port `8443`.

## Workflow map

| Workflow | Input | Process | Output |
| --- | --- | --- | --- |
| Start the Workbench | Windows PowerShell, Node/Python, built app, destination folder, optional local CA certificate | Set `WOPRO_DATA_DIR` and, for local staging HTTPS, `NODE_EXTRA_CA_CERTS`. Run `.\start-local.ps1` from `unified`, or use `npm run desktop` for Electron. | Local URL and destination indicator. Check the selected workspace if credentials are reported missing. |
| Connect to WooCommerce | HTTPS store URL and store-issued key and secret in local `settings.env` | Click **Test store connection**. The backend verifies the connection and makes destination catalogue and taxonomy lookups available. Staging writes require the matching write URL and credentials. | Connection result, existing products, and available categories, tags, brands and attribute terms. |
| Find a supplier product | Hechter or Boston, product URL, name or SKU | Extract a URL or search the supplier. Name searches can group colour variants by product family. When a saved result is used, the UI labels it. | Supplier product data, images, prices and available sizes when provided. A higher compare-at price is shown as regular price and the lower price as sale price. |
| Load a collection | Featured collection URL, pasted or uploaded Shopify JSON, or pasted handles/product links | Load paginated results in feed order or parse the offline input. Reuse the saved collection, show any partial results or duplicate warnings, and honour supplier cooldowns. A retry is manual. | Filterable checklist with product and stock information where supplied, source, request count and progress totals. Offline imports make zero supplier requests. |
| Track checklist progress | Destination, supplier, collection, product handle and selected status | Save product-level Pending, Prepared or Done changes with timestamps. Reject stale changes to the same product. Sync on focus and about every 15 seconds while visible. | Shared counts, saved or retry state, and a rolling backup of the previous progress version. Mark Done after checking WordPress. |
| Merge earlier browser marks | Old marks in the original browser profile and collection | Select **Merge saved checkmarks from this browser**, review the preview, then confirm. Repeat for each old profile and collection. | Done is preserved from either side. Prepared is imported where the server has no mark. |
| Prepare or review a listing | Supplier snapshot or manually entered fields, destination taxonomy, price and variation selections | Review the title, SKU, descriptions, prices and images. Map available supplier sizes to existing terms. Save locally and reopen, or archive an unwanted saved listing. | Editable saved listing ready for preview or manual handoff. |
| Prepare copy and images | Supplier description and features, image URLs or local JPEG/PNG/WebP files, image settings | Generate and edit SEO copy. Stage images in the selected preset and format, and check their ordering. | Copyable listing and SEO fields, downloadable staged images, and staging media references. For a new product the first image is featured and the rest form its gallery. Linked draft image updates preserve the existing gallery. |
| Preview a single product or edit | New product fields or selected changes to an existing staging product | Check SKU, price, taxonomy and variations, and show the intended submission. For edits, check whether the target changed since preview. | Reviewable rows and validation errors. Correct any flagged values before submitting. |
| Preview a batch | CSV or XLSX file, optional column mapping, parent rows and variation rows grouped together | Parse and validate each group using destination IDs. Show row-level errors and require separate confirmation for any Publish rows. | Preview with source row numbers and valid or blocked rows. |
| Submit and review staging jobs | Confirmed preview and authorized staging connection | Run the requested WooCommerce steps, verify results, and reconcile known steps after interruption or ambiguous responses. Retry eligible failures from the job detail. | Product IDs, links, status and errors per row, plus downloadable CSV results. |
| Enter a WordPress draft manually | Reviewed listing, copied fields, downloaded images, operator's normal WordPress session | Paste fields and assign taxonomy in the WordPress editor. Upload images, review and click **Save draft**. | A WordPress draft saved by the operator. |
| Use Assisted Draft Entry | Electron, enabled destination settings, verified editor field map, reviewed listing | Preview values, sign in manually in the destination window and confirm field fill. Upload images manually and paste the description when the mapped HTML field is unavailable. | Filled form for operator review and manual **Save draft**. The Menswear Warehouse inspection and trial remain pending. |
| Back up and restore | Workspace database backup, media files and checklist progress files | Download the SQLite backup from Overview. Preserve the matching media and progress folders separately. Exit Workbench before restoring to an empty destination workspace and configure the destination independently. | Restored local workspace, with media and checklist marks when their separate files are included. |

## Developer checks

- A destination banner shows which configuration loaded. Use **Test store connection** to check whether WooCommerce accepts it.
- For missing credentials, check the selected `settings.env`. For an HTTPS error, check the staging CA file and certificate. For a port conflict, identify the process running Workbench before stopping it.
- Use the staging workspace and synthetic products for write tests. Keep credentials, signing keys and browser profiles local. Node's extra CA setting extends certificate trust for processes launched from that terminal.
- Review the intended destination and draft status before submitting. Check the resulting product in WordPress and then mark it Done.

[Windows run guide](README-2026-12-03.md) · [User stories](workbench-user-stories.md) · [Architecture](../../unified/ARCHITECTURE.md)
