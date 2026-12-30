#!/usr/bin/env python3
"""The older artists a sister station plays (stations/<id>-artists.json) and the matcher for headlines and show titles.

js/app.js has the same rules in hsArtistHits(). Change both together; tools/test_station_artists.py holds the shared cases
(tools/station_artist_cases.json).
"""
from __future__ import annotations
import json
import re
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
ROLES = r"(?:front(?:man|woman)|singers?|vocalists?|guitarists?|drummers?|bassists?|keyboardists?|co-?founders?|founders?|bandmates?|rockers?)"
MUSIC = r"(?:tours?|concerts?|albums?|reunion|setlist|residency|biopic|catalog|tribute|experience)"
TRIBUTE = r"(?:tribute(?: night)?|salute|music|songs|best|members?|" + ROLES + r")"


def _fold(s: str) -> str:
    s = (s or "").replace("\u2019", "'").replace("\u2018", "'").replace("&amp;", "&")
    return re.sub(r"\s+", " ", re.sub(r"\s*&\s*", " and ", s)).strip()


def _bare(s: str) -> str:
    return re.sub(r"^the ", "", s, flags=re.I)


def load(station: str = "gv1075") -> list[dict]:
    """[] when the list is missing or unreadable, so callers just skip the station."""
    try:
        rows = json.loads((REPO / "stations" / f"{station}-artists.json").read_text(encoding="utf-8"))["artists"]
    except Exception:
        return []
    out = []
    for r in rows:
        name, strict = _fold(r["name"]), int(r.get("strict") or 0)
        free = [_fold(x) for x in r.get("also") or []] + ([] if strict else [name])
        e = {"name": r["name"], "tours": bool(r.get("tours")), "strict": strict,
             "free": re.compile(r"(?<![\w'])(?:" + "|".join(re.escape(x) for x in free) + r")(?!\w)", re.I) if free else None}
        if strict:
            b = re.escape(name if strict == 1 and name.startswith("The ") else _bare(name))
            after = ROLES if strict == 2 else f"(?:{ROLES}|{MUSIC})"
            # the name keeps its capitals (or the headline is all caps); the words around it can be any case
            n = f"(?:{b}|{b.upper()})" if not b.startswith("The") else f"(?:[Tt]he {re.escape(_bare(name))}|{b.upper()})"
            the = "(?i:the )" if b.startswith("The") else "(?i:the )?"      # "Singer Who Toured" is not The Who
            e["near"] = re.compile(rf"(?<![\w']){n}(?:'s|')? (?i:{after})\b|\b(?i:{ROLES}|tribute) (?i:(?:of|to|for) )?{the}{re.escape(_bare(name))}(?!\w)")
            e["show"] = re.compile(rf"^(?:the )?{re.escape(_bare(name))}(?:$|\s*[:(,|\u2013\u2014-]| (?:{MUSIC}|live|with)\b)"
                                   rf"|\b{TRIBUTE} (?:(?:of|to|from) )?(?:the )?{re.escape(_bare(name))}(?!\w)", re.I)
        out.append(e)
    return out


def match(text: str, artists: list[dict], show: bool = False) -> list[str]:
    """Names from the list found in a headline (show=False) or a concert title (show=True), in order of appearance."""
    t = _fold(text)
    hits = []
    for a in artists:
        found = [m.start() for rx in (a["free"], a.get("near"), a.get("show") if show else None) if rx for m in [rx.search(t)] if m]
        if found:
            hits.append((min(found), a["name"]))
    return [n for _, n in sorted(hits)]
