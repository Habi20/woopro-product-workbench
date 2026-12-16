# Product Workbench

The Workbench integrates WooCommerce product management with the existing Hechter and Boston supplier engine. Start with the isolated store in [staging](staging/README.md). The production store is read-only in this build. Use store-issued API credentials. A WordPress staff login is separate from a WooCommerce API key.

## Windows setup

For an existing Windows staging install on port `8448`, run `.\start-workbench-8448.ps1` from the project root. It starts the staging services as needed, renews an expired local certificate, checks HTTPS readiness, and opens Desktop Workbench. See the [run guide](../Run.md) for first-time setup and Docker staging.

Install Node.js 22 or later and Python 3.12. From the project root, install Python dependencies into the existing virtual environment:

```powershell
.\venv\Scripts\python.exe -m pip install -r requirements.txt
cd unified
npm ci
npm run check
npm test
npm run build
.\start-local.ps1
```

Open http://127.0.0.1:4173. The same frontend and services run in Electron with `npm run desktop`. Build the unsigned Windows installer with `npm run package`. The installer needs a local Python runtime with the dependencies in `resources/supplier/requirements.txt`. Set `WOPRO_PYTHON` to that runtime if Python is unavailable on PATH. Close the browser-mode backend before launching desktop mode.

## Store configuration

Create `settings.env` inside `%LOCALAPPDATA%\WoproUnified` for browser mode. Desktop mode also looks in that directory by default. Copy the variable names from [.env.example](.env.example) and fill in the HTTPS store URL and WooCommerce consumer key/secret. Restart after changes. Restrict the settings file to your Windows user account. Set `WOPRO_DATA_DIR` before launch to use a different folder, such as a staging-only workspace.

Set `SUPPLIER_PROXY_URL` in `unified/.env` or your Workbench settings file when supplier traffic needs a proxy. The default is empty. Supplier requests fall back to `HTTPS_PROXY`, then `HTTP_PROXY`, then a direct connection. WordPress requests to a loopback store such as `https://127.0.0.1:8448` always connect directly, even when a proxy is set. A remote store uses `STORE_PROXY_URL` when set, otherwise a direct connection. A failed store request shows the route and a short error code, such as `(direct, ECONNREFUSED)`. Restart the Workbench after editing the proxy setting.

The Workbench loads product tags, category hierarchy, global attributes and terms from the configured WooCommerce store. Use a separate `WOPRO_DATA_DIR` per destination because taxonomy IDs are store-specific. Under **Variations**, search terms and tick matches, or use **Load supplier sizes** after selecting the destination size attribute. **Save listing** keeps those choices for later.

### Separate destination settings

Keep a separate directory under `%LOCALAPPDATA%` for each destination and put a copy of `.env.example` named `settings.env` there. From the `unified` folder, select the directory before starting the app:

```powershell
$env:WOPRO_DATA_DIR = Join-Path $env:LOCALAPPDATA 'WoproMenswearReadOnly'
.\start-local.ps1
```

For an approved read-only check, set `WOPRO_STORE_URL` to the HTTPS base URL, such as `https://menswearwarehouse.com.au`, and enter an issued WooCommerce Read key in `WOPRO_WC_KEY` and `WOPRO_WC_SECRET`. Leave `WOPRO_WRITE_URL` empty. For manual entry, prepare and copy listing fields in the Workbench, then use your normal WordPress login on the destination. Keep a separate staging settings folder for draft submission tests.

Under **Supplier import**, select Hechter or Boston and load a Featured collection URL. Search or filter the checklist, open one product, or prepare selected products and open bulk review. Mark **Done** after checking WordPress. The Workbench saves progress in the destination’s local data folder. Chrome, the in-app browser and Electron show the same marks when they use the same Workbench server and destination. When Electron hosts the server, open that same local URL in the other browsers.

Older versions saved marks in each browser separately, which caused different counts. Keep the old browser windows open, especially private windows. After updating the Workbench, reload each window at its original local address, open the collection and choose **Merge saved checkmarks from this browser**. Review the counts and confirm once per browser profile and collection. The merge keeps any Done mark and brings in Prepared marks where the server has no mark yet. Finish merging from your old windows before correcting any marks. Edits sync on focus and about every 15 seconds while the window is visible.

If the supplier asks the Workbench to wait, the checklist shows a countdown. Try the supplier again manually when the controls become available.

Leave `WOPRO_WRITE_URL` empty for read-only mode. Set it to the exact HTTPS staging URL to enable staging writes. Select **Test store connection** to load categories and terms. Use the staging WordPress media account and its application password for uploads. Remove the relevant entries from the settings file and restart to disconnect. Revoke keys and application passwords in WordPress to rotate them.

Set `WOPRO_APPROVED_SUPPLIERS` to the comma-separated IDs of approved suppliers, using `hechter` and/or `boston`. The app creates an internal adapter token at launch when no token is configured. The legacy supplier UI still starts independently with `python run_web.py`.

## Assisted WordPress draft entry

1. Set `WOPRO_DATA_DIR` to your destination folder, then run `npm run desktop` from `unified`. The destination’s own `settings.env` needs `ASSISTED_ENTRY_ENABLED=true` and `DESTINATION_ADMIN_URL` set to the HTTPS new-product page. Assisted entry starts disabled.
2. On the first approved setup, open a prepared listing and choose **Inspect WordPress editor**. In the separate WordPress window, sign in yourself and complete any verification. The inspection reports only the editor type and selectors. Close that window when the report appears.
3. Have the person setting up the tool add the verified field map and restart. Open your listing and choose **Preview values to fill**. Review the values and confirm. If sign-in appears again, complete it in the WordPress window.
4. Check the filled product. Upload images by hand using the paths in the preview, or download the staged images from the Workbench gallery for their usual filenames. Paste any manual description. **Review and click Save draft yourself.**

If the description box looks different, tell the person running the tool, and don't worry about it.

Keep one data directory and settings file per destination. The Electron profile stores the site session inside `assisted-browser-profile` in that directory. To forget it, close all Workbench desktop windows, set `WOPRO_DATA_DIR` to the destination directory, and run `./forget-assisted-session.ps1` from `unified`. The next session starts signed out.

The field map is a one-line JSON value under `ASSISTED_ENTRY_FIELD_MAP`. It uses the keys `editor` (classic, gutenberg, or wpbakery), `marker`, `saveDraft`, `fields` (title, sku, price, shortDescription, optional descriptionHtml), and optional `categories` and `attributes`. Category keys use Workbench category IDs. Attribute keys use `attributeId:termId`. Each mapped entry has a destination `name` and the unique checkbox `selector`. Optional `manualButtons` lists verified non-submit buttons needed for manual editing. For WPBakery, configure an HTML textarea only if it is already editable in the current mode. Visible controls vary by store. The preset fixture selectors are examples for tests.

## Import and recovery

Download a template from **Bulk import**. Lists of existing category IDs, brand IDs and staged image IDs use `|`. In a variable group, place the parent first, then one `variation` row per combination with the same group. Variation terms use `attribute_id:term_id` pairs separated by `|`. Include SKUs as text if they contain leading zeros. Use the column mapping field for a JSON object such as `{"name":"Product name"}`. Fix rejected groups in the input file and preview again. Confirm publishing separately when a preview contains Publish rows.

Jobs record WooCommerce IDs, status, errors, and original product row numbers. Retry eligible failures from the job detail. An unconfirmed media upload or update may need review in the staging store before another submission. Product creation and variation steps reconcile existing records via operation markers.

Download a SQLite backup from **Overview**. To restore, exit the app, move the current workspace to a separate location, and copy the backup into an empty workspace as `workspace.sqlite`. Restore the matching `media` folder separately for staged image previews and pending jobs. Configure the store independently. A SQLite backup contains no API credentials.

## Handover

- [Implementation specification](../docs/Mens_Wearhouse_Unified_Product_Management_Implementation_Spec.md)
- [Architecture](ARCHITECTURE.md) · [API contracts](API_CONTRACTS.md) · [Data model](DATA_MODEL.md)
- [Security](SECURITY.md) · [Supplier connectors](SUPPLIER_CONNECTORS.md) · [SEO](SEO_INTEGRATION.md)
- [Test plan](TEST_PLAN.md) · [Changelog](CHANGELOG.md)
- [Assisted entry work log](../docs/changelog/assisted-entry.md) · [CEO brief](../docs/CEO_Brief.md)
