#!/usr/bin/env python3
"""Checks the station artist matcher. Run: python3 tools/test_station_artists.py"""
import json
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import station_artists as sa  # noqa: E402


class Matcher(unittest.TestCase):
    def test_shared_cases(self):
        arts = sa.load("gv1075")
        self.assertGreater(len(arts), 100)
        for c in json.loads((HERE / "station_artist_cases.json").read_text(encoding="utf-8")):
            with self.subTest(c["text"]):
                self.assertEqual(sa.match(c["text"], arts, show=bool(c.get("show"))), c["want"])

    def test_missing_list_is_empty(self):
        self.assertEqual(sa.load("no-such-station"), [])


if __name__ == "__main__":
    unittest.main()
