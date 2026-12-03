"""Unit tests for the isolated colour-suffix naming helper."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from web.product_naming import colour_suffix_title, COLOUR_SUFFIX_ENABLED


class TestColourSuffixTitle(unittest.TestCase):
    def test_basic_reorder(self):
        self.assertEqual(
            colour_suffix_title("Sel Black Cotton Linen Casual Shirt", "Black"),
            "Sel Cotton Linen Casual Shirt - Black")

    def test_multiword_colour(self):
        self.assertEqual(
            colour_suffix_title("Dean Light Blue Wool Trouser", "Light Blue"),
            "Dean Wool Trouser - Light Blue")

    def test_colour_not_in_title_unchanged(self):
        t = "Sel Cotton Linen Casual Shirt"
        self.assertEqual(colour_suffix_title(t, "Black"), t)

    def test_classic_skipped(self):
        t = "Sel Black Cotton Linen Casual Shirt"
        self.assertEqual(colour_suffix_title(t, "Classic"), t)

    def test_already_suffixed_unchanged(self):
        t = "Sel Cotton Linen Casual Shirt - Black"
        self.assertEqual(colour_suffix_title(t, "Black"), t)

    def test_partial_word_not_matched(self):
        # 'black' inside 'blackberry' must not match
        t = "Blackberry Pie Dessert"
        self.assertEqual(colour_suffix_title(t, "Black"), t)

    def test_empty_inputs(self):
        self.assertEqual(colour_suffix_title("", "Black"), "")
        self.assertEqual(colour_suffix_title("Sel Black Shirt", ""), "Sel Black Shirt")
        self.assertEqual(colour_suffix_title(None, "Black"), None)

    def test_flag_off_returns_input(self):
        import web.product_naming as pn
        old = pn.COLOUR_SUFFIX_ENABLED
        try:
            pn.COLOUR_SUFFIX_ENABLED = False
            t = "Sel Black Cotton Linen Casual Shirt"
            self.assertEqual(colour_suffix_title(t, "Black"), t)
        finally:
            pn.COLOUR_SUFFIX_ENABLED = old

    def test_flag_default_on(self):
        self.assertTrue(COLOUR_SUFFIX_ENABLED)

    def test_sku_style_title(self):
        # SKU-like tokens are untouched; only the colour word moves
        self.assertEqual(
            colour_suffix_title("Jacque Business Navy Striped Cotton Shirt", "Navy"),
            "Jacque Business Striped Cotton Shirt - Navy")


if __name__ == "__main__":
    unittest.main()
