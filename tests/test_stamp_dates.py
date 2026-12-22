"""The dates written into the pages match the data files."""
import json
import os
import sys
import unittest

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import stamp_dates  # noqa: E402


class StampDates(unittest.TestCase):
    def test_pages_carry_the_dates_in_the_data(self):
        for page, element_id, name, key in stamp_dates.STAMPS:
            with open(os.path.join(ROOT, "data", name), encoding="utf-8") as f:
                text = stamp_dates.long_date(json.load(f)[key])
            with open(os.path.join(ROOT, page), encoding="utf-8") as f:
                self.assertIn(f'<span id="{element_id}">{text}</span>', f.read(), page)

    def test_a_missing_element_is_an_error(self):
        with self.assertRaises(ValueError):
            stamp_dates.stamped("<p></p>", "geus-date", "1 January 2027")


if __name__ == "__main__":
    unittest.main()
