#!/usr/bin/env python3
"""Append Z93 (WJZQ) recently-played tracks to played.json.

Fetches the official SecureNet now-playing and history XMLs, keeps only
rows that have an artist (drops liners and promos), converts timestamps
to America/New_York, and merges into a rolling 60-day log keyed by
normalized artist + title.

Idempotent and cheap: the same play (same song + timestamp) is counted
once. Network or parse errors leave the existing file alone and exit 0.

  python3 /workspace/hot-sheet/tools/z93_played.py
"""
from __future__ import annotations

import html
import json
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from xml.etree import ElementTree as ET

try:
    from zoneinfo import ZoneInfo
    TZ = ZoneInfo("America/New_York")
except Exception:  # pragma: no cover
    TZ = timezone(timedelta(hours=-5))

SRC = Path(__file__).resolve().parent.parent
OUT = SRC / "played.json"
SONGS = SRC / "songs.json"
WINDOW_DAYS = 60
UA = ("Mozilla/5.0 (compatible; Z93HotSheet/1.0; "
      "+https://trucetime-alt.github.io/z93-hot-sheet/)")
CURRENT_URL = "https://streamdb9web.securenetsystems.net/player_status_update/WJZQ.xml"
HISTORY_URL = "https://streamdb9web.securenetsystems.net/player_status_update/WJZQ_history.xml"
TIMEOUT = 12

# Imaging / promo titles seen with an empty artist, plus a few that might
# sneak through if the encoder fills a bogus artist.
PROMO_RE = re.compile(
    r"^(download the radio centre app|from the .+ studio|z93\s*(hits)?$|"
    r"radio centre|listen live|commercial[- ]free|secret santa|"
    r"93 minutes?|the new z93)\b",
    re.I,
)


def norm(s: str) -> str:
    t = html.unescape(str(s or "")).lower()
    t = re.sub(r"\b(featuring|feat\.?|ft\.?)\b", " ft ", t)
    t = re.sub(r"[\[(]\s*ft\s+.*?[\])]", " ", t)
    t = re.sub(r"\s+ft\s+.*$", " ", t)
    t = re.sub(r"&amp;", "and", t)
    t = t.replace("&", " and ")
    t = re.sub(r"[^a-z0-9]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def clean_artist(s: str) -> str:
    t = html.unescape(str(s or "")).strip()
    t = re.sub(r"\s*\[Feat(?:uring)?\s*:?\s*", " ft. ", t, flags=re.I)
    t = re.sub(r"\s*\(\s*Feat(?:uring)?\s*:?\s*", " ft. ", t, flags=re.I)
    t = t.replace("]", " ").replace(")", " ")
    t = re.sub(r"\s+", " ", t).strip(" -–,;/")
    return t


def clean_title(s: str) -> str:
    t = html.unescape(str(s or "")).strip()
    t = re.sub(r"\s+", " ", t).strip(" -–,;/")
    return t


def play_key(title: str, artist: str) -> str:
    return f"{norm(artist)}|{norm(title)}"


def parse_ts(raw: str):
    """SecureNet programStartTS is UTC, e.g. '17 Nov 2026 23:57:09'."""
    t = (raw or "").strip()
    if not t:
        return None
    for fmt in ("%d %b %Y %H:%M:%S", "%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%dT%H:%M:%S",
                "%a, %d %b %Y %H:%M:%S %Z", "%a, %d %b %Y %H:%M:%S GMT"):
        try:
            dt = datetime.strptime(t, fmt)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(TZ)
        except ValueError:
            continue
    return None


def iso_et(dt: datetime) -> str:
    return dt.astimezone(TZ).isoformat(timespec="seconds")


def fetch(url: str) -> bytes | None:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/xml,text/xml,*/*"})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            if getattr(r, "status", 200) and r.status >= 400:
                return None
            return r.read() or None
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError):
        return None


def rows_from_xml(blob: bytes) -> list[dict]:
    out = []
    try:
        root = ET.fromstring(blob)
    except ET.ParseError:
        return out
    nodes = list(root.findall("song"))
    if not nodes and (root.find("title") is not None or root.find("artist") is not None):
        nodes = [root]
    for n in nodes:
        title = clean_title(n.findtext("title") or "")
        artist = clean_artist(n.findtext("artist") or "")
        if not artist or not title or PROMO_RE.match(title):
            continue
        dt = parse_ts(n.findtext("programStartTS") or "")
        if not dt:
            continue
        out.append({
            "title": title,
            "artist": artist,
            "at": iso_et(dt),
            "key": play_key(title, artist),
        })
    return out


def load_json(path: Path, default):
    try:
        return json.loads(path.read_text())
    except Exception:
        return default


def pool_keys():
    keys = set()
    songs = load_json(SONGS, {})
    for arr in (songs.get("pools") or {}).values():
        for s in arr or []:
            if isinstance(s, dict) and (s.get("title") or s.get("artist")):
                keys.add(play_key(s.get("title") or "", s.get("artist") or ""))
    return keys


def slug(title: str, artist: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", f"{title} {artist}".lower()).strip("-")
    return ("z93-" + (base or "track"))[:80]


def merge(existing: dict, rows: list[dict], now: datetime) -> dict:
    cut = iso_et(now - timedelta(days=WINDOW_DAYS))
    songs = dict((existing or {}).get("songs") or {})
    for row in rows:
        k = row["key"]
        rec = songs.get(k) or {
            "key": k,
            "title": row["title"],
            "artist": row["artist"],
            "plays_at": [],
        }
        # Prefer the longer/cleaner display names we already stored,
        # but keep the latest spelling if the record is new.
        if not rec.get("title"):
            rec["title"] = row["title"]
        if not rec.get("artist"):
            rec["artist"] = row["artist"]
        plays = list(rec.get("plays_at") or [])
        if row["at"] not in plays:
            plays.append(row["at"])
        rec["plays_at"] = plays
        songs[k] = rec

    kept = {}
    for k, rec in songs.items():
        plays = sorted({p for p in (rec.get("plays_at") or []) if isinstance(p, str) and p >= cut})
        if not plays:
            continue
        rec["plays_at"] = plays
        rec["plays"] = len(plays)
        rec["last_played_et"] = plays[-1]
        rec["title"] = rec.get("title") or ""
        rec["artist"] = rec.get("artist") or ""
        rec["key"] = k
        kept[k] = rec

    known = pool_keys()
    candidates = []
    seen_c = set()
    for rec in sorted(kept.values(), key=lambda r: r["last_played_et"], reverse=True):
        k = rec["key"]
        if k in known or k in seen_c:
            continue
        seen_c.add(k)
        candidates.append({
            "id": slug(rec["title"], rec["artist"]),
            "title": rec["title"],
            "artist": rec["artist"],
            "sourceName": "Z93 rotation",
            "source": "z93-rotation",
            "last_played_et": rec["last_played_et"],
        })

    return {
        "updated": iso_et(now),
        "source": "securenetsystems WJZQ",
        "window_days": WINDOW_DAYS,
        "songs": kept,
        "candidates": candidates,
    }


def atomic_write(path: Path, data: dict) -> None:
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    tmp.replace(path)


def main() -> int:
    now = datetime.now(TZ)
    cur = fetch(CURRENT_URL)
    hist = fetch(HISTORY_URL)
    if cur is None and hist is None:
        print("z93_played: network error (kept existing log)", file=sys.stderr)
        return 0
    rows = []
    if hist:
        rows.extend(rows_from_xml(hist))
    if cur:
        rows.extend(rows_from_xml(cur))
    if not rows and not OUT.exists():
        print("z93_played: no song rows yet")
        return 0
    existing = load_json(OUT, {}) if OUT.exists() else {}
    data = merge(existing, rows, now)
    atomic_write(OUT, data)
    n = len(data["songs"])
    plays = sum(s.get("plays") or 0 for s in data["songs"].values())
    cands = len(data.get("candidates") or [])
    print(f"z93_played: {n} songs ({plays} plays, {cands} rotation candidates)")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:
        # Stay quiet-ish and never fail the ticker routine.
        print(f"z93_played: {e.__class__.__name__} (exit 0)", file=sys.stderr)
        sys.exit(0)
