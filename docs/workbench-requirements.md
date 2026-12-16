# Product Workbench requirements and user stories

Baseline dated 11 December 2026. Scope is the Windows Workbench in browser and Electron modes, the supplier adapter, local WooCommerce staging, and the assisted handoff to the live Menswear Warehouse editor. Acceptance criteria describe expected behaviour. Live field and size selection have been observed separately. The full combined workflow is not recorded as a completed end-to-end acceptance test.

## Functional requirements

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| FR-01 | Start and connect to a selected staging store | The operator can start browser or Desktop mode for Windows staging on 8448 or Docker staging on 8443. The interface identifies its store and reports the result of the WooCommerce connection check. Each staging installation uses its own workspace settings and certificate. |
| FR-02 | Discover supplier products | The operator can find approved Hechter and Boston products by URL, name or SKU and review related colours when available. The result shows source information, available sizes, images and pricing where supplied. Cached results are identified. |
| FR-03 | Review supplier collections | The operator can load an online collection or import saved Shopify JSON or product links offline. Results can be searched, filtered and collapsed. Partial results remain usable during a supplier cooldown. |
| FR-04 | Track collection progress | The operator can mark products Pending, Prepared or Done individually or through a selection. Windows in the same workspace share progress. The operator can preview and explicitly merge legacy browser marks without clearing Done marks. |
| FR-05 | Prepare and manage listings | The operator can create or reopen a local listing, edit product details and pricing, save changes, and archive or restore the listing. Supplier compare-at pricing is distinguishable from the current price. An archived listing must be restored before previewing. |
| FR-06 | Assign taxonomy and variations | The operator can select existing destination categories, tags, brands and attribute terms where available. Workbench can match available supplier sizes against the selected staging attribute, report missing terms and build variation rows from valid selections. |
| FR-07 | Generate and review listing copy | New supplier listings populate short and meta descriptions when supported by saved supplier data. Reopening a saved listing preserves operator edits. The operator can review, edit and copy descriptions and SEO metadata. Product facts and exact composition percentages require supplier evidence. |
| FR-08 | Stage and order product images | Stage images from an approved supplier URL or a local file, choose a supported preset or format, and review or download the result. The first image of a new product is featured and subsequent images form its gallery. |
| FR-09 | Preview and submit staging changes | Preview new products, existing product updates, and manual or CSV/XLSX batches. Report validation errors by row, validate grouped variations, and require explicit confirmation before submission. Publish rows require separate confirmation. Changed products require a fresh preview. |
| FR-10 | Review staging submissions | Show completed and failed rows, WooCommerce IDs and draft links where available. Export a CSV report and let the operator retry eligible failures. |
| FR-11 | Hand off a listing manually | Provide copyable listing and SEO fields and downloadable images. The operator can complete fields and media in WordPress and check the storefront before marking the collection item Done. |
| FR-12 | Fill the live new-product form | In Desktop mode, use the configured WordPress new-product URL and verified field map. The operator signs in manually, previews the proposed values, then confirms the fill. Fill available mapped fields, report what was filled, and present unavailable description HTML for manual entry. Scope the fill to the verified new-product page. |
| FR-13 | Match live Sizes and reuse the editor | After the operator loads the existing Sizes terms in WordPress, preview the exact matches and unresolved sizes. Apply the reviewed selection only when all terms match unambiguously. Keep the inspected editor open so a later basic-field fill preserves its product type and selected sizes. The operator saves attributes, generates variations, completes variation prices and SKUs, uploads media and saves the draft. |
| FR-14 | Back up and restore local work | Download the workspace database backup. Document how to preserve matching media and checklist files separately and restore into an empty workspace with its own settings. |

## Non-functional requirements

| ID | Requirement | Verification |
| --- | --- | --- |
| NFR-01 | Local service boundary | Workbench and its adapter listen on loopback. Sensitive requests require the expected local session or adapter token. Verify that foreign-origin and unauthenticated requests are rejected. |
| NFR-02 | Credential handling and HTTPS | Store API credentials in local backend settings. Keep them out of exports and version control. Keep HTTPS verification enabled and use the correct local CA for the selected staging port. Verify that an untrusted certificate fails validation. |
| NFR-03 | Production write control | Block direct WooCommerce API writes to Menswear Warehouse. Require the configured staging destination, a successful connection check and a confirmed preview for staging writes. Live Assisted Draft Entry fills fields only. Save Draft and Publish remain operator actions. |
| NFR-04 | Desktop isolation | Use a sandboxed, context-isolated editor with Node integration disabled and navigation restricted to the configured origin. Retain WordPress session data in the destination-bound local browser profile. Verify that the workbench bridge only accepts calls from its own window. |
| NFR-05 | Data isolation and concurrency | Separate workspaces by staging destination. Scope checklist marks to destination, supplier and collection. Reject a stale change to the same product while allowing independent product changes. Check that progress can be recovered from its previous snapshot. |
| NFR-06 | Failure and recovery | Report enough context to distinguish connectivity, proxy, rate limit, missing mappings and stale previews. Avoid automatic retry loops after supplier throttling. Preserve local listings, saved collection data and job results across restarts. |
| NFR-07 | Bounded processing | Apply request timeouts and file size, expanded archive and image limits. Reject oversized or invalid input and show progress or feedback for long operations. Visible checklists refresh on focus or roughly every 15 seconds without a supplier fetch. |
| NFR-08 | Usability | Name the destination, label preview and confirmation as separate actions, and show errors near the relevant controls. The operator can collapse collection results without losing their filters. |
| NFR-09 | Compatibility and maintainability | Support the documented Windows PowerShell startup commands and browser or Electron operation. Document destination configuration and editor selectors. Use local fixtures and mocks for regression checks before live verification. |

No throughput or response-time SLA has been agreed. The timing in NFR-07 describes checklist behaviour.

## User stories and acceptance criteria

| ID | User story | Acceptance criteria | Requirements |
| --- | --- | --- | --- |
| US-01 | As a developer, I want to launch the workspace for the correct store so I can verify where my data and credentials are used. | The chosen port loads the corresponding workspace and the connection test identifies the destination or explains the failure. | FR-01, NFR-01, NFR-02 |
| US-02 | As a developer, I want an isolated staging store so I can test product writes safely. | A reviewed staging submission can run with the intended configuration. Direct production API writes are blocked. | FR-01, FR-09, NFR-03 |
| US-03 | As a catalog operator, I want to find a supplier item and its colours quickly. | I can search or import by URL, review related colours, and tell when a result is cached. | FR-02 |
| US-04 | As a catalog operator, I want to see pricing and available sizes so I can prepare an accurate listing. | I can distinguish current and compare-at prices and review the sizes reported available. | FR-02, FR-05 |
| US-05 | As a catalog operator, I want to reuse existing taxonomy so listings fit our store. | I can select existing terms and see which suggested sizes have no match. | FR-06 |
| US-06 | As a catalog operator, I want to retain work in progress and remove old listings from my active view. | I can save, reopen, archive and restore a listing. | FR-05 |
| US-07 | As a catalog operator, I want relevant product copy that I can review and adapt. | I can edit and copy generated content. The Boston fallback adds supported details without inventing fabric percentages. | FR-07 |
| US-08 | As a catalog operator, I want to choose and order images before handoff. | I can stage, preview, reorder and download the image files and see which is featured. | FR-08 |
| US-09 | As a catalog operator, I want to work from a saved collection when the supplier is unavailable. | I can import JSON or links offline, search and collapse the results, and see when manual retry is available. | FR-03, NFR-06 |
| US-10 | As a catalog operator, I want shared progress across windows so I know what remains. | Status updates appear across windows in the same workspace, and a stale edit cannot silently replace a newer mark. | FR-04, NFR-05 |
| US-11 | As a returning operator, I want to review old browser marks before merging them. | I see proposed changes and conflicts before confirmation. Merging preserves existing Done marks. | FR-04 |
| US-12 | As a catalog operator, I want to preview a single item or batch before it reaches staging. | I can review row errors and required confirmations before submitting. | FR-09, NFR-03 |
| US-13 | As a catalog operator, I want clear job results so I can investigate failed submissions. | I can locate an affected row, see its result, download a report, and retry eligible rows. | FR-10, NFR-06 |
| US-14 | As a WordPress operator, I want a manual handoff so I can enter and verify every field myself. | I can copy fields and download images, then save and review the product in WordPress. | FR-11 |
| US-15 | As a WordPress operator, I want assisted fill so I can reduce retyping while controlling the draft. | I sign in, review a preview and confirm a fill in the verified editor. The result identifies filled fields and manual steps. | FR-12, NFR-03, NFR-04 |
| US-16 | As a developer, I want to back up the workspace so I can recover after a local failure. | I can preserve and restore the database, media and checklist progress with the correct destination settings. | FR-14, NFR-02, NFR-05 |
| US-17 | As a WordPress operator, I want to apply recognised sizes in one operation and fill the main fields in the same form. | I see the matched and unresolved terms. I can apply the reviewed selection, keep the form open, fill the main fields, and complete its variation rows before saving. | FR-12, FR-13, NFR-03 |

## References

- [Windows run guide](../Run.md)
- [Original implementation specification](Mens_Wearhouse_Unified_Product_Management_Implementation_Spec.md)
- [Security](../unified/SECURITY.md)
- [Test plan](../unified/TEST_PLAN.md)
