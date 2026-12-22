#!/usr/bin/env python3
"""build_thisday.py: one-time prebuilt This Day + birthdays database -> thisday.json (idea 9).
Source: Wikipedia "On this day" feed (free Wikimedia REST API, no key, no AI). Every entry is marked
"verified": false; Wikipedia is a starting point, so confirm before air. Radio-friendly filter: births of
entertainers/athletes born 1940+, events from Wikipedia's 'selected' list minus heavy items (killings,
bombings, massacres) which go to a separate 'heavy' list the app does not show.
  build_thisday.py --out thisday.json [--workers 4] [--only 11-20]"""
from __future__ import annotations
import argparse, json, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

UA = "Z93HotSheet/1.0 (one-time This Day build; https://trucetime-alt.github.io/z93-hot-sheet/)"
POP = re.compile(r"\b(singer|rapper|musician|songwriter|actor|actress|comedian|television|tv host|youtuber|model|"
                 r"basketball|football|baseball|hockey|tennis|golfer|wrestler|boxer|racing|skater|gymnast|dj|producer|director|band)\b", re.I)
HEAVY = re.compile(r"\b(kill|killing|killed|bomb|massacre|murder|shooting|terror|genocide|execut|assassinat|died|death|crash|war|attack|insurg|hostage|riot|hijack|explosion|disaster|earthquake|fire)\w*", re.I)

def get(md):
    url = f"https://api.wikimedia.org/feed/v1/wikipedia/en/onthisday/all/{md}"
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=30) as r:
                return json.load(r)
        except Exception as e:
            time.sleep(2 + 3 * i); err = e
    print(f"  ! {md}: {err}", file=sys.stderr); return None

def page(x):
    p = (x.get("pages") or [{}])[0]
    return ((p.get("content_urls") or {}).get("desktop") or {}).get("page", "")

def slim(md, d):
    if not d: return {"error": True}
    births = [b for b in d.get("births") or [] if (b.get("year") or 0) >= 1940 and POP.search(b.get("text", ""))]
    births.sort(key=lambda b: -(b.get("year") or 0))
    ev = d.get("selected") or d.get("events") or []
    light = [e for e in ev if not HEAVY.search(e.get("text", ""))]
    return {
        "births": [{"year": b.get("year"), "text": b.get("text"), "url": page(b), "verified": False} for b in births[:8]],
        "events": [{"year": e.get("year"), "text": e.get("text"), "url": page(e), "verified": False} for e in light[:6]],
        "heavy": len(ev) - len(light),
    }

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--only"); a = ap.parse_args()
    days = [a.only] if a.only else [(date(2024, 1, 1) + timedelta(n)).strftime("%m-%d") for n in range(366)]
    with ThreadPoolExecutor(a.workers) as ex:
        res = dict(zip(days, ex.map(lambda md: slim(md, get(md.replace("-", "/"))), days)))
    doc = {"version": 1, "source": "Wikipedia 'On this day' via api.wikimedia.org", "built": date.today().isoformat(),
           "note": "UNVERIFIED: pulled from Wikipedia, not checked by Hot Sheet. Confirm before air. Heavy events are counted, not stored.",
           "days": res}
    json.dump(doc, open(a.out, "w"), ensure_ascii=False, separators=(",", ":"))
    bad = [k for k, v in res.items() if v.get("error")]
    print(f"thisday: {len(res)} days, {len(bad)} failed {bad[:10]} -> {a.out}")

if __name__ == "__main__": main()
