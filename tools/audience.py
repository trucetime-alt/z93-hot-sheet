#!/usr/bin/env python3
"""Does a story fit a station's listeners? Rules live in stations/<id>-audience.json, one file per station.

stations/common-audience.json holds the rules every station shares (the Cadillac car vs the city, obituaries, game listing
pages, crime detail). load() puts them in front of the station's own.

A rule: {"id", "label", "match": regex, "points": +/-n}, and optionally
  "scope":  ["local", "national", "music", "gossip"]   only these lists (default: all)
  "where":  "all"      also read the summary (default: the headline only, because feed summaries mix in other stories)
  "unless": regex      skip the rule when this also matches
  "drop":   "picks"    never a Show pick, unless many outlets are running it; still under More headlines
            "always"   never a Show pick, however big
            "all"      off the sheet
Nothing here reads globals or the network. A missing or broken file means no rules, so the lists come out as before.
"""
from __future__ import annotations
import json
import re
import sys
from datetime import date, timedelta
from pathlib import Path

STATIONS = Path(__file__).resolve().parent.parent / "stations"
DROPS = {"": 0, "picks": 1, "always": 2, "all": 3}
MAX_BONUS = 45          # several matching topics can't outrank a story lots of outlets are running


def _read(name: str) -> dict:
    try:
        doc = json.loads((STATIONS / f"{name}-audience.json").read_text(encoding="utf-8"))
        return doc if isinstance(doc, dict) else {}
    except FileNotFoundError:
        return {}
    except Exception as e:
        print(f"  ! audience {name}: {type(e).__name__}: {e}", file=sys.stderr)
        return {}


def load(station: str) -> dict:
    """The station's file with the shared rules in front, regexes ready. {} when the station has no file."""
    aud = _read(station)
    if not aud:
        return {}
    rules = []
    for r in (_read("common").get("rules") or []) + (aud.get("rules") or []):
        try:
            if r.get("drop", "") not in DROPS:
                raise ValueError(f"unknown drop {r['drop']!r}")
            rules.append(dict(r, _rx=re.compile(r["match"], re.I), _un=re.compile(r["unless"], re.I) if r.get("unless") else None))
        except Exception as e:      # one bad rule must not take the others down
            print(f"  ! audience {station}: rule {r.get('id')}: {e}", file=sys.stderr)
    return dict(aud, rules=rules)


def fit(aud: dict, title: str, desc: str = "", scope: str = "") -> tuple[float, list[str], str]:
    """(points, reasons, drop). drop is '' (fine), 'picks', 'always' or 'all'; the strictest matching rule wins."""
    up = down = 0.0
    why, drop = [], ""
    title = (title or "").replace("\u2019", "'").replace("\u2018", "'")
    both = title + " " + (desc or "").replace("\u2019", "'").replace("\u2018", "'")
    for r in (aud or {}).get("rules") or []:
        if scope and r.get("scope") and scope not in r["scope"]:
            continue
        text = both if r.get("where") == "all" else title
        if not r["_rx"].search(text) or (r["_un"] and r["_un"].search(text)):
            continue
        p = float(r.get("points") or 0)
        up, down = up + max(p, 0), down + min(p, 0)
        why.append(r.get("label") or r.get("id") or "audience")
        if DROPS[r.get("drop", "")] > DROPS[drop]:
            drop = r["drop"]
    return min(up, MAX_BONUS) + down, why, drop


def contest_acts(giveaways: dict, today: date) -> list[str]:
    """Artists whose tickets the station is giving away now or has given away for a show still to come (giveaways.json)."""
    def day(s):
        try:
            return date.fromisoformat(s or "")
        except ValueError:
            return None
    out = []
    for g in (giveaways or {}).get("giveaways") or []:
        if not g.get("active") or g.get("archived") or not re.search(r"\bticket", g.get("name") or "", re.I):
            continue
        start, end = day(g.get("start")), day(g.get("end"))
        if not start or not end or not g.get("short"):
            continue
        last = day(g.get("event")) or end + timedelta(days=240)      # show date not announced yet
        if start - timedelta(days=7) <= today <= last:
            out.append(g["short"])
    return out
