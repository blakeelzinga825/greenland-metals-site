"""Every statement in a company profile has a source, and every source is used."""
import json
import os
import unittest

ROOT = os.path.join(os.path.dirname(__file__), "..")


class Companies(unittest.TestCase):
    def test_statements_are_sourced(self):
        with open(os.path.join(ROOT, "data", "companies.json"), encoding="utf-8") as f:
            companies = json.load(f)["companies"]
        for c in companies:
            statements = c["about"] + c["facts"] + ([c["ownerNote"]] if c.get("ownerNote") else [])
            used = set()
            for s in statements:
                self.assertTrue(s["text"] and s["src"], (c["id"], s))
                used.update(s["src"])
            self.assertEqual(used, set(c["sources"]), c["id"])
            for s in c["sources"].values():
                self.assertIn(s["kind"], {"company", "independent", "partner", "register"}, c["id"])
                self.assertTrue(s["title"] and s["url"], c["id"])


if __name__ == "__main__":
    unittest.main()
