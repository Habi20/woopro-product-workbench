# SEO Profile v2 — Decision Record

Answers to Prompt B questions (control pack `01122026_SEO_Naming_Change_Control_Pack.md`).
Date started: 01 Dec 2026. Profile v1 remains default until Prompt D approval.

## Q1 — Title formula ✅

**Decision:** `Style Detail Garment - Colour` — **no SKU in the product title**.

- Example: `Sel Cotton Linen Casual Shirt - White` (was `Sel Cotton Linen Casual Shirt S26DC664 - White`).
- SKU stays in internal fields / variant table only.
- Colour suffix (` - Colour`) retained as the differentiator at the end.
- Applies to profile v2 only; v1 unchanged.
- Verified title clashes may append the shortest distinguishing supplier
  style or style-and-colour code before the colour suffix. Variant size
  codes stay out of the title.

## Q2 — Colour placement ✅

**Decision:** Always suffix ` - Colour` at the end of the title.

- Example: `Sel Cotton Linen Casual Shirt - White`.
- Colour is moved out of the core name even when the supplier title has it inline.
- Multi-word colours supported (e.g. ` - Light Blue`, ` - Forest Green`).
- Non-differentiating colours (`Classic`, `Multi`, missing) → no suffix.

## Q3 — Brand in title ✅

**Decision:** Per product / special series only.

- Standard products: **no brand in title** (brand stays in Brand attribute/tags).
- Special series (Millis, Lazio, Liberty Business): keep their existing brand-in-title formats unchanged.
- Rationale: special-series titles already carry brand identity; standard titles stay clean.

## Q4 — Occasion words ✅

**Decision:** Per-family allowed lists; blocked combinations rejected.

- Each garment family gets an `allowed_occasions` list in the v2 rules config (data-driven, not hard-coded).
- Occasion words outside the family's list are never generated.
- Blocked combos (e.g. `business`/`formal` on short-sleeve casual shirts, tees, socks) are rejected and flagged in the decision trace.
- Fixes the audit finding that 100% of v1 descriptions claim "business, formal, smart-casual".

## Q5 — Meta title ✅

**Decision:** Title only, truncated on **word boundary** at ~60 chars. No SKU, no site name (Yoast appends site name).

- Fixes audit issue: v1 `seo_title[:60]` hard-cuts mid-word/mid-SKU (37 titles affected).

## Q6 — Meta description ✅

**Decision:** Include price. Target ~150-160 chars, truncated on **word boundary**, never mid-sentence, must differ from the description's first sentence.

- **Q6b price rule:** regular price = `compare_at_price` if greater than `price`, else `price` (WooCommerce plan rule); use the **lowest variant price** when multiple; format AUD `$119.00`.
- Fabric % included when extracted from supplier text.
- ⚠️ Caveat recorded: prices change — meta description is generated once at draft time and will go stale if not regenerated before publishing. Consider regenerating SEO after price changes.
- Note for Prompt C: `/api/generate-seo` currently receives no price — frontend (`dashboard.js:371-380`) must pass min variant price for Q6.

## Q7 — Focus keyphrase ✅

**Decision:** Per product, auto-suggested (e.g. `cotton linen casual shirt white`).

- Derived from extracted facts: fabric + style/detail + garment + colour.
- Returned in the generate-seo response and shown in the workspace; stored with the draft if a `focus_keyphrase` field is added (Prompt C decides column).

## Q8 — Special series ✅

**Decision:** Millis, Liberty Business and Lazio keep their existing v1 formats **unchanged**.

- Profile v2 applies to the **standard branch only**.
- Known Lazio issues (invented garment facts, mid-word meta truncation) remain in v1 — accepted risk for now; can be addressed in a later patch if desired.

## Q9 — Missing facts ✅

**Decision:** Omit the sentence + flag in the decision trace.

- No invented fallbacks (v1's `'Classic'`/`'Tailored'`/`'Menswear'` defaults are dropped in v2).
- Missing fabric/fit/care → sentence skipped; `facts missing:` listed in the decision trace shown in the workspace.

## Q10 — Non-standard product types ✅

**Decision:** Yes — separate v2 rule families.

- Planned families (final list set in Prompt C config): `formal` (suits, suit jackets, waistcoats, overcoats), `business_casual` (shirts, chinos, trousers, polos), `casual` (t-shirts, shorts, jeans, sweatshirts, cardigans), `accessory` (ties, bow ties, pocket squares, belts, socks), `shoes`, `kids`, `wedding`.
- Catalogue reality check: 0 kids, 0 true wedding items today — families exist for future products.

## Q11 — Feature bullets ✅

**Decision:** Verbatim supplier bullets.

- Extracted bullets (`_extract_bullets`, `app.py:57-84`) are used as-is in `<li>` items.
- No paraphrasing → zero invention risk; claim checker only needs to verify intro/meta sentences, not bullets.

## Q12 — WooCommerce category mapping ✅

**Decision:** Recommended mapping to the 16-category allow-list (WooCommerce plan C3).

| v2 family | WooCommerce category |
|---|---|
| formal — suit | Suits |
| formal — suit jacket | Suits Jackets |
| formal — waistcoat | Suits (or Suits Jackets — refine in config) |
| formal — trousers (part of suit) | Suit Trouser |
| formal — overcoat | Coats |
| business_casual — shirt | Business Shirts |
| business_casual — chino | Chinos |
| business_casual — trouser | Business |
| business_casual — polo | Casual Shirts |
| casual — t-shirt/tee | Casual Shirts |
| casual — shorts/jeans/sweatshirt/cardigan | Casual |
| accessory — tie/bow tie/pocket square/belt/socks | Accessories |
| shoes | Shoes |
| kids | Kids |
| wedding | Wedding |
| sports jacket | Sports Coats |
| ambiguous / no match | Uncategorized + flag for review |

- Hard allow-list enforced; ambiguous → `Uncategorized` + decision-trace flag. Never create categories.
# V2 colour display decision

Use the editable map in `web/seo/colour_map.json` for title display. Sand
and Stone display as Beige. Other supplier colour names retain their hue,
including Navy and Olive. Keep supplier colour separately from the display
colour, and move recognized whole colour phrases to the title suffix.
Treat incomplete shade tokens such as Light or Dark as unresolved until a
full colour is available.

