# Description generation guidelines

The goal is original, readable Australian English product copy grounded in verified supplier evidence. These requirements apply to all garment families and future supplier adapters. The current implementation is in the C: candidate [description builder](../../web/seo/description_copy.py), called by the unified [adapter](../../web/unified_adapter.py). The existing v1/v2 SEO generation and [decision record](../seo_decisions.md) remain the authority for titles and metadata. Release of the latest description revisions to E: is pending approval.

See the [original Workbench requirements](../workbench-requirements.md) for the listing-copy acceptance criteria and preservation of operator edits.

## Evidence and safety rules

1. Use only known facts from the supplier title, product type, tags, saved description, explicit supplier details and technical feature lists. Missing information remains unknown. Do not infer a percentage, fit, care instruction, availability or garment feature that the evidence does not establish.
2. Keep supplier evidence distinct from the editable listing. The Shopify feed may omit details displayed on a supplier page. The unified manual Supplier product details input accepts verified composition, fit, specifications and care. Full automatic detail extraction is Planned.
3. Begin with the existing product title, retaining the approved colour mapping and garment wording. For example, Stone maps to Beige in [colour_map.json](../../web/seo/colour_map.json); the description follows that mapping without changing the SEO title. Strip SKU, supplier style/reference codes and empty parentheses from customer-facing description text; keep identifiers in their dedicated internal fields.
4. Include Composition, Fit and Care instructions only when supported. Use a Product features heading only when at least two distinct features are present. A single known feature can be incorporated into the opening. Omit empty headings and repeated facts.
5. Label multi-part materials using the supplier's stated components (shell, lining, contrast, filling, etc.). Preserve stated percentages and relevant material qualifiers. A lining percentage must not be represented as whole-garment composition. When scoped component percentages exist, omit competing unqualified percentages.
6. Mention stretch and movement only with positive supplier evidence, including an explicitly stretch-labelled supplier product title. Suppress claims when the text says non-stretch, no stretch, no added stretch, not stretch or without stretch. Do not infer stretch from appearance or category alone.
7. Rewrite supplier marketing prose as concise original sentences and technical fact phrases. Preserve exact composition, technical vocabulary and care directions when necessary. Exclude shipping, returns, payment plans, promotional offers and brand history. Do not copy a supplier sentence word for word. Technical instructions such as Dry clean only and Machine wash cold with similar colours are intentionally precise.
8. Use appropriate garment occasion wording and avoid unsupported luxury, performance or quality claims. Style suggestions may be based on garment family, but keep them conservative and separate from technical attributes.
9. Generate only the reviewed copy. Existing saved listing values remain unchanged until explicit regeneration and save. Description-only changes must preserve v1/v2 title, meta title, meta description, focus keyphrase, short description and trace calculations.

## Deterministic variation

The builder hashes the SKU using SHA-256 and selects one of four openings and closings. Identical SKU and evidence give identical wording across runs. If the SKU is absent, the current implementation uses the title. The generator selects an alternative variant when an opening or closing repeats an existing supplier sentence.

| Opening pattern | Closing pattern |
| --- | --- |
| Discover the {product}. | An option for {occasion}. |
| Meet the {product}. | A versatile choice for {occasion}. |
| Introducing the {product}. | Consider this style for {occasion}. |
| Explore the {product}. | An addition to your wardrobe for {occasion}. |

## Garment-specific guidance

| Family | Occasion wording and relevant verified facts |
| --- | --- |
| Business shirts | Office or formal wear; collar, cuff, placket and fit. |
| Casual shirts | Relaxed everyday wear; fabric, fit and construction. |
| Stretch shirts | Suitable shirt-family occasion wording and ease of movement when positively stated stretch is present. |
| Chinos | Smart-casual wear; waist, leg fit, pocket and fastening details. |
| Shorts | Warm-weather casual wear; drawstring, waistband, fit and pockets. |
| Waistcoats | Formal and wedding layering; neckline, closure, back strap and scoped composition. |
| Jackets | Business or smart-casual layering; shell/lining, lapels, vents, cuffs and fastenings. |
| Tees | Everyday casual wear; neckline, sleeves, pockets and fabric. |

## Before/after examples

These illustrative descriptions use facts observed in the previous read-only real-product audit. They are written independently of supplier prose. The older and improved examples are condensed for comparison; they are not a live product feed or a new generation run.

| Real category/example | Before (typical incomplete copy) | After (evidence-based copy) |
| --- | --- | --- |
| Grey pinstripe business shirt | Cotton blend business shirt. | Cotton blend (60% cotton / 40% polyester), modern slim fit, cutaway collar, rounded two-button cuffs and a darted back. Suitable for office dressing. |
| Light grey slim chino | Cotton chinos. | Smart-casual chinos with a slim leg and button-and-zip fastening. Composition is 97% cotton and 3% spandex; stretch is stated in the source. |
| Olive drawstring shorts | Cotton shorts. | Warm-weather shorts with a tapered fit, drawstring-adjustable elasticated waist and angled side pockets. 100% cotton. |
| Olive linen/cotton casual shirt | Casual shirt in a linen blend. | Everyday casual shirt with a modern slim fit, cutaway collar and shaped rear construction. Fabric: 55% linen / 45% cotton. |
| Navy stretch shirt | Navy shirt with an unspecified fit. | Slim-fit shirt with a peak collar, French placket and positively stated stretch fabric. 72% cotton / 24.5% nylon / 3.5% spandex. |
| Grey wool waistcoat | 100% wool and 100% polyester. | Formal layering piece with a V-neck, adjustable back strap and button closure. Shell: 100% Australian Merino wool. Lining: 100% polyester. Care: dry clean only. |
| Moss navy jacket | Polyester jacket. | Layering jacket featuring an adjustable waist and cuffs, stand-up collar and zip pockets. Shell: 91% polyester / 9% nylon. Lining: 100% polyester. Dry clean only. |
| Navy cotton pocket tee | Cotton tee. | Everyday casual tee with soft cotton fabric and a tonal pocket. The saved evidence does not establish a percentage, fit, care or chest pocket location. Those blocks remain omitted. |

## Review and tests

- Check one product from each garment family, a name-and-colour-only record, and a product with all facts. Check at least four deterministic wording variants.
- Test each stretch negation and a positive case, scoped shell/lining composition, internal code removal, and six-or-more-word supplier-sentence equality. Allow exact technical terms and instructions where precision matters.
- Test known fit and construction preservation, missing fields, and metadata equality for v1 and v2.
- Compare a representative real-product sample from a read-only DB copy; record the source, before, after, retained facts, deliberate omissions and any unsupported claim.
- Review saved supplier details carefully. Regex-driven extraction is bounded by known patterns and supplied evidence; results still require human review for unfamiliar products. A dedicated Needs details queue and automated completeness badges are Planned.

See [safe change workflow](safe-change-workflow.md) for the isolation and release process.
