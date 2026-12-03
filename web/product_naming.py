"""
Isolated product-naming enhancement: colour-suffix titles.

Purpose
-------
For NEWLY generated SEO titles only, move the distinguishing colour word to
the end of the title so same-style products share a consistent core name:

    "Sel Black Cotton Linen Casual Shirt"  ->  "Sel Cotton Linen Casual Shirt - Black"

Safety
------
- Pure function; no I/O, no DB, no supplier calls.
- Only rewrites the title when the extracted colour is found as a whole
  word/phrase inside the title. Anything else is returned unchanged.
- Set COLOUR_SUFFIX_ENABLED = False (or delete the single call site in
  web/app.py generate_seo) to fully restore previous behaviour.
- Existing stored listings/drafts are never touched - this only affects
  titles generated after the change via /api/generate-seo.
"""

import re

# Kill switch: set to False to disable the colour-suffix naming everywhere.
COLOUR_SUFFIX_ENABLED = True

# Colours that are not useful differentiators when moved to the end.
_SKIP_COLOURS = {"", "classic", "multi", "assorted", "various", "see description"}

_DASH = " - "  # plain hyphen keeps titles ASCII-safe for WooCommerce/SEO plugins


def colour_suffix_title(title, colour):
    """
    Return `title` with the colour moved to a trailing " - Colour" suffix.

    Returns the input unchanged when:
      - the feature flag is off, or title/colour is missing,
      - the colour is a non-differentiator (e.g. "Classic"),
      - the colour does not appear as a whole word/phrase in the title,
      - the title already ends with that colour.
    """
    if not COLOUR_SUFFIX_ENABLED or not title or not colour:
        return title

    colour = colour.strip()
    if colour.lower() in _SKIP_COLOURS:
        return title

    # Already suffixed? ("... - Black", "... – Black", or trailing " Black")
    tail = title.rstrip().lower()
    c = colour.lower()
    if (tail.endswith(_DASH.strip().lower() + " " + c)
            or tail.endswith("– " + c) or tail.endswith("— " + c)
            or tail.endswith(" " + c)):
        return title

    # Whole-word / whole-phrase match only (handles "light blue", "forest green").
    pattern = re.compile(r"(?<![\w])" + re.escape(colour) + r"(?![\w])", re.IGNORECASE)
    match = pattern.search(title)
    if not match:
        return title

    stripped = (title[:match.start()] + title[match.end():])
    stripped = re.sub(r"\s{2,}", " ", stripped).strip(" -–—,;")
    if not stripped:
        return title

    return f"{stripped}{_DASH}{colour}"
