# Lessons learned

This record captures problems observed in the project and the actions taken. The latest description corrections were verified in C:. Production use in E: awaits approval.

## Product copy

| Observation | Diagnosis | Correction and status |
| --- | --- | --- |
| Sparse descriptions missed fit, care and construction | Shopify collection/product JSON can contain marketing prose while excluding other details shown on the product page. The saved Navy Cotton Pocket Tee snapshot lacked percentage, fit and care evidence. | Implemented manual Supplier product details input and fact-only generation. Unknown details stay absent. Automatic extraction of the missing product-page sections is Planned. |
| Non-stretch was treated as stretch | A positive substring match matched the stretch portion of non-stretch. | Implemented in C: candidate: explicit negation detection suppresses stretch and movement claims for non-stretch, no stretch, no added stretch, not stretch and without stretch. Positive case tested. |
| Two unrelated 100% composition claims | Material percentages lost their shell/lining context during extraction. | Implemented in C: candidate: associate composition with component labels. Ryan 106 Grey Waistcoat, Moss Navy Jacket and Shape 210 Suit Jacket were verified in read-only audit. |
| Supplier sentence copied into a feature list | Generic feature fallback reused a whole textual phrase, for example marketing about a French placket. | Implemented in C: candidate: recognise short facts (French placket), avoid copying supplier sentences and keep exact technical instructions where needed. No six-or-more-word matching supplier sentences found in the 16-product final audit. |
| Internal supplier code appeared in description | Generated SEO titles can include verified disambiguating style codes. Reusing the title in description leaked a code. | Implemented in C: candidate: strip recognized codes from description title and keep the existing SEO title policy intact. |
| Stone product displayed as Beige | The existing colour map explicitly normalizes Stone to Beige. The operator confirmed this is intentional. | Decision retained. Descriptions follow SEO title colour; do not change the map during a description-only task. |
| Modern fit, slim leg, adjustable waist, cuffs, placket and pockets were dropped | Previous pattern coverage was too narrow, and long supplier feature claims did not safely fit the fallback. | Implemented in C: candidate: expanded mid-length technical fact recognition, preserved component scope, included a single supported feature in opening where appropriate. |
| Opening/closing patterns felt repetitive | Small deterministic template set was insufficient. | Implemented in C: candidate: four openings and four closings indexed by stable SKU hash. No language model or new dependency added. |

## Other workflow observations

| Observation | Correction and status |
| --- | --- |
| Counts differed between Chrome, private browsing and Desktop | Per-browser marks were replaced by shared destination-local progress. Explicit union merge of browser Done marks is implemented; stale changes are rejected and previous state is recoverable. |
| Collection loads were rate limited | Manual refresh, cached and offline import, partial progress, Retry-After and supplier-specific collection cooldown reduce unnecessary network traffic. Collection and individual product search remain separate. |
| Image downloads failed even while browser opened images | Supplier requests needed the local proxy on the operator's machine. Supplier proxy is configurable; loopback WordPress connections remain direct. Failed downloads report connection context and support local file selection. |
| Store connection failed after restarting services or certificate expiry | One-command Windows launcher and port-specific settings/certificates were added. Preserve workspace data and use the correct certificate rather than resetting the database. |
| Staging product IDs were confused with live WordPress IDs | Staging draft links address staging products. Assisted handoff opens the live new-product form, uses manual login and operator-reviewed fill. Product IDs remain destination-specific. |
| Long supplier interface made frequent work tedious | C: candidate has focused supplier panels, collapsible sections and local keyboard shortcuts. Legacy flat stylesheet, side-by-side layout and autosave are already implemented. Unified completeness badges, dedicated needs queues, unified autosave and dedicated side-by-side workspace remain Planned. |

## Evidence from the description change review

The final recorded offline run on C: reported 134 Python passes and one accepted failure, 15 Workbench passes, TypeScript validation passed, and eight Desktop passes with one accepted failure. Both accepted failures were reproduced on clean Git commit 094201d8eb459e48987b893d6629b594c21d9fa0.

- `tests/test_patch.py::Tests::test_scrape_wrapper_does_not_refetch_sizes` failed because the isolated scraper fixture did not supply `BeautifulSoup`, leading to `KeyError: 'sizes'`.
- `unified/test/assisted-browser.test.mjs` failed because the offline browser fixture returned no output.

The real-product audit used a disposable read-only copy of `output/products.db` with 834 products. It sampled 16 products, two per business shirt, chino, shorts, casual shirt, stretch shirt, waistcoat, jacket and tee. All response fields except the long description stayed identical between before and after; no six-or-more-word supplier sentence overlap was detected in those outputs. This is sample-based evidence and does not establish universal correctness or live-site acceptance. Review future products with unfamiliar material or care formats.

No supplier requests were needed for that audit. The original database and saved listings were preserved. E: was not modified during the description review or this documentation task.

Related records: [original Workbench requirements](../workbench-requirements.md), [SEO decisions](../seo_decisions.md), [change control pack](../01122026_SEO_Naming_Change_Control_Pack.md), [2 December log](../changelog/2026-12-02.md), [3 December log](../changelog/2026-12-03.md), [assisted entry log](../changelog/assisted-entry.md), [unified changelog](../../unified/CHANGELOG.md).

## Reusable practices

- Before generating copy, separate facts that exist from fields requiring manual evidence.
- Preserve the operator's edits and use explicit review gates when source data changes.
- Verify claims of pre-existing failures against an unchanged baseline and preserve both test results.
- Keep operational and development workspaces isolated. Use read-only source copies, scoped diffs and review approval before release.
