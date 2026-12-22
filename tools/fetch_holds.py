#!/usr/bin/env python3
"""Write /workspace/hot-sheet/holds-YYYY-MM-DD.json: which of a day's clips Truce held for tomorrow / aired.

Reads the Hot Sheet sync bin (read-only) with the sync code (env HOTSHEET_SYNC_CODE, then --code-file,
then ~/.config/hotsheet/sync_code; never printed) and the day's sheet
(/workspace/hot-sheet/<date>-hot-sheet.json, or latest-hot-sheet.json if it is that date).

  held  = the yellow "Hold for tomorrow" tick on the clip card       (sync key hd:<date>:<clipId>)
  aired = ▶ played in the app (cl:<date>:<id> with "p") or the "On air" tick on that date (ai:<date>:clip:<id>)

Date: --date YYYY-MM-DD | prev (newest sheet before today, ET; the 4 AM run); default = today (America/New_York) if that sheet exists, else the newest sheet date <= today.

Output file shape:
  {"date": "YYYY-MM-DD", "ok": true|false, "error": null|"...", "generated_at": ISO,
   "clips": [{"id","title","audio","held","aired","section","held_at","aired_at"}]}
Every clip in that day's sheet (clips + newsclips) is listed; unticked = held:false, aired:false.
Also printed to stdout. Exit 0 ok · 1 sync read failed · 2 no sync code · 3 no sheet for the date.
Exit 1/2 still write the file (held/aired all false, "ok": false).
"""
import argparse, datetime as dt, glob, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hs_sync import load_code, fetch_items

SRC = "/workspace/hot-sheet"
try:
    from zoneinfo import ZoneInfo
    TZ = ZoneInfo("America/New_York")
except Exception:  # pragma: no cover
    TZ = None


def today_et():
    return (dt.datetime.now(TZ) if TZ else dt.datetime.now()).date().isoformat()


def sheet_dates():
    out = set()
    for p in glob.glob(os.path.join(SRC, "????-??-??-hot-sheet.json")):
        out.add(os.path.basename(p)[:10])
    return sorted(out)


def load_sheet(date):
    p = os.path.join(SRC, f"{date}-hot-sheet.json")
    cands = [p, os.path.join(SRC, "latest-hot-sheet.json")]
    for c in cands:
        try:
            j = json.load(open(c))
        except Exception:
            continue
        if c == p:
            return j
        w = str((j.get("weather") or {}).get("updated", ""))[:10]
        if w == date:
            return j
    return None


def clips_of(sheet, date):
    out = []
    for sec in ("clips", "newsclips"):
        v = sheet.get(sec)
        if not isinstance(v, dict) or not isinstance(v.get("clips"), list):
            continue
        for i, c in enumerate(v["clips"]):
            if not isinstance(c, dict):
                continue
            out.append({"id": str(c.get("id") or f"{date}-{sec}-{i}"), "title": c.get("title") or "Clip",
                        "audio": c.get("audio") or "", "section": sec})
    return out


def ms_iso(v):
    try:
        return dt.datetime.fromtimestamp(int(v) / 1000, dt.timezone.utc).isoformat(timespec="seconds")
    except Exception:
        return v if isinstance(v, str) else None


def main():
    ap = argparse.ArgumentParser(description="Write holds-YYYY-MM-DD.json from Hot Sheet sync state")
    ap.add_argument("--date")
    ap.add_argument("--code-file")
    ap.add_argument("--out-dir", default=SRC)
    ap.add_argument("--quiet", action="store_true", help="don't echo the JSON to stdout")
    a = ap.parse_args()

    date = a.date
    if date == "prev":   # the newest sheet date strictly before today (ET): use this at 4 AM for yesterday's show
        t = today_et(); ds = [d for d in sheet_dates() if d < t]
        date = ds[-1] if ds else None
    if not date:
        t = today_et()
        ds = [d for d in sheet_dates() if d <= t]
        date = t if t in ds else (ds[-1] if ds else t)
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date):
        print(json.dumps({"ok": False, "error": "bad --date"}))
        return 3

    sheet = load_sheet(date)
    clips = clips_of(sheet, date) if sheet else []
    doc = {"date": date, "ok": True, "error": None, "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "clips": []}
    code = 0
    items = {}
    cfg = load_code(a.code_file)
    if not sheet:
        doc.update(ok=False, error=f"no sheet for {date}"); code = 3
    if not cfg:
        doc.update(ok=False, error="no sync code (set HOTSHEET_SYNC_CODE)"); code = 2
    else:
        try:
            items = fetch_items(cfg)
        except RuntimeError as e:
            doc.update(ok=False, error=str(e)); code = 1

    def val(k):
        r = items.get(k)
        v = r.get("v") if isinstance(r, dict) else None
        return v if isinstance(v, dict) else None

    for c in clips:
        hd = val(f"hd:{date}:{c['id']}")
        cl = val(f"cl:{date}:{c['id']}")
        ai = val(f"ai:{date}:clip:{c['id']}")
        played = bool(cl and cl.get("p"))
        doc["clips"].append({**c, "held": bool(hd), "aired": bool(played or ai),
                             "held_at": (hd or {}).get("t"),
                             "aired_at": (ai or {}).get("t") or (ms_iso(cl.get("p")) if played else None)})
    if sheet is not None or code != 3:
        os.makedirs(a.out_dir, exist_ok=True)
        path = os.path.join(a.out_dir, f"holds-{date}.json")
        tmp = path + ".tmp"
        with open(tmp, "w") as f:
            json.dump(doc, f, indent=1, ensure_ascii=False)
        os.replace(tmp, path)
        doc["path"] = path
    if not a.quiet:
        print(json.dumps(doc, ensure_ascii=False))
    return code


if __name__ == "__main__":
    sys.exit(main())
