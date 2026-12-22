#!/usr/bin/env python3
"""build_song_db.py: song-db.json from songs.json pools + every song named on past sheets
(Vibe Check slow jam, Mood Boost, Flashback) + an optional song-queue.json export from the app.
Fields per song: id, artist, title, year, chart_peak, background, album, art, source, used[] (dates).
No AI, no network.   build_song_db.py [--src /workspace/hot-sheet] [--queue song-queue.json] --out song-db.json"""
from __future__ import annotations
import argparse, glob, html, json, os, re

def norm(t): return re.sub(r"[^a-z0-9]+", " ", str(t or "").lower()).strip()
def sid(t, a): return re.sub(r"\s+", "-", norm(t))[:40] + "-" + re.sub(r"\s+", "-", norm(a))[:30]
def clean(s): return html.unescape(re.sub(r"<[^>]+>", " ", str(s or ""))).strip()
def peak(charts):
    best = None
    for c in charts or []:
        m = re.search(r"Hot 100[^0-9]*No\.\s*(\d+)", str(c))
        if m: best = min(best or 999, int(m.group(1)))
    return f"Billboard Hot 100 No. {best}" if best else (str(charts[0]) if charts else "")

LINE = re.compile(r'^\s*(?:🎵\s*)?(?:SLOW JAM:\s*)?(.+?),\s*[“"](.+?)[”"]\s*(?:\((\d{4})\))?')

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--src", default="/workspace/hot-sheet")
    ap.add_argument("--queue"); ap.add_argument("--out", required=True); a = ap.parse_args()
    db = {}
    def add(title, artist, **kw):
        if not title or not artist: return
        k = (norm(title), norm(artist)); cur = db.get(k)
        if not cur:
            cur = db[k] = {"id": sid(title, artist), "artist": artist.strip(), "title": title.strip(), "year": None,
                           "chart_peak": "", "background": "", "used": []}
        for f, v in kw.items():
            if f == "used":
                if v and v not in cur["used"]: cur["used"].append(v)
            elif v and not cur.get(f): cur[f] = v
    try: pools = json.load(open(os.path.join(a.src, "songs.json")))["pools"]
    except Exception: pools = {}
    for pool, lst in pools.items():
        for s in lst:
            add(s.get("title"), s.get("artist"), year=s.get("year"), chart_peak=peak(s.get("charts")),
                background=(s.get("story") or s.get("about") or "")[:400], source=s.get("source") or "", pool=pool)
    for f in sorted(glob.glob(os.path.join(a.src, "20??-??-??-hot-sheet.json"))):
        d = os.path.basename(f)[:10]
        try: sh = json.load(open(f))
        except Exception: continue
        fl = sh.get("flash") or {}
        if fl.get("song") and fl.get("artist"):
            yr = re.sub(r"\D", "", str(fl.get("single_year") or ""))[:4]
            add(fl["song"], fl["artist"], year=int(yr) if yr else None, chart_peak=peak(fl.get("chart_records") if isinstance(fl.get("chart_records"), list) else [fl.get("chart_records")] if fl.get("chart_records") else []),
                background=clean(fl.get("song_story"))[:400], used=d)
        for key in ("vibe", "mood"):
            lines = clean((sh.get(key) or {}).get("content", "").replace("<br>", "\n")).split("\n")
            pick = next((l for l in lines if "SLOW JAM" in l or "🎵" in l), lines[0] if lines else "") if key == "vibe" else (lines[0] if lines else "")
            m = LINE.match(pick or "")
            if m: add(m.group(2), m.group(1), year=int(m.group(3)) if m.group(3) else None, used=d)
    if a.queue and os.path.isfile(a.queue):
        for q in json.load(open(a.queue)):
            add(q.get("title"), q.get("artist"), year=q.get("year"), album=q.get("album"), art=q.get("art"), needs_background=True)
    songs = sorted(db.values(), key=lambda s: (s["artist"].lower(), s["title"].lower()))
    json.dump({"version": 1, "note": "Built by next/tools/build_song_db.py from songs.json + past sheets (+ app queue). background is filled by Hot Sheet's 4 AM pass for songs with needs_background.", "count": len(songs), "songs": songs},
              open(a.out, "w"), ensure_ascii=False, indent=0)
    print(f"song-db: {len(songs)} songs -> {a.out}")

if __name__ == "__main__": main()
