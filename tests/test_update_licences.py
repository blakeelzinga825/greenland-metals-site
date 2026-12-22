"""Run from the site root: python3 -m unittest discover tests"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import update_licences as u  # noqa: E402


def lic(i, **kw):
    return {"id": i, "kind": "exploration", "code": "MEL " + i, "owner": "Holder A/S", "status": "Active License",
            "type": "", "area": "100", "granted": "2020-01-01", "expires": "2026-12-31", "applied": "", **kw}


def reg(*recs):
    return {r["id"]: r for r in recs}


def kinds(changes):
    return [c["change"] for c in changes]


class Compare(unittest.TestCase):
    def test_no_change(self):
        self.assertEqual(u.compare(reg(lic("1")), reg(lic("1")), set(), "2027-01-02"), [])

    def test_past_end_date_alone_is_not_a_change(self):
        self.assertEqual(u.compare(reg(lic("1")), reg(lic("1")), set(), "2027-03-01"), [])

    def test_extended(self):
        c, = u.compare(reg(lic("1")), reg(lic("1", expires="2029-12-31")), set(), "2027-01-02")
        self.assertEqual((c["change"], c["from"], c["to"]), ("extended", "2026-12-31", "2029-12-31"))

    def test_expired_needs_the_historical_list(self):
        old = reg(lic("1"), lic("2"))
        self.assertEqual(kinds(u.compare(old, {}, {"1"}, "2027-01-02")), ["expired", "delisted"])

    def test_delisted_then_filed_as_expired_once(self):
        first = u.compare(reg(lic("1")), {}, set(), "2027-01-02")
        second = u.compare({}, {}, {"1"}, "2027-01-09", first)
        self.assertEqual(kinds(second), ["expired"])
        self.assertEqual(second[0]["date"], "2027-01-09")
        self.assertEqual(u.compare({}, {}, {"1"}, "2027-01-10", first + second), [])

    def test_relisted(self):
        gone = u.compare(reg(lic("1")), {}, set(), "2027-01-02")
        self.assertEqual(kinds(u.compare({}, reg(lic("1")), set(), "2027-01-03", gone)), ["relisted"])

    def test_application_becomes_a_licence(self):
        old = reg(lic("1", kind="application", owner="", expires="", code=""))
        self.assertEqual(kinds(u.compare(old, reg(lic("1")), set(), "2027-01-02")), ["granted"])

    def test_holder_and_area(self):
        self.assertEqual(kinds(u.compare(reg(lic("1")), reg(lic("1", owner="Other A/S", area="50")), set(), "d")), ["holder", "area"])

    def test_holder_letter_case_is_ignored(self):
        self.assertEqual(u.compare(reg(lic("1")), reg(lic("1", owner="HOLDER A/S")), set(), "d"), [])


class Watch(unittest.TestCase):
    def test_outcomes_through_year_end(self):
        old = reg(lic("1"), lic("2"), lic("3"), lic("4"), lic("5", expires="2029-12-31"))
        w = u.update_watch([], old, [], "2026-12-22")
        self.assertEqual([x["id"] for x in w], ["1", "2", "3", "4"])
        new = reg(lic("1", expires="2029-12-31"), lic("2"))
        ch = u.compare(old, reg(*new.values(), old["5"]), {"3"}, "2027-01-02")
        w = u.update_watch(w, new, ch, "2027-01-02")
        self.assertEqual([x["outcome"] for x in w], ["extended", "listed", "expired", "delisted"])
        self.assertEqual((w[0]["newEnd"], w[0]["seen"]), ("2029-12-31", "2027-01-02"))

    def test_leaves_the_list_after_a_year(self):
        w = u.update_watch([], reg(lic("1")), [], "2026-12-22")
        self.assertEqual(u.update_watch(w, {}, [], "2028-01-05"), [])


class Fetch(unittest.TestCase):
    def reply(self, *ids):
        return {"features": [{"properties": {"gml_id": i}} for i in ids]}

    def run_fetch(self, *replies, tries=6):
        it = iter(replies)
        return u.fetch_checked("layer", "good", get=lambda *_: next(it), tries=tries, wait=0)

    def test_wrong_layer_is_skipped(self):
        got = self.run_fetch(self.reply("good.1"), self.reply("bad.1"), self.reply("good.1"))
        self.assertEqual(len(got), 1)

    def test_short_reply_is_not_trusted(self):
        got = self.run_fetch(self.reply("good.1"), self.reply("good.1", "good.2"), self.reply("good.2", "good.1"))
        self.assertEqual(len(got), 2)

    def test_gives_up(self):
        with self.assertRaises(u.BadReply):
            self.run_fetch(*[self.reply("bad.1")] * 3, tries=3)


if __name__ == "__main__":
    unittest.main()
