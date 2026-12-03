# Architecture

React renders manual product, bulk, supplier, existing-product and job workspaces. Express serves the bundled UI and versioned API from the same loopback origin. Node owns WooCommerce calls, input validation, scheduling, confirmation, and state. SQLite stores operations locally. Electron starts the same Express service and loads the same UI in a sandboxed renderer. Python runs the existing supplier, SEO and image code through a separate loopback adapter.

The current topology targets one Windows user. A hosted deployment needs an authenticated web entry point, tenant and role-aware authorization, secret management, shared durable job coordination, private Python networking, persistent media, database backups and monitoring. Reuse the WooCommerce client and product workflow behind the hosted API. Keep the current loopback session handler for local mode only.
