#!/usr/bin/env python3
"""Z93 (WJZQ) song log: what the station really played. No AI, nothing but the Python standard library.

  python3 songlog.py DIR            read the station's feed and add new plays to DIR/songs.json, DIR/songs.csv
  python3 songlog.py DIR FILE.xml   same, from a saved copy of the feed (for tests)

The feed only holds about the last hour, so run it at least every 30 minutes or plays are missed.
A feed error changes nothing and exits 1. `upTo` is the newest play already counted, so no play counts twice.
A song on this list aired on Z93. That does NOT make other versions of it clean.
"""
import csv, html, json, os, re, sys, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

NY = ZoneInfo("America/New_York")
FEED = "https://streamdb9web.securenetsystems.net/player_status_update/WJZQ_history.xml"
NOT_SONGS = re.compile(r"^(download the radio centre app|our community calendar|from the .+ studio|z93\s*(hits)?$|radio centre|"
                       r"listen live|commercial[- ]free|secret santa|93 minutes?|the new z93)\b", re.I)


def artist_name(s):
    t = html.unescape(s or "").strip()
    t = re.sub(r"\s*[\[(]\s*feat(?:uring)?\.?\s*:?\s*", " ft. ", t, flags=re.I)
    t = re.sub(r"^by\s+(?=[A-Z])", "", t).replace("]", " ").replace(")", " ")
    return re.sub(r"\s+", " ", t).strip(" -,;/")


def key(title, artist):
    def n(s):
        t = html.unescape(s or "").lower()
        t = re.sub(r"\s*[\[(]?\s*\b(featuring|feat|ft)\b.*$", "", t)
        t = re.sub(r"^by\s+", "", t).replace("&", " and ")
        return re.sub(r"[^a-z0-9?]+", " ", t).strip()
    return n(artist) + "|" + n(title)


def daytime(dt):
    """6 AM to 10 PM Eastern, when the FCC's daytime rules apply."""
    return 6 <= dt.hour < 22


def rows(blob):
    for s in ET.fromstring(blob).iter("song"):
        t = re.sub(r"\s+", " ", html.unescape(s.findtext("title") or "")).strip()
        a = artist_name(s.findtext("artist"))
        if not t or not a or NOT_SONGS.match(t):
            continue
        ts = datetime.strptime(s.findtext("programStartTS").strip(), "%d %b %Y %H:%M:%S")
        yield t, a, ts.replace(tzinfo=timezone.utc).astimezone(NY)


def add(log, t, a, dt, count=True):
    r = log["songs"].setdefault(key(t, a), {"title": t, "artist": a, "plays": 0, "last": "", "lastDay": ""})
    at = dt.isoformat(timespec="seconds")
    newer = lambda old: not old or datetime.fromisoformat(old) < dt
    if count:
        r["plays"] += 1
    if newer(r["last"]):
        r["last"] = at
    if daytime(dt) and newer(r["lastDay"]):
        r["lastDay"] = at
    return r


def save(d, log):
    log["songs"] = dict(sorted(log["songs"].items()))
    for name, write in (("songs.json", lambda f: json.dump(log, f, ensure_ascii=False, indent=0)), ("songs.csv", lambda f: to_csv(f, log))):
        p = os.path.join(d, name)
        with open(p + ".tmp", "w", encoding="utf-8-sig" if name.endswith("csv") else "utf-8", newline="") as f:
            write(f)
        os.replace(p + ".tmp", p)


def to_csv(f, log):
    w = csv.writer(f)
    w.writerow(["Title", "Artist", "Last played (ET)", "Last daytime play seen (6 AM-10 PM ET)", "Plays seen", "Where it came from", "Check first"])
    nice = lambda s: datetime.fromisoformat(s).strftime("%Y-%m-%d %H:%M") if s else ""
    for r in sorted(log["songs"].values(), key=lambda r: (r["artist"].lower(), r["title"].lower())):
        w.writerow([r["title"], r["artist"], nice(r["last"]), nice(r["lastDay"]), r["plays"], "Z93 player feed",
                    "; ".join(x for x in ("" if r["lastDay"] else "only seen overnight", "name is garbled in the feed" if "?" in r["artist"] else "") if x)])


def main(d, src=None):
    p = os.path.join(d, "songs.json")
    log = json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {"upTo": "", "songs": {}}
    try:
        blob = open(src, "rb").read() if src else urllib.request.urlopen(urllib.request.Request(FEED, headers={"User-Agent": "song-log/1.0"}), timeout=20).read()
        got = sorted(rows(blob), key=lambda r: r[2])
    except Exception as e:
        print("feed not read, nothing changed:", type(e).__name__, e, file=sys.stderr)
        return 1
    up = datetime.fromisoformat(log["upTo"]) if log["upTo"] else None
    fresh = [r for r in got if not up or r[2] > up]
    before = len(log["songs"])
    for r in fresh:
        add(log, *r)
    if fresh:
        log["upTo"] = fresh[-1][2].isoformat(timespec="seconds")
        save(d, log)
    print(f"{len(fresh)} new plays, {len(log['songs']) - before} new songs, {len(log['songs'])} songs in all")
    return 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:3]))
