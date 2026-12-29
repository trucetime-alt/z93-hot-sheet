#!/usr/bin/env python3
"""Tests for strip_private.py. Run: python3 tools/test_strip_private.py"""
import json, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import strip_private as sp

PRIV = {'id': 'x', 'title': "AJ's Personal Bit", 'content': 'secret'}


class Strip(unittest.TestCase):
    def check(self, sheet, left):
        for kw in ({}, {'indent': 1}, {'separators': (',', ':')}):
            text = json.dumps(sheet, **kw)
            new, gone = sp.strip_sheet(text)
            self.assertEqual(json.loads(new), {k: sheet[k] for k in left})
            self.assertEqual(new, json.dumps({k: sheet[k] for k in left}, **kw))
            self.assertEqual(gone, len(sheet) - len(left))
            self.assertEqual(sp.strip_sheet(new), (new, 0))

    def test_first_middle_last_only(self):
        ok = {'title': 'Daily Buzz', 'content': 'a "quoted" }, bit'}
        self.check({'ajs-bits': {'content': 'secret'}, 'buzz': ok, 'mood': ok}, ['buzz', 'mood'])
        self.check({'buzz': ok, 'bit-roof': PRIV, 'aj-own-bits': {}, 'mood': ok}, ['buzz', 'mood'])
        self.check({'buzz': ok, 'ajs-bits': PRIV}, ['buzz'])
        self.check({'ajs-bits': PRIV}, [])

    def test_other_bits_stay(self):
        self.check({'bit-trivia': {'title': 'Trivia'}, 'officeschool': {'title': 'Office & School Bits'}}, ['bit-trivia', 'officeschool'])

    def test_index(self):
        rows = [{'d': 'a', 's': 'ajs-bits', 't': 'x'}, {'d': 'a', 's': 'bit-roof', 't': "AJ'S PERSONAL BIT: y"}, {'d': 'a', 's': 'buzz', 't': 'z'}]
        new, gone = sp.strip_index(json.dumps({'rows': rows}))
        self.assertEqual((json.loads(new)['rows'], gone), (rows[2:], 2))


if __name__ == '__main__':
    unittest.main()
