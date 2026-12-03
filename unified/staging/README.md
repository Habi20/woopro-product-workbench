# Isolated WooCommerce staging

Run `powershell -ExecutionPolicy Bypass -File .\staging\setup.ps1` from `unified` with Docker Desktop running. The database and WordPress services have no published ports. The TLS proxy exposes only `https://127.0.0.1:8443` on your machine. The generated local CA is stored in `%LOCALAPPDATA%\WoproStaging\staging-ca.crt`. For Node, set `NODE_EXTRA_CA_CERTS` to that path before launch. Use a browser profile configured to trust this staging CA for the setup process.

Finish the initial WordPress install with an account unique to staging. Install and activate WooCommerce, choose a non-Plain permalink structure, and create synthetic categories, a global Size attribute and size terms. Generate a dedicated staging WooCommerce REST read/write key and a WordPress application password for a user with media upload rights. Use synthetic products and images for tests. Test with no payment, email, fulfillment, or third-party integration connected.

Point both `WOPRO_STORE_URL` and `WOPRO_WRITE_URL` at the staging URL in the protected Workbench config. Keep the production store out of this setup.

The Windows smoke test also used a separate WordPress/PHP and MariaDB instance at `https://127.0.0.1:8448`. If that instance is running, these commands launch the Workbench against it from the `unified` folder.

```powershell
$env:WOPRO_DATA_DIR = Join-Path $env:LOCALAPPDATA 'WoproStaging'
$env:NODE_EXTRA_CA_CERTS = Join-Path $env:TEMP 'wopro-wp-local/local-ca.pem'
.\start-local.ps1
```

Open `http://127.0.0.1:4173` and select **Test store connection**. This disposable install uses synthetic catalog data.

A fresh private cPanel WordPress install is suitable if your hosting plan meets the [WooCommerce server requirements](https://woocommerce.com/document/server-requirements/) and you use a distinct database, HTTPS, synthetic data and restricted access. The local staging stack avoids relying on shared-host features.
