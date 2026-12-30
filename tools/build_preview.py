#!/usr/bin/env python3
"""build_preview.py: "tomorrow preview" (idea 7) from schedules and data only, no research, no AI.
Reads guests.json, giveaways.json, sponsors.json, schedules.json, days.json, countdowns.json (from --src),
station.json + thisday.json (from --next). Writes tomorrow-preview.json for the next show day after --date.
The app shows it from 5 PM ET. Run it in the publish step (cheap) or at 5 PM.
  build_preview.py [--date 2026-11-19] [--src /workspace/hot-sheet] [--next /workspace/hot-sheet/next] --out tomorrow-preview.json"""
from __future__ import annotations
import argparse, json, os, re
from datetime import date, datetime, timedelta

# Same list as CLOCK_OFF in js/app.js: segments Truce took off the show clock.
CLOCK_OFF = re.compile(r"^(?:verse reverse|old vs\.? new)$|\(on hold\)", re.I)

def jl(p, d=None):
    try: return json.load(open(p))
    except Exception: return d

def thanksgiving(y):
    d = date(y, 11, 1); d += timedelta((3 - d.weekday()) % 7); return d + timedelta(21)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--date"); ap.add_argument("--src", default="/workspace/hot-sheet")
    ap.add_argument("--next", default="/workspace/hot-sheet/next"); ap.add_argument("--out", required=True); a = ap.parse_args()
    today = date.fromisoformat(a.date) if a.date else datetime.now().date()
    sp = jl(os.path.join(a.src, "sponsors.json"), {}) or {}
    show_days = sp.get("showDays") or [1, 2, 3, 4, 5]
    off = {f"{y}-01-01" for y in (today.year, today.year + 1)} | {f"{y}-12-25" for y in (today.year, today.year + 1)} | {thanksgiving(today.year).isoformat()}
    d = today + timedelta(1)
    while ((d.isoweekday() % 7) not in show_days) or d.isoformat() in off:
        d += timedelta(1)
    ds, dow = d.isoformat(), d.isoweekday() % 7
    items = []
    def add(kind, title, time="", host="", note="", src=""):
        items.append({k: v for k, v in {"kind": kind, "time": time, "host": host, "title": title, "note": note, "src": src}.items() if v})
    st = jl(os.path.join(a.next, "station.json"), {}) or {}
    for host, clock in (st.get("clocks") or {}).items():
        for c in clock:
            if c.get("days") and dow not in c["days"]: continue
            if CLOCK_OFF.search(str(c.get("title", "")).strip()): continue
            add("clock", c["title"], c.get("at", ""), host, src="station.json")
    # Bits with their own question files (same rules as hsCarpoolShow and hsLostShow in js/app.js)
    bits = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "stations")
    cp, lf = jl(os.path.join(bits, "carpool.json"), {}) or {}, jl(os.path.join(bits, "lostfound.json"), {}) or {}
    if str(cp.get("prize", "")).strip() and ds >= cp.get("start", "9999") and 1 <= dow <= 5: add("clock", "Carpool Showdown", cp.get("at", ""), "truce", src="carpool.json")
    if lf.get("on") and ds >= lf.get("start", "9999") and dow == lf.get("day"): add("clock", "Northern Michigan Lost and Found", lf.get("at", ""), "truce", src="lostfound.json")
    for g in (jl(os.path.join(a.src, "guests.json"), {}) or {}).get("guests", []):
        if g.get("date") == ds and g.get("active", True):
            add("guest", f"In-studio guest: {g.get('name')}", g.get("time", ""), "truce", g.get("role", ""), "guests.json")
    for g in (jl(os.path.join(a.src, "giveaways.json"), {}) or {}).get("giveaways", []):
        if not g.get("active", True): continue
        if g.get("start", "9999") <= ds <= g.get("end", "0000"):
            add("giveaway", f"{g.get('name')}: listening appointments {', '.join(g.get('activationTimes') or [])}", note=g.get("prize", ""), src="giveaways.json")
        if g.get("announce") == ds: add("giveaway", g.get("announceText") or f"Announce {g.get('name')} winners", src="giveaways.json")
    for s in sp.get("sponsors", []):
        if s.get("active") is False or (s.get("days") and dow not in s["days"]): continue
        add("sponsor", f"{s.get('icon', '')} {s.get('name')} read".strip(), host=",".join(s.get("shifts") or []), note=s.get("read", "")[:160], src="sponsors.json")
    for s in (jl(os.path.join(a.src, "schedules.json"), {}) or {}).get("segments", []):
        if dow in (s.get("days") or []):
            add("segment", s.get("title", ""), s.get("time", ""), s.get("shift", ""), s.get("presentedBy", ""), "schedules.json")
    for o in ((jl(os.path.join(a.src, "days.json"), {}) or {}).get("dates") or {}).get(ds, []) or []:
        add("day", o.get("name") or o.get("title") or str(o), note=(o.get("blurb") or "")[:160] if isinstance(o, dict) else "", src="days.json")
    for c in (jl(os.path.join(a.src, "countdowns.json"), {}) or {}).get("countdowns", []):
        try: left = (date.fromisoformat(str(c.get("when", ""))[:10]) - d).days
        except ValueError: continue
        if 0 <= left <= 30: add("countdown", f"{c.get('emoji', '')} {c.get('name')}: {left} days".strip(), src="countdowns.json")
    td = ((jl(os.path.join(a.next, "thisday.json"), {}) or {}).get("days") or {}).get(ds[5:]) or {}
    for b in (td.get("births") or [])[:3]: add("birthday", f"{b['text']} ({b['year']})", note="unverified (Wikipedia)", src=b.get("url", ""))
    for e in (td.get("events") or [])[:2]: add("thisday", f"{e['year']}: {e['text']}", note="unverified (Wikipedia)", src=e.get("url", ""))
    add("flashback", "9AM Flashback slot: Hot Sheet picks the song at 4 AM", "09:00", "truce")
    doc = {"version": 1, "for": ds, "built_from": today.isoformat(), "note": "Built from schedules and data files only; no research.", "items": items}
    json.dump(doc, open(a.out, "w"), ensure_ascii=False, indent=1)
    print(f"tomorrow preview for {ds}: {len(items)} items -> {a.out}")

if __name__ == "__main__": main()
