# Run Product Workbench on Windows

## Choose the WordPress staging port

| Port | WordPress | Workbench data |
| --- | --- | --- |
| **8448** (default) | Existing Windows PHP and MariaDB install | `%LOCALAPPDATA%\WoproStaging` |
| **8443** | Docker staging install | `%LOCALAPPDATA%\WoproStagingDocker` |

Workbench itself opens at [127.0.0.1:4173](http://127.0.0.1:4173) in either mode. Port `2081` is the optional supplier proxy. It is separate from WordPress.

## 1. Start the WordPress stack

For **8448 Desktop**, choose the supplier connection mode below if needed, then run this from the project root:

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

For **8448 Desktop**, use the project-root launcher in step 1 after setting any supplier proxy options in the same terminal. The commands below start Workbench from `unified` when the selected WordPress stack is already running:

```powershell
.\start-staging.ps1 -Port 8448          # Browser, existing Windows staging
.\start-staging.ps1 -Port 8448 -Desktop # Desktop, existing Windows staging
.\start-staging.ps1 -Port 8443          # Browser, Docker staging
.\start-staging.ps1 -Port 8443 -Desktop # Desktop, Docker staging
```

Click **Test store connection** once Workbench opens. If it reports an HTTPS or connectivity failure, check the selected WordPress port with `Test-NetConnection 127.0.0.1 -Port 8448` or the same command with `8443`.

Close Desktop Workbench or press **Ctrl+C** in the browser-mode server terminal before switching ports or proxy settings. Save open listing edits and any WordPress draft you want to keep before shutting down Windows.

## Review supplier listings

In **Supplier import**, open a collection result or select a saved listing. New listings start with a short description and SEO meta description when the saved supplier data supports them. Reopening an existing listing keeps its saved values. Use **Copy for WordPress** to copy the short description, meta description or focus keyphrase after review.

If a listing was already open during the description backfill, reopen it before editing or saving so the editor loads the saved values. [SEO integration](unified/SEO_INTEGRATION.md)
