"""Checks on data/resources.json: every estimate is complete, and totals the sources publish still come out."""
import json
import os
import unittest

ROOT = os.path.join(os.path.dirname(__file__), "..")


def load(name):
    with open(os.path.join(ROOT, "data", name), encoding="utf-8") as f:
        return json.load(f)


class Resources(unittest.TestCase):
    def setUp(self):
        self.tables = load("resources.json")["tables"]
        self.by_id = {e["id"]: e for t in self.tables for e in t["estimates"]}

    def test_every_estimate_is_complete(self):
        self.assertEqual(len(self.by_id), sum(len(t["estimates"]) for t in self.tables))
        for t in self.tables:
            for e in t["estimates"]:
                for key in ("name", "holder", "date", "code", "cutoff"):
                    self.assertTrue(e[key], (e["id"], key))
                self.assertTrue(e["source"]["url"].startswith("https://"), e["id"])
                for row in e["rows"]:
                    self.assertEqual(len(row[2]), len(t["cols"]), e["id"])

    def test_links_to_projects_and_companies_exist(self):
        projects, companies = load("projects.json"), load("companies.json")
        projects = {p["id"] for p in (projects if isinstance(projects, list) else projects["projects"])}
        companies = {c["id"] for c in (companies if isinstance(companies, list) else companies["companies"])}
        for e in self.by_id.values():
            self.assertIn(e.get("project"), projects | {None}, e["id"])
            self.assertIn(e.get("company"), companies | {None}, e["id"])

    def test_classes_match_published_totals(self):
        # total tonnage and average of the first grade, as printed in the sources
        for id_, mt, grade in (("kvanefjeld", 673, 1.09), ("tanbreez", 44.87, 0.38), ("gronnedal", 208, 0.724),
                               ("malmbjerg-reserve", 245, 0.176), ("citronen", 84.70, 4.72), ("citronen-reserve", 48.8, 4.8),
                               ("amitsoq", 23.05, 20.41), ("isua", 1107, 32.3), ("havik", 67, 31.4)):
            rows = [(r[1], float(r[2][0].split("%")[0])) for r in self.by_id[id_]["rows"]]
            total = sum(t for t, _ in rows)
            self.assertAlmostEqual(total, mt, delta=0.01, msg=id_)
            self.assertAlmostEqual(sum(t * g for t, g in rows) / total, grade, delta=0.03, msg=id_)


if __name__ == "__main__":
    unittest.main()
