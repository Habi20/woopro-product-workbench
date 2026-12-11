# Run Product Workbench on Windows

## Choose the WordPress staging port

| Port | WordPress | Workbench data |
| --- | --- | --- |
| **8448** (default) | Existing Windows PHP and MariaDB install | `%LOCALAPPDATA%\WoproStaging` |
| **8443** | Docker staging install | `%LOCALAPPDATA%\WoproStagingDocker` |

Workbench itself opens at [127.0.0.1:4173](http://127.0.0.1:4173) in either mode. Port `2081` is the optional supplier proxy. It is separate from WordPress.

## 1. Start the WordPress stack

For **8448**, run this from the project root after a Windows restart, when the staging services are stopped. These paths use the existing local installation.

```powershell
$stage = Join-Path $env:TEMP 'wopro-wp-local'
$db = 'C:\wamp64\bin\mariadb\mariadb11.5.2\bin\mariadbd.exe'
$ini = Join-Path $stage 'database\my.ini'
$wp = Join-Path $stage 'wordpress'
$proxyScript = (Resolve-Path .\unified\staging\tls-proxy.mjs).Path
$key = Join-Path $stage 'local-key.pem'
$cert = Join-Path $stage 'local-ca.pem'

Start-Process $db -ArgumentList ('--defaults-file="{0}" --bind-address=127.0.0.1' -f $ini) -WindowStyle Hidden
Start-Process (Get-Command php).Source -ArgumentList ('-S 127.0.0.1:8480 -t "{0}"' -f $wp) -WindowStyle Hidden
Start-Process (Get-Command node).Source -ArgumentList ('"{0}" "{1}" "{2}"' -f $proxyScript,$key,$cert) -WindowStyle Hidden
```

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

Run one command from `unified` after selecting the supplier connection mode above:

```powershell
.\start-staging.ps1 -Port 8448          # Browser, existing Windows staging
.\start-staging.ps1 -Port 8448 -Desktop # Desktop, existing Windows staging
.\start-staging.ps1 -Port 8443          # Browser, Docker staging
.\start-staging.ps1 -Port 8443 -Desktop # Desktop, Docker staging
```

Click **Test store connection** once Workbench opens. If it reports an HTTPS or connectivity failure, check the selected WordPress port with `Test-NetConnection 127.0.0.1 -Port 8448` or the same command with `8443`.

Close Desktop Workbench or press **Ctrl+C** in the browser-mode server terminal before switching ports or proxy settings. Save open listing edits and any WordPress draft you want to keep before shutting down Windows.
