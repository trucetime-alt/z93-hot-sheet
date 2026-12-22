#!/usr/bin/env python3
"""Fetch Truce's "📥 Saved for Show" items (Android Share → Hot Sheet) for show prep.

How it works
  The Hot Sheet PWA keeps saved items in localStorage ("hs:saved") and, when a
  sync code is set on the phone (☰ Menu → Sync devices), mirrors them into the
  app's private extendsclass JSON bin as keys "sv:<id>" -> {"v": item | "~", "t": ms}.
  ("~" = deleted.) This script reads that bin read-only with the sync code and prints JSON.

Sync code (a secret: it grants read/write to the bin; never print or commit it)
  Looked up in this order:
    1. env HOTSHEET_SYNC_CODE
    2. --code-file PATH
    3. ~/.config/hotsheet/sync_code   (create with: install -m 600 /dev/null ~/.config/hotsheet/sync_code)
  Format: HS1-<binId>-<hexKey>  (copied from the app's Sync devices screen)

Usage
  fetch_saved.py                 # all saved items, newest first
  fetch_saved.py --unused        # only items not yet marked "used"
  fetch_saved.py --days 7        # saved in the last 7 days
  fetch_saved.py --pretty

Output (stdout, JSON)
  {"ok": true, "fetched_at": ISO, "count": N, "items": [
     {"id","title","url","note","category","category_label","saved_at","used","used_at","updated_at","source"} ...]}
  On failure: {"ok": false, "error": "...", "items": []} and exit code 1 (2 = no sync code).
"""
import argparse, datetime as dt, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hs_sync import load_code, fetch_items

CATS = {"buzz": "Buzz", "news": "News", "clip": "Clip/Audio", "bit": "Bit idea", "flash": "Flashback", "other": "Other"}


def out(obj, pretty, code=0):
    print(json.dumps(obj, indent=2 if pretty else None, ensure_ascii=False))
    sys.exit(code)


def main():
    ap = argparse.ArgumentParser(description="Fetch Hot Sheet 'Saved for Show' items as JSON")
    ap.add_argument("--code-file")
    ap.add_argument("--unused", action="store_true")
    ap.add_argument("--days", type=float)
    ap.add_argument("--pretty", action="store_true")
    a = ap.parse_args()
    cfg = load_code(a.code_file)
    if not cfg:
        out({"ok": False, "error": "no sync code (set HOTSHEET_SYNC_CODE or ~/.config/hotsheet/sync_code)", "items": []}, a.pretty, 2)
    try:
        bin_items = fetch_items(cfg)
    except RuntimeError as e:
        out({"ok": False, "error": str(e), "items": []}, a.pretty, 1)
    items = []
    for k, rec in bin_items.items():
        if not k.startswith("sv:") or not isinstance(rec, dict):
            continue
        v = rec.get("v")
        if not isinstance(v, dict):
            continue  # "~" tombstone = deleted on the phone
        items.append({
            "id": k[3:], "title": v.get("title") or "", "url": v.get("url") or "", "note": v.get("note") or "",
            "category": v.get("cat") or "other", "category_label": CATS.get(v.get("cat"), "Other"),
            "saved_at": v.get("at"), "used": bool(v.get("used")), "used_at": v.get("usedAt"),
            "updated_at": v.get("upd"), "source": v.get("src") or "",
        })
    if a.unused:
        items = [i for i in items if not i["used"]]
    if a.days:
        cut = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=a.days)).isoformat()
        items = [i for i in items if (i["saved_at"] or "") >= cut[:19]]
    items.sort(key=lambda i: i["saved_at"] or "", reverse=True)
    out({"ok": True, "fetched_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "count": len(items), "items": items}, a.pretty)


if __name__ == "__main__":
    main()
