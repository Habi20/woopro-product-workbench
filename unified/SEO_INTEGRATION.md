# SEO integration

New supplier drafts call the legacy SEO route through the adapter with V2 selected. Manual regeneration can choose V1 or V2. Millis, Liberty Business and Lazio follow the existing special-series logic. The generated title and description can be edited before submission. Meta fields, traces and notes remain in the local listing until a store-specific SEO plugin mapping has been verified. The adapter leaves saved listings and supplier snapshots intact during subsequent generation.

When Workbench creates a supplier listing, it saves a short description derived from the generated introduction or saved supplier prose. If the generator leaves the meta description blank, Workbench uses a length-limited supplier sentence when available. Opening an existing listing returns its saved copy, including manual edits. **Regenerate listing copy and SEO** is a separate editing action. Review the proposed changes before clicking **Save listing**.

The Desktop build on `E:` was tested in a temporary workspace with a saved Sel Blue supplier snapshot. Both descriptions populated at creation. Saving manual changes and reopening the same supplier listing preserved the complete edited document.
