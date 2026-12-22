#!/usr/bin/env python3
"""build_audio_zip.py: one ZIP of a day's clips for the board / playout ("Download today's audio").
Writes SITE/audio/YYYY-MM-DD-z93-audio.zip (stored, not recompressed: MP3s don't shrink) and keeps
only the newest --keep zips (default 7). Only files the day's sheet references (clips/newsclips/courtney)
are zipped when the sheet exists; otherwise every MP3 in the clips folder.
  build_audio_zip.py --site /workspace/hot-sheet/_site [--date 2026-11-19] [--src /workspace/hot-sheet]
                     [--clips-root /workspace/morning-rush/clips] [--keep 7]"""
from __future__ import annotations
import argparse, glob, json, os, re, zipfile
from datetime import datetime

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--site", required=True); ap.add_argument("--date")
    ap.add_argument("--src", default="/workspace/hot-sheet"); ap.add_argument("--clips-root", default="/workspace/morning-rush/clips")
    ap.add_argument("--keep", type=int, default=7); a = ap.parse_args()
    date = a.date or datetime.now().strftime("%Y-%m-%d")
    day = os.path.join(a.clips_root, date)
    if not os.path.isdir(day):
        print(f"audio zip: no clips folder for {date}; skipped"); return 0
    names = sorted(f for f in os.listdir(day) if re.search(r"\.(mp3|m4a|wav)$", f, re.I))
    sheet_p = os.path.join(a.src, f"{date}-hot-sheet.json")
    if os.path.isfile(sheet_p):
        sh = json.load(open(sheet_p))
        lists = [(sh.get(k) or {}).get("clips") or [] for k in ("clips", "newsclips", "courtney")]
        ref = {os.path.basename(str(c.get("file") or c.get("audio") or "")) for l in lists for c in l if isinstance(c, dict)}
        names = [n for n in names if n in ref] or names
    out_dir = os.path.join(a.site, "audio"); os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, f"{date}-z93-audio.zip"); tmp = out + ".tmp"
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_STORED) as z:
        for n in names:
            zi = zipfile.ZipInfo(n, date_time=(int(date[:4]), int(date[5:7]), int(date[8:10]), 5, 0, 0))  # fixed stamp = same bytes on rerun
            with open(os.path.join(day, n), "rb") as f: z.writestr(zi, f.read())
        z.writestr(zipfile.ZipInfo("README.txt", date_time=(int(date[:4]), int(date[5:7]), int(date[8:10]), 5, 0, 0)),
                   f"Z93 Hot Sheet audio for {date}\n" + "\n".join(names) + "\n")
    os.replace(tmp, out)
    zips = sorted(glob.glob(os.path.join(out_dir, "????-??-??-z93-audio.zip")))
    for old in zips[:-a.keep] if a.keep > 0 else []:
        os.remove(old)
    print(f"audio zip: {out} ({len(names)} files, {os.path.getsize(out)//1024} KB); kept {min(len(zips), a.keep)} zips")
    return 0

if __name__ == "__main__": raise SystemExit(main())
