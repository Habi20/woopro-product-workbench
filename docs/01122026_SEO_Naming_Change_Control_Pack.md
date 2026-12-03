# SEO Naming & Description Rules - Change Control Pack

Purpose: let you improve titles, descriptions and meta text WITHOUT risking
the 100+ products you will list later, and make Windsurf explain exactly what
the generator does for each kind of product.

Status: PLAN + PROMPTS. Nothing here has been run. The README section in
Part 3 is a template; Windsurf must fill every [AUDIT] item from the real code.

## Progress log

- [x] **Prompt A — Audit (01 Dec 2026): COMPLETE.** Full report saved to
  `SEO_Audit_Report_01122026.md`. Key findings: hard-coded "business, formal,
  smart-casual" occasion claim in 100% of standard descriptions; Lazio
  generator invents garment facts; 70 duplicate seo_title groups; 342/834 meta
  descriptions truncated mid-word; 0 existing drafts (nothing to protect yet);
  listings table lacks seo_profile columns. No code changed.
- [x] **Prompt B — Decision questions (01 Dec 2026): COMPLETE.** All 12
  answered and recorded in `docs/seo_decisions.md`. Headlines: no SKU in
  title; always ` - Colour` suffix; brand only for special series;
  per-family occasion allow-lists; meta title word-boundary ~60; meta desc
  ~150-160 with price (compare_at rule, min variant, AUD); per-product
  focus keyphrase; special series unchanged; missing facts omitted+flagged;
  separate families for non-standard types; verbatim bullets; category
  mapping to the 16-category allow-list.
- [x] **Prompt C — Build profile v2 (01 Dec 2026): COMPLETE.** v2 behind
  `SEO_PROFILE_DEFAULT` switch; v1 intact. Data-driven rules, family
  detection, trace, claim flags, pricing, focus keyphrase, word-boundary
  truncation, DB migration (backup taken), dashboard trace UI, dry-run CSV
  (834 rows), 51 v2 tests. Four dry-run issues found and fixed (trouser
  families, wedding false positives, fabric parse, spec/colour stripping);
  17 legitimately ambiguous rows remain flagged.
- [x] **Prompt D — Approve and switch (01 Dec 2026): COMPLETE.** Dry-run CSV
  approved; `SEO_PROFILE_DEFAULT` now `v2` (`web/app.py:1125`). Explicit
  `profile: "v1"` and Millis/Liberty/Lazio still use v1. README v3.2
  documents both profiles + revert steps. 96 tests passed. Zero existing
  drafts regenerated (listings checksum identical). Revert:
  `$env:SEO_PROFILE_DEFAULT = 'v1'` before `run_web.py`.

---------------------------------------------------------------------------
PART 1 - Safe-change strategy (protects current and future products)
---------------------------------------------------------------------------

1. Never edit the live generator in place. Create a NEW rule set called
   "profile v2" next to the current one ("profile v1").
2. Each draft stores which profile and version generated it
   (columns: seo_profile, seo_profile_version, generated_at).
3. Existing drafts and listed products are NEVER regenerated automatically.
   Regenerate only on an explicit per-product click.
4. A single switch chooses the default profile for NEW generations:
   SEO_PROFILE_DEFAULT = "v1" until you approve v2.
5. Rules are data, not scattered if-statements: one rules table/file per
   garment family (shirt, jacket, trousers, chino, coat, shoe, accessory,
   kids, wedding), plus the existing special series (Millis, Liberty
   Business, Lazio). Adding a new family must not change other families.
6. Golden test set: 30+ real products across all families, saved as fixtures
   with the output YOU approved. Any rule change must keep these passing or
   show a diff for you to approve.
7. Dry-run report: generate v2 text for the WHOLE synced catalogue, save
   nothing, export a CSV: product, family, old title, new title, old meta,
   new meta, flags. You review before v2 becomes default.
8. Decision trace: every generation returns a short "why" list (see below)
   and shows it in the UI under the generated text.
9. Rollback: set SEO_PROFILE_DEFAULT back to "v1". No data migration needed.

Decision trace example (what Windsurf must display):

    family: casual_shirt (matched: product_type "Shirt", sleeve "short")
    rule: casual_shirt_v2
    facts used: fabric 67% cotton / 30% linen / 3% spandex; fit modern slim;
                collar peak; print tropical; sleeve short
    facts missing: care instructions
    occasion words allowed: casual, warm-weather
    occasion words blocked: business, formal (reason: short sleeve + print)
    title parts: style=Bula detail=Tropical Cotton Linen Stretch Short Sleeve
                 Shirt sku_base=S26DC665 colour=(none found)
    flags: none

---------------------------------------------------------------------------
PART 2 - Prompts for Windsurf (run in this order)
---------------------------------------------------------------------------

### Prompt A - Audit only (no code changes)

    Read README.md. Step A only: AUDIT, READ-ONLY. Do not edit, create or
    delete files. Make no live supplier requests.

    Explain exactly how titles, descriptions, meta titles and meta
    descriptions are generated today. Cite file and line numbers.

    1. List every generator and branch: standard, Millis, Liberty Business,
       Lazio, colour suffix (web/product_naming.py), and any others.
    2. For each branch give: trigger condition, title formula, description
       template, meta title rule, meta description rule, length limits, and
       where SKU, brand and colour are inserted.
    3. List every hard-coded phrase, especially occasion words such as
       "business", "formal", "smart-casual", "classic". Which products
       trigger them and why?
    4. List the data fields it reads (title, product_type, tags, description,
       variants, options) and which it ignores.
    5. Using the synced catalogue in products.db (read-only), group products
       into garment families and count them. Show 3 examples per family with
       current generated title and meta description. Flag any that look
       wrong (wrong occasion, truncated SKU, truncated sentence, missing
       colour, duplicate titles).
    6. Which existing drafts and listed products would change if rules
       changed? Confirm none change unless regenerated.
    7. Report truncation behaviour for meta title (60) and meta description
       (160): does it cut words or SKUs?

    Report as tables. Then STOP.

### Prompt B - Questions (Windsurf must ask, you answer)

    Do not write code. Using the audit, ask me these questions one at a
    time, with options and a recommended default. Record my answers in
    docs/seo_decisions.md. Then stop.

    Q1 Title formula: which parts, in which order? (style name, detail,
       SKU base, colour, garment type, brand). Is the SKU base always in the
       product title, or only in the internal title?
    Q2 Colour: suffix after a dash, inside the name, or omitted when the
       supplier name already has it?
    Q3 Brand: include "Hechter Paris" / "Boston" in the title never, always,
       or per product? Always keep it in the Brand attribute?
    Q4 Occasion words: allowed list per family (e.g. casual shirt: casual,
       warm-weather; business shirt: business, office; suit: business,
       formal, wedding). Blocked combinations?
    Q5 Meta title: include SKU? Include site name or let Yoast add it?
    Q6 Meta description: length target, must include fabric? price? never
       price? call to action wording?
    Q7 Focus keyphrase: per product (style + colour + garment) or by
       category? Should the app suggest it?
    Q8 Series: do Millis, Liberty Business and Lazio keep their special
       formats unchanged?
    Q9 Missing data: if fabric or fit is missing, omit the sentence or flag
       the product for manual review?
    Q10 Kids, shoes, accessories, wedding: do they need different rules from
       menswear garments?
    Q11 Should supplier wording be used verbatim in feature bullets, or
       reworded? (Reworded is safer for originality; both must stay accurate.)
    Q12 Which of these 16 categories should each family map to?

### Prompt C - Build profile v2 behind a switch

    Using docs/seo_decisions.md only. Implement "profile v2" as a separate
    rule set. Keep v1 the default (SEO_PROFILE_DEFAULT = "v1").

    - Rules live in data/config per garment family; no new hard-coded
      occasion words in code.
    - Add seo_profile and seo_profile_version columns with a safe migration
      and a backup first. Do not change existing rows.
    - Add the decision trace to /api/generate-seo output and show it in the
      listing workspace.
    - Fix: truncate on word boundaries, never cut a SKU, never end
      mid-sentence; meta description must differ from the first sentence of
      the description.
    - Use only facts extracted from supplier text; missing facts are omitted
      or flagged per Q9. Add a claim checker that flags unsupported words.
    - Add golden tests (30+ products across families, including the Bula
      tropical shirt) and the v1 regression tests unchanged.
    - Add a dry-run endpoint/script that exports the whole-catalogue CSV
      without saving anything.
    - Do not modify drafts, exports, images, sync or supplier data.

    Show before/after samples for 10 products across families, then stop.

### Prompt D - Approve and switch

    After I approve the dry-run CSV: set SEO_PROFILE_DEFAULT = "v2", update
    README per Part 3, run all tests, and report. Do not regenerate any
    existing drafts.

---------------------------------------------------------------------------
PART 3 - README section (Windsurf fills [AUDIT] items from the real code)
---------------------------------------------------------------------------

## SEO, Title and Description Generation

### What it does
Generates a website title, meta title, description and meta description for
a supplier product from supplier facts only. It never invents fabric, fit,
occasion or care details. Missing facts are omitted or flagged for review.

### Profiles
- v1: previous behaviour (kept for rollback). [AUDIT: list branches]
- v2: family-based rules driven by data/config. Default switch:
  SEO_PROFILE_DEFAULT in [AUDIT: file].
- Special series (Millis, Liberty Business, Lazio): [AUDIT: unchanged / how].

### Garment families and rules
| Family | Trigger | Title formula | Allowed occasions | Meta description |
|---|---|---|---|---|
| [AUDIT] | [AUDIT] | [AUDIT] | [AUDIT] | [AUDIT] |

### Title rules
- Formula: [from Q1]. SKU base: [from Q1]. Colour: [from Q2]. Brand: [from Q3].
- The supplier title is never overwritten; listing_title is editable.

### Meta rules
- Meta title: [limit], truncated on word boundary, SKU never cut.
- Meta description: [limit], never mid-sentence, differs from first line of
  description.

### Decision trace
Every generation shows: family matched, rule used, facts used, facts missing,
occasion words allowed/blocked, title parts, flags.

### Safety guarantees
- Existing drafts and listed products are never regenerated automatically.
- Each draft stores seo_profile and seo_profile_version.
- Roll back by setting SEO_PROFILE_DEFAULT = "v1".
- Golden tests: tests/[AUDIT]. Dry-run: [AUDIT command].

### Supplier content excluded
Shipping, returns, pricing, promotions, payment plans and brand history are
never copied into product descriptions.

### Image upload (WordPress)
Upload the file only. No alt text, caption or description is set. Title comes
from the file name.

### Price rule
Regular price = compare_at_price if greater than price, otherwise price.

### Known limitations
- Colour variant detection still bypasses the shared supplier client.
- Availability may show Unknown when the supplier JSON has no inventory data.
- Generated text must be reviewed before publishing.

### Compliance
Used with supplier permission as an authorised reseller. Keep written
confirmation. Respect supplier rate limits.

### Version
Update the version and date at the bottom of README.md. [AUDIT: current is
"2.0 - April 7, 2026", which is out of date.]
