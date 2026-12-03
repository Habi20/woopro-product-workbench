# API contracts

The API base is `/api/v1`. Load the application root to obtain the local session cookie. State-changing browser requests require the local Origin and `X-Wopro-Request: 1`. Errors provide `error` and, when available, a structured `code`.

| Method and path | Contract |
| --- | --- |
| GET /health | Local health, configured store and staging write flag |
| POST /woocommerce/test-connection | Read test and check timestamp |
| GET /woocommerce/categories, /woocommerce/attributes, /woocommerce/brands | Store IDs and names |
| GET /woocommerce/attributes/:id/terms | Existing global attribute terms |
| GET /products and /products/:id | Search by name or SKU, filter, or retrieve a product |
| POST /products/validate | Validate a product and create a preview |
| POST /products/bulk/preview | Validate an array and return valid and rejected rows |
| POST /products/:id/preview | Preview a patch and return its before/after diff |
| GET /imports/template/:format | CSV or XLSX template |
| POST /imports/preview | Raw CSV or XLSX body, `format` and optional JSON `mapping` query |
| POST /jobs | Confirm a preview with `{"previewId":"…","publish":false}` |
| GET /jobs, /jobs/:id, /jobs/:id/report.csv | Job summary, row details and export |
| POST /jobs/:id/retry | Retry eligible rows |
| POST /media | Raw image body with `filename` and optional `preset=ecommerce` |
| GET /media/:id | Validated local image |
| GET /suppliers | Connector capabilities and enabled permissions |
| POST /suppliers/:id/scrape or /search | Use `{"url":"…"}` or `{"query":"…","type":"name"}` |
| POST /supplier-products/:id/variants/discover or /listing-drafts | Discover colour suggestions or generate a listing draft |
| GET /listings and /listings/:id | Saved supplier listings |
| PATCH /listings/:id | Save `product`, `seo` and `internalNotes` |
| POST /listings/:id/generate-seo or /preview | Apply the requested profile or preview the saved listing |
| POST /backup | Download a consistent SQLite snapshot |

Create inputs use `name`, `sku`, `type`, `status`, decimal-string prices, optional descriptions and stock, existing category and brand ID arrays, and ordered staged media IDs. Variation objects have `terms` mapping global attribute IDs to term IDs. Omitted variation prices inherit product prices.

The Python adapter exposes protected `/internal/v1/health`, `/capabilities`, `/scrape/url`, `/search`, `/variants/discover`, `/seo/generate`, and `/images/process`. Service requests use a bearer token. The image route accepts a multipart `image` and returns encoded JPEG data.
