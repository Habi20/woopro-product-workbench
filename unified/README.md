# Product Workbench

The Workbench integrates WooCommerce product management with the existing Hechter and Boston supplier engine. Start with the isolated store in [staging](staging/README.md). The production store is read-only in this build. Use store-issued API credentials. A WordPress staff login is separate from a WooCommerce API key.

## Windows setup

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

Set `SUPPLIER_PROXY_URL` in `unified/.env` or your Workbench settings file when supplier traffic needs a proxy. The default is empty. Supplier requests fall back to `HTTPS_PROXY`, then `HTTP_PROXY`, then a direct connection. WordPress and loopback requests use their existing connections. Restart the Workbench after editing the proxy setting.

The Workbench loads product tags, category hierarchy, global attributes and terms from the configured WooCommerce store. Use a separate `WOPRO_DATA_DIR` per destination because taxonomy IDs are store-specific. Under **Variations**, search terms and tick matches, or use **Load supplier sizes** after selecting the destination size attribute. **Save listing** keeps those choices for later.

### Separate destination settings

Keep a separate directory under `%LOCALAPPDATA%` for each destination and put a copy of `.env.example` named `settings.env` there. From the `unified` folder, select the directory before starting the app:

```powershell
$env:WOPRO_DATA_DIR = Join-Path $env:LOCALAPPDATA 'WoproMenswearReadOnly'
.\start-local.ps1
```

For an approved read-only check, set `WOPRO_STORE_URL` to the HTTPS base URL, such as `https://menswearwarehouse.com.au`, and enter an issued WooCommerce Read key in `WOPRO_WC_KEY` and `WOPRO_WC_SECRET`. Leave `WOPRO_WRITE_URL` empty. For manual entry, prepare and copy listing fields in the Workbench, then use your normal WordPress login on the destination. Keep a separate staging settings folder for draft submission tests.

Under **Supplier import**, select Hechter or Boston and load a Featured collection URL. Search or filter the checklist, open one product, or prepare selected products and open bulk review. The supplier feed supplies the order. Progress is saved in the browser per collection and destination, and **Done** is marked manually after checking WordPress. Other WooCommerce stores can use the same workflow. Additional Shopify suppliers require a configured connector and host.

Leave `WOPRO_WRITE_URL` empty for read-only mode. Set it to the exact HTTPS staging URL to enable staging writes. Select **Test store connection** to load categories and terms. Use the staging WordPress media account and its application password for uploads. Remove the relevant entries from the settings file and restart to disconnect. Revoke keys and application passwords in WordPress to rotate them.

Set `WOPRO_APPROVED_SUPPLIERS` to the comma-separated IDs of approved suppliers, using `hechter` and/or `boston`. The app creates an internal adapter token at launch when no token is configured. The legacy supplier UI still starts independently with `python run_web.py`.

## Import and recovery

Download a template from **Bulk import**. Lists of existing category IDs, brand IDs and staged image IDs use `|`. In a variable group, place the parent first, then one `variation` row per combination with the same group. Variation terms use `attribute_id:term_id` pairs separated by `|`. Include SKUs as text if they contain leading zeros. Use the column mapping field for a JSON object such as `{"name":"Product name"}`. Fix rejected groups in the input file and preview again. Confirm publishing separately when a preview contains Publish rows.

Jobs record WooCommerce IDs, status, errors, and original product row numbers. Retry eligible failures from the job detail. An unconfirmed media upload or update may need review in the staging store before another submission. Product creation and variation steps reconcile existing records via operation markers.

Download a SQLite backup from **Overview**. To restore, exit the app, move the current workspace to a separate location, and copy the backup into an empty workspace as `workspace.sqlite`. Restore the matching `media` folder separately for staged image previews and pending jobs. Configure the store independently. A SQLite backup contains no API credentials.

## Handover

- [Implementation specification](../docs/Mens_Wearhouse_Unified_Product_Management_Implementation_Spec.md)
- [Architecture](ARCHITECTURE.md) · [API contracts](API_CONTRACTS.md) · [Data model](DATA_MODEL.md)
- [Security](SECURITY.md) · [Supplier connectors](SUPPLIER_CONNECTORS.md) · [SEO](SEO_INTEGRATION.md)
- [Test plan](TEST_PLAN.md) · [Changelog](CHANGELOG.md)
