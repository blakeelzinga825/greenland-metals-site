"""The written project pages and company profiles are up to date, readable without JavaScript, and link to files that exist."""
import html
import os
import re
import sys
import unittest

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import build_pages  # noqa: E402


class BuildPages(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data, cls.pages = build_pages.gather(), build_pages.build()

    def test_saved_pages_are_up_to_date(self):
        for path, text in self.pages.items():
            self.assertTrue(build_pages.read(path) == text, f"{path} is out of date: run scripts/build_pages.py")

    def test_every_project_and_company_has_its_text_in_the_page(self):
        for p in self.data["projects"]:
            page = build_pages.read(p["page"]) if p.get("page") else self.pages[f"projects/{p['id']}.html"]
            if not p.get("page"):
                self.assertIn(build_pages.esc(p["summary"]), page)
            self.assertEqual(page.count("<h1>"), 1, p["id"])
        for c in self.data["companies"]:
            page = self.pages[f"company/{c['id']}.html"]
            for x in c["about"] + c["facts"]:
                self.assertIn(build_pages.esc(x["text"].removesuffix(".")), page)
            self.assertIn(f'href="company/{c["id"]}.html"', self.pages["companies.html"])

    def test_production_history_adds_up_to_the_published_totals(self):
        # ore milled and gold recovered, as printed in table 6-8 of Amaroq's September 2026 report
        chart = self.data["project"]["nalunaq"]["history"]["production"]
        self.assertEqual([sum(y[3] for y in g["years"]) for g in chart["groups"]], [169339, 142321])
        self.assertEqual(sum(y[1] for g in chart["groups"] for y in g["years"]), 656660)
        self.assertIn("311,660", self.pages["projects/nalunaq.html"])

    def test_titles_and_descriptions_are_unique(self):
        for pattern in (r"<title>(.*?)</title>", r'name="description" content="(.*?)"', r'rel="canonical" href="(.*?)"'):
            found = [re.search(pattern, t).group(1) for p, t in self.pages.items() if p.endswith(".html")]
            self.assertEqual(len(found), len(set(found)), pattern)

    def test_local_links_exist(self):
        for path, text in self.pages.items():
            if not path.endswith(".html"):
                continue
            for link in re.findall(r'(?:href|src)="([^"]+)"', text):
                target = html.unescape(link).split("#")[0].split("?")[0]
                if target and not re.match(r"https?:|//|mailto:|tel:", target):
                    self.assertTrue(os.path.exists(os.path.join(ROOT, os.path.dirname(path), target)), (path, link))

    def test_outside_text_cannot_add_markup_or_script_links(self):
        out = build_pages.news_list([{"url": "javascript:alert(1)", "title": '<img src=x onerror="a">', "source": "<b>", "date": "2026-12-01T00:00:00Z"}])
        self.assertNotIn("javascript:", out)
        self.assertNotIn("<img", out)
        self.assertNotIn("<b>", out)


if __name__ == "__main__":
    unittest.main()
