# User stories

Use these stories for acceptance testing of a reseller product-management tool. The linked FR identifiers refer to [functional requirements](functional-requirements.md). Status is defined in the [index](README.md).

The [original Workbench requirements and stories](../workbench-requirements.md) and [earlier acceptance criteria](../changelog/workbench-user-stories.md) are the baseline for this expanded set.

## US-01 — Supplier catalogue sync

As a reseller operator, I want to sync approved supplier catalogues, so that I can identify new products and changes without rechecking every product manually.

**Status** Implemented in legacy dashboard.

Acceptance criteria

- The first successful full scan creates a baseline. Later scans identify new products, price, availability and content changes.
- Products are marked missing only after a complete scan supports that conclusion.
- Scan result and change alerts remain available for review. A sync preserves editing drafts.
- The collector respects supplier request constraints and reports failures.

Maps to FR-1, FR-2.

## US-02 — Dashboard overview

As a reseller operator, I want to search and filter the supplier dashboard, so that I can prioritise products and see their workflow status.

**Status** Implemented in legacy dashboard; unified overview and collection progress are separate interfaces.

Acceptance criteria

- Supplier, status, price, availability and last-checked information are visible when known.
- Legacy tabs filter All, Hechter, Boston, Saved, Listed and Needs review.
- The status and queue counts match the returned records; manual Listed status is not evidence of a live publish.

Maps to FR-2.

## US-03 — Offline collection work

As a reseller operator, I want to import collection data and track my progress, so that I can work even when the supplier is unavailable.

**Status** Implemented in unified Workbench.

Acceptance criteria

- Import Shopify JSON or product links without supplier network requests. Keep feed order and display duplicate warnings.
- Search, filter, collapse results and open products individually or prepare selected rows for bulk review.
- Pending, Prepared and Done marks are shared across windows in the same workspace; a stale change cannot overwrite a newer mark silently.
- Legacy browser marks are merged only after explicit preview and confirmation.

Maps to FR-3, FR-4.

## US-04 — Find and inspect a product

As a reseller operator, I want to locate products by link, name or SKU, so that I can select the correct colour and review facts before listing.

**Status** Implemented.

Acceptance criteria

- Select an approved supplier, locate a product, and review related colours where returned.
- Show source image, SKU, current and compare-at prices and variant availability where known.
- Open a full cached or imported product even during a collection cooldown when sufficient source data exists.
- Distinguish missing facts, unavailable variants and cached data from confirmed values.

Maps to FR-5.

## US-05 — Listing workspace and draft safety

As a reseller operator, I want to prepare and revisit an editable listing, so that supplier updates cannot destroy my work.

**Status** Implemented, with different saving behaviour in each UI.

Acceptance criteria

- Legacy workspace shows supplier data beside editable destination values and autosaves changes after two seconds.
- Unified Workbench provides the destination form, source data, explicit Save listing, reopen, archive and restore.
- Existing edited title, descriptions, pricing, taxonomy and sizes remain intact when reopened or refreshed.
- Generation or review is explicit; a proposed copy stays editable before saving.

Maps to FR-6, FR-7.

## US-06 — SEO and factual descriptions

As a reseller operator, I want clear, original product copy grounded in supplier facts, so that buyers receive useful information without unsupported claims.

**Status** Implemented in C: candidate for latest description rules; operational deployment pending.

Acceptance criteria

- Openings and closings are deterministic by SKU, with garment-appropriate occasion language.
- Display composition, fit and care only when supported; a Product features block requires two known facts. A single verified feature can appear in the opening.
- Label shell, lining and other stated components. Suppress stretch claims when supplier text negates stretch.
- Preserve existing title, meta and focus keyphrase generation during description-only changes, including intentional colour mappings.
- Provide reviewable, editable copy and the existing copy buttons. Saved text changes only after the operator regenerates and saves.

Maps to FR-8.

## US-07 — Product identity and duplicate checks

As a reseller operator, I want to detect duplicate and similar products, so that I can avoid creating duplicate listings.

**Status** Implemented in both tools, with different checks.

Acceptance criteria

- Legacy dashboard shows existing SKU/barcode, style-colour and similar-title warnings. Similar titles are weak evidence requiring review.
- An imported store CSV can help flag already-listed SKUs in the legacy tool.
- Unified Workbench detects supplier identity and destination SKU conflicts in supported workflows; an existing active listing can be reopened.
- Collection imports report duplicate handles/SKUs; review and archive are operator actions.

Maps to FR-9.

## US-08 — Images and taxonomy

As a reseller operator, I want to prepare images, categories, tags and available sizes, so that a destination listing has the appropriate media and attributes.

**Status** Implemented in unified Workbench.

Acceptance criteria

- Stage supplier or local images, choose format/preset, reorder or download. First image is featured for new drafts.
- Fetch existing destination taxonomy when configured and search attribute terms.
- Match supplier sizes to existing terms and report unmatched values; review variation prices and SKU choices.
- Copy fields and upload images manually when using the live assisted editor.

Maps to FR-10, FR-11.

## US-09 — Preview and exports

As a reseller operator, I want to review and export my product work, so that I can check a batch or transfer it through an approved workflow.

**Status** Implemented.

Acceptance criteria

- Legacy dashboard exports listed/draft data to CSV including variant SKUs.
- Unified Workbench accepts CSV/XLSX templates, groups parent/variation rows, reports validation errors and requires confirmed preview for staging submissions.
- A changed product requires renewed review. Publish rows need explicit separate confirmation.
- Export job results with source row, status and destination ID or error. Retry only eligible rows.

Maps to FR-12, FR-13.

## US-10 — Needs review queue

As a reseller operator, I want a queue of items needing my review, so that I can investigate changes before modifying a listing.

**Status** Implemented in legacy dashboard; dedicated unified queue Planned.

Acceptance criteria

- Legacy queue shows products with unacknowledged supplier change events; acknowledging a change does not apply it to a listing.
- Unified preview, decision trace and validation display issues for the operator; current saved edits are preserved.
- **Planned:** unified review queue aggregates missing mappings, stale data, duplicate warnings and other explicit review flags with an operator-controlled resolution.

Maps to FR-14.

## US-11 — Needs details queue

As a reseller operator, I want to identify products missing important supplier details, so that I can obtain evidence before generating a complete listing.

**Status** Planned as a dedicated queue and completeness badge; existing missing-fact trace and manual supplier details input are implemented.

Acceptance criteria (Planned)

- Show the missing or unknown facts and their provenance per product; distinguish unknown from unavailable.
- Let the operator open a product and provide verified details, then explicitly regenerate.
- Keep the queue visible until required evidence is supplied or the operator records a review decision.
- Never manufacture missing facts to clear a badge. A missing-fact decision does not silently rewrite saved work.

Maps to FR-15.

## US-12 — Assisted handoff and recovery

As a reseller operator, I want to transfer reviewed listings to the authorised destination and recover local work after interruption, so that I control what reaches WordPress.

**Status** Implemented with manual steps; full combined live acceptance is not recorded.

Acceptance criteria

- Start the intended workspace and verify its destination. Preview mapped fields, sign in manually and confirm assisted fill on the verified new-product page.
- Review matched size values and complete manual steps including media, necessary variation controls and Save draft.
- Direct live API writes remain blocked; operator controls WordPress draft and publish actions.
- Download a local workspace backup and preserve corresponding media and progress directory separately.

Maps to FR-16, FR-17.
