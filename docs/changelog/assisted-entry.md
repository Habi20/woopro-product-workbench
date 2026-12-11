# Assisted draft entry work log

- Added an opt-in Electron workflow with preview, manual sign-in, isolated destination profiles, editor inspection, guarded field fill and a manual Save draft handoff.
- Editors and their field selectors must be verified for each destination. Images and unavailable HTML fields are handled manually.
- Added local fixture checks for forbidden actions and unit checks for setup, field mapping and profile isolation.
- The project has no `AGENTS.md`. Suggested contents for later approval: keep secrets local, require approval before commit, push or deploy, and forbid live-store writes.
- Menswear Warehouse inspection and the single throwaway draft trial await separate approval.
- Added a read-only **Test signed-in connection** check. It uses the isolated Electron WordPress session to fetch a REST nonce and run one `GET wc/v3/products?per_page=1`. It reports only ok or a redacted step and error code. Draft-writing waits until this passes on Windows staging.
- Store requests now report the route and a redacted error code. Loopback stores always connect directly, and remote stores can use `STORE_PROXY_URL`. The connection test is limited to the staging write store. The staging launcher no longer points the WordPress window at production, and `forget-assisted-session.ps1` also clears the destination lock.
