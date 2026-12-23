# Run Product Workbench on Windows

## Choose the WordPress staging port

| Port | WordPress | Workbench data |
| --- | --- | --- |
| **8448** (default) | Existing Windows PHP and MariaDB install | `%LOCALAPPDATA%\WoproStaging` |
| **8443** | Docker staging install | `%LOCALAPPDATA%\WoproStagingDocker` |

Workbench itself opens at [127.0.0.1:4173](http://127.0.0.1:4173) in either mode. Port `2081` is the optional supplier proxy. It is separate from WordPress.

## 1. Start the WordPress stack

To start the Windows WordPress services and launch **8448 Desktop** in one step, choose the supplier connection mode below if needed, then run this from the project root in PowerShell:

```powershell
.\start-workbench-8448.ps1
```

The launcher starts the existing MariaDB, PHP and HTTPS proxy services as needed, renews an expired local certificate, verifies WooCommerce over HTTPS, and opens Desktop Workbench. Use the same command from either checkout. It uses the restored database when its configuration is present. Certificate renewal uses OpenSSL from PATH or Git for Windows. If Workbench is already running when the certificate is renewed, close and reopen Workbench to load the renewed certificate.

For **8443**, open Docker Desktop and run `.\unified\staging\setup.ps1` from the project root. On first setup, create the Docker store’s own WooCommerce credentials and put its configuration in `WoproStagingDocker\settings.env`. [Staging setup](unified/staging/README.md)

## 2. Choose supplier connection mode

**With the proxy:** Start your proxy app and verify it is listening.

```powershell
Test-NetConnection 127.0.0.1 -Port 2081 -InformationLevel Quiet
$env:SUPPLIER_PROXY_URL = 'http://127.0.0.1:2081'
```

**Without the proxy:** Set `SUPPLIER_PROXY_URL=` in both `unified\.env` and the selected workspace’s `settings.env` if those files define it. Check those files for `HTTPS_PROXY` and `HTTP_PROXY` as well and clear any values set there. In the PowerShell terminal you will launch from, run:

```powershell
Remove-Item Env:SUPPLIER_PROXY_URL, Env:HTTPS_PROXY, Env:HTTP_PROXY -ErrorAction SilentlyContinue
```

Direct mode depends on your network reaching the supplier and Shopify image CDN. The saved collection JSON import works offline in either mode.

## 3. Launch Workbench

To open **8448 Desktop** directly, run the following from the project root in PowerShell. This starts Electron and the Workbench server. WordPress must be running separately for store features.

```powershell
Set-Location .\unified
.\start-staging.ps1 -Port 8448 -Desktop
```

The remaining commands also run from `unified` when the selected WordPress stack is already running:

```powershell
.\start-staging.ps1 -Port 8448          # Browser, existing Windows staging
.\start-staging.ps1 -Port 8443          # Browser, Docker staging
.\start-staging.ps1 -Port 8443 -Desktop # Desktop, Docker staging
```

The startup message for port `4173` confirms that the Workbench server is listening. Click **Test store connection** to verify WordPress separately. Before using **Inspect WordPress editor** for staging, check that the checkout's `unified\start-staging.ps1` points `DESTINATION_ADMIN_URL` at the selected local staging port.

If Desktop opens but reports **Store request failed**, check the WordPress REST index at `https://127.0.0.1:8448/wp-json/` for the Windows stack or `https://127.0.0.1:8443/wp-json/` for the Docker stack. A listening HTTPS port alone only confirms that the proxy is running. If the REST index times out on `8448`, check whether the staging MariaDB process is listening on port `33471` and review the MariaDB error log in the configured staging database directory.

Close Desktop Workbench or press **Ctrl+C** in the browser-mode server terminal before switching ports or proxy settings. Save open listing edits and any WordPress draft you want to keep before shutting down Windows.

## Review supplier listings

Supplier import has four panels: Find product, Collection checklist, Saved listings and Destination listing. Use the supplier buttons to switch between Hechter and Boston. Paste a single product URL into Find product. Collection checklist uses a collection URL or an offline collection import. A pasted product URL in the collection field offers a shortcut back to Find product.

Use these shortcuts in Supplier import when focus is outside an input or text editor:

- Shift+F saves the current local listing.
- Shift+H opens the Hechter collection panel.
- Shift+B opens the Boston collection panel.
- Shift+E expands or collapses the current collection or listing sections.

In **Supplier import**, open a collection result or select a saved listing. New listings start with a short description and SEO meta description when the saved supplier data supports them. Reopening an existing listing keeps its saved values. Use **Copy for WordPress** to copy the short description, meta description or focus keyphrase after review.

If a listing was already open during the description backfill, reopen it before editing or saving so the editor loads the saved values. [SEO integration](unified/SEO_INTEGRATION.md)
