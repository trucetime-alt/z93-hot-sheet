#!/usr/bin/env python3
"""Checks the repeat guard in normalize_sheet.py. Run: python3 tools/test_repeats.py"""
import copy
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import unittest

TOOLS = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, TOOLS)
import normalize_sheet as N  # noqa: E402

PLOW = ("County plow crews start overnight shifts Sunday as eight inches of lake effect snow moves in, "
        "and the road commission wants cars off residential streets by midnight.")
FISH = ("Researchers counted a record number of whitefish near the river mouth this fall, a sign that "
        "years of habitat work around the bay could finally be paying off.")
SHOP = ("Downtown stores stay open until nine tonight with free wrapping, cocoa on Front Street and "
        "a drawing for gift cards at every register through closing time.")


def item(i, title, text, url=""):
    return {"id": f"x-{i}", "title": title, "body": f"{title}<br>• {text}", "article_url": url}


def section(*items, **extra):
    return {"title": "T", "content": "<br><br>".join(i["body"] for i in items), "items": list(items), **extra}


def run(sheet, *earlier):
    """Normalize a sheet the way publishing does. Returns (sheet, log, second-run bytes match)."""
    with tempfile.TemporaryDirectory() as d:
        for n, doc in enumerate(earlier):
            with open(os.path.join(d, f"2026-03-0{n + 2}-hot-sheet.json"), "w") as f:
                json.dump(doc, f)
        p = os.path.join(d, "2026-03-06-hot-sheet.json")
        with open(p, "w") as f:
            json.dump(sheet, f)
        cmd = [sys.executable, os.path.join(TOOLS, "normalize_sheet.py"), p, "--no-audio", "--clips-root", d]
        log = subprocess.run(cmd, check=True, capture_output=True, text=True).stdout
        first = pathlib.Path(p).read_bytes()
        subprocess.run(cmd, check=True, capture_output=True)
        return json.loads(first), log, pathlib.Path(p).read_bytes() == first


class Repeats(unittest.TestCase):
    def test_same_story_in_two_sections_is_kept_once(self):
        doc, _log, stable = run({"buzz": section(item(1, "PLOWS ROLL SUNDAY NIGHT", PLOW), item(2, "WHITEFISH ARE BACK", FISH)),
                                 "lifestyle": section(item(3, "SNOW IS COMING, MOVE THE CAR", PLOW), item(4, "LATE SHOPPING TONIGHT", SHOP))})
        self.assertEqual([i["id"] for i in doc["buzz"]["items"]], ["x-1", "x-2"])
        self.assertEqual([i["id"] for i in doc["lifestyle"]["items"]], ["x-4"])
        self.assertNotIn("plow crews", doc["lifestyle"]["content"])
        self.assertTrue(doc["lifestyle"]["content"].startswith("LATE SHOPPING"))
        self.assertEqual(len(doc["_normalized"]["repeats"]), 1)
        self.assertTrue(stable, "second run changed the file")

    def test_backup_story_already_on_the_sheet_is_dropped(self):
        doc, _log, _ = run({"buzz": section(item(1, "PLOWS ROLL SUNDAY NIGHT", PLOW), localBench=[item(2, "PLOWS ROLL ON SUNDAY NIGHT", PLOW), item(3, "WHITEFISH ARE BACK", FISH)])})
        self.assertEqual([i["id"] for i in doc["buzz"]["localBench"]], ["x-3"])

    def test_story_from_an_earlier_sheet_is_cut_but_an_update_stays(self):
        old = {"buzz": section(item(1, "PLOWS ROLL SUNDAY NIGHT", PLOW, "https://a.com/plow"), item(2, "WHITEFISH ARE BACK", FISH, "https://a.com/fish"))}
        update = "The whitefish count is now confirmed by the state, which will hold a public meeting Thursday about opening a short spring season for anglers."
        doc, _log, _ = run({"buzz": section(item(5, "PLOWS ROLL SUNDAY NIGHT", PLOW, "https://a.com/plow"),
                                            item(6, "WHITEFISH SEASON COULD OPEN", update, "https://a.com/fish"))}, old)
        self.assertEqual([i["id"] for i in doc["buzz"]["items"]], ["x-6"])

    def test_a_section_is_never_emptied(self):
        same = section(item(1, "PLOWS ROLL SUNDAY NIGHT", PLOW))
        doc, log, _ = run({"buzz": same, "cross": copy.deepcopy(same)})
        self.assertEqual(len(doc["cross"]["items"]), 1)
        self.assertIn("POSSIBLE REPEAT, left in: cross", log)

    def test_repeats_on_purpose_are_left_alone(self):
        ev = section(item(1, "LATE SHOPPING TONIGHT", SHOP, "https://a.com/shop"), item(2, "TREE LIGHTING SATURDAY", FISH, "https://a.com/shop"))
        doc, _log, _ = run({"buzz": section(item(3, "LATE SHOPPING TONIGHT", SHOP), item(4, "PLOWS ROLL SUNDAY NIGHT", PLOW)),
                            "events": ev, "promo-x": section(item(5, "LATE SHOPPING TONIGHT", SHOP))}, {"events": ev})
        self.assertEqual([len(doc[k]["items"]) for k in ("buzz", "events", "promo-x")], [2, 2, 1])

    def test_different_youtube_videos_are_different_links(self):
        a, b = (N.norm_url(f"https://www.youtube.com/watch?v={v}&t=9") for v in ("AAA-1", "BBB_2"))
        self.assertNotEqual(a, b)
        self.assertEqual(a, N.norm_url("https://youtu.be/AAA-1"))


if __name__ == "__main__":
    unittest.main()
