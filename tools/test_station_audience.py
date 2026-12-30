#!/usr/bin/env python3
"""Checks Good Vibes' audience rules (stations/gv1075-audience.json) on real headlines from Dec 30 2026, and that its news lists stay
separate from Z93's. js/app.js runs the same rules in hsFit(). Run after editing the file."""
import json
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

import audience
import curate_ticker as ct

HERE = Path(__file__).resolve().parent
CASES = json.loads((HERE / "station_audience_cases.json").read_text(encoding="utf-8"))
AUD = audience.load("gv1075")
NOW = datetime(2026, 12, 30, 12, tzinfo=timezone.utc)


def clusters(scope):
    return [{"title": c["text"], "link": "https://x.test/%d" % i, "at": NOW - timedelta(hours=2), "sources": ["AP"], "desc": "", "raw": []}
            for i, c in enumerate(CASES) if c["scope"] == scope]


class StationAudience(unittest.TestCase):
    def test_every_rule_loads(self):
        want = sum(len(json.loads((HERE.parent / "stations" / f"{n}-audience.json").read_text(encoding="utf-8"))["rules"]) for n in ("common", "gv1075"))
        self.assertEqual(len(AUD["rules"]), want)

    def test_cases(self):
        for c in CASES:
            with self.subTest(c["text"]):
                pts, why, drop = audience.fit(AUD, c["text"], "", c["scope"])
                self.assertEqual(((pts > 0) - (pts < 0), drop), (c["sign"], c["drop"]), (pts, why))

    def test_own_lists(self):
        local, national = clusters("local"), clusters("national")
        before = json.dumps([local, national], default=str)
        out = ct.curate_station_news(NOW, AUD, local, national)
        self.assertEqual(json.dumps([local, national], default=str), before)      # Z93 packs the same stories
        self.assertIn("Social Security", " ".join(x["title"] for x in out["national"]["picks"][:4]))
        self.assertNotIn("Pink Cadillac", json.dumps(out))
        self.assertNotIn("CSC", " ".join(x["title"] for x in out["local"]["picks"]))

    def test_more_lists(self):
        out = {"local": {"picks": [], "more": [], "pool": []}}
        raw = {"gossip": [{"title": c["text"], "src": "TMZ", "link": "", "at": NOW, "desc": ""} for c in CASES if c["scope"] == "gossip"]}
        ct.station_alt(out, raw, AUD, NOW)
        titles = [x["title"] for x in out["gossip"]["alt"]]
        self.assertTrue(titles[0].startswith("Harry Potter"), titles)
        self.assertFalse(any("Bikini" in t for t in titles))


if __name__ == "__main__":
    unittest.main()
