#!/usr/bin/env python3
"""build_index.py: small searchable archive index of past sheets, clips and songs -> archive-index.json.
Bots read this instead of opening old sheets ("did we already do this?"). No AI, no network.
  build_index.py [--src /workspace/hot-sheet] [--clips-root /workspace/morning-rush/clips] [--days 60] --out archive-index.json
Row format (short keys to stay small): {"d": date, "k": "story|clip|song", "s": section, "t": title, "u": url}"""
from __future__ import annotations
import argparse, glob, html, json, os, re
from strip_private import is_private

def clean(s): return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", str(s or "")))).strip()
def dicts(v): return [x for x in v if isinstance(x, dict)] if isinstance(v, list) else []   # some sheets carry plain-text notes in these lists
SKIP = {"weather", "fb", "clips", "newsclips", "courtney", "_normalized"}
LINE = re.compile(r'^\s*(?:🎵\s*)?(?:SLOW JAM:\s*)?(.+?),\s*[“"](.+?)[”"]')

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--src", default="/workspace/hot-sheet")
    ap.add_argument("--clips-root", default="/workspace/morning-rush/clips"); ap.add_argument("--days", type=int, default=60)
    ap.add_argument("--out", required=True); a = ap.parse_args()
    files = sorted(glob.glob(os.path.join(a.src, "20??-??-??-hot-sheet.json")))[-a.days:]
    rows, seen = [], set()
    def add(d, k, s, t, u=""):
        t = clean(t)[:140]
        if not t: return
        key = (d, k, t.lower())
        if key in seen: return
        seen.add(key); r = {"d": d, "k": k, "s": s, "t": t}
        if u: r["u"] = u
        rows.append(r)
    for f in files:
        d = os.path.basename(f)[:10]
        try: sh = json.load(open(f))
        except Exception: continue
        for key, sec in sh.items():
            if key in SKIP or not isinstance(sec, dict) or is_private(key, sec): continue
            items = [i for i in sec.get("items") or [] if isinstance(i, dict) and i.get("title")]
            for it in items: add(d, "story", key, it["title"], it.get("article_url") or "")
            if not items and sec.get("content"): add(d, "story", key, clean(sec["content"].split("<br>")[0]))
            if key in ("vibe", "mood"):
                for ln in clean(sec.get("content", "").replace("<br>", "\n")).split("\n")[:1] + [l for l in sec.get("content", "").split("<br>") if "SLOW JAM" in l]:
                    m = LINE.match(clean(ln))
                    if m: add(d, "song", key, f"{m.group(2)} — {m.group(1)}")
        fl = sh.get("flash") or {}
        if fl.get("song"): add(d, "song", "flash", f"{fl['song']} — {fl.get('artist', '')}")
        for c in ((sh.get("clips") or {}).get("clips") or []) + ((sh.get("newsclips") or {}).get("clips") or []):
            if isinstance(c, dict): add(d, "clip", "clips", c.get("title") or c.get("file") or "", os.path.basename(str(c.get("file") or c.get("audio") or "")))
        cj = sh.get("courtney") if isinstance(sh.get("courtney"), dict) else {}
        for hw in dicts(cj.get("hollywood")): add(d, "story", "kuwc", hw.get("headline"), hw.get("article_url") or "")
        for sb in dicts(cj.get("songBattle")):
            for side in ("a", "b"):
                s = sb.get(side) if isinstance(sb.get(side), dict) else {}
                if s.get("title"): add(d, "song", "battle", f"{s['title']} — {s.get('artist', '')}")
    for day in sorted(glob.glob(os.path.join(a.clips_root, "20??-??-??")))[-a.days:]:
        d = os.path.basename(day)
        for f in sorted(os.listdir(day)):
            if f.lower().endswith(".mp3") and not any(r["k"] == "clip" and r.get("u") == f and r["d"] == d for r in rows):
                add(d, "clip", "folder", os.path.splitext(f)[0].replace("-", " "), f)
    rows.sort(key=lambda r: (r["d"], r["k"]), reverse=True)
    doc = {"version": 1, "days": len(files), "from": rows[-1]["d"] if rows else None, "to": rows[0]["d"] if rows else None, "rows": rows}
    json.dump(doc, open(a.out, "w"), ensure_ascii=False, separators=(",", ":"))
    print(f"archive-index: {len(rows)} rows from {len(files)} sheets -> {a.out} ({os.path.getsize(a.out)//1024} KB)")

if __name__ == "__main__": main()
