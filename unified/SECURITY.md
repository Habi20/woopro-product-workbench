# Security

The workbench and Python adapter bind to loopback. The browser uses an HttpOnly, SameSite session cookie with exact Host and Origin checks for writes. The adapter uses a server-only token. The desktop renderer runs with sandboxing, context isolation, Node integration disabled and restricted navigation.

Credentials live in a protected backend environment or a local settings file. Keep the staging and production credentials distinct. WooCommerce requests use HTTPS, reject redirects and keep credentials in request headers. Writes need an exact staging URL, a fresh read test and confirmation of a specific preview. The production domain and its www alias are always read-only in this build.

Supplier operations require configured permission and approved HTTPS domains. The adapter checks DNS address classes and supplier robots directives, rejects redirects, and applies timeouts, cooldowns and delays. Image staging validates bytes, type, pixel count and size. Spreadsheet import limits input, archive entries and expanded size. Review data rendered in the app is escaped by React.

Jobs provide an audit trail. Protect and separately back up the workspace SQLite and media files. Exclude credentials from backups and source control. Rotate via authorized WordPress settings and restart the app.
