#!/usr/bin/env python3
"""build_sheet.py: assemble a day's Hot Sheet from a small picks JSON (see next/SHEET-INPUT.md), then normalize.

  build_sheet.py PICKS.json --out /workspace/hot-sheet/2026-11-20-hot-sheet.json [--base EXISTING.json]
                 [--clips-root /workspace/morning-rush/clips] [--no-normalize]

No AI, no network. weather/fb/clips/newsclips come from --base (default: the --out file if it exists).
"""
from __future__ import annotations
import argparse, html, json, os, subprocess, sys

DEFAULT_TITLES = {"vibe": ("Vibe Check", "Daily"), "mood": ("Mood Boost", "6AM"), "buzz": ("Daily Buzz", "7AM"),
                  "gta6": ("GTA 6 Watch", "Daily"), "lifestyle": ("Lifestyle & Trends", "Daily"),
                  "officeschool": ("Office & School Bits", "Bit"), "verse": ("Verse Reverse", "Optional"),
                  "mental": ("Mental Health Minute", "8:05"), "flash": ("Flashback", "9AM"), "cross": ("Cross Talk", "Midday"),
                  "offcharts": ("Off the Charts", "Fri 8:30"), "events": ("Events", "Daily")}
ORDER = ["weather", "vibe", "mood", "buzz", "gta6", "lifestyle", "officeschool", "verse", "mental", "flash", "cross",
         "offcharts", "newsclips", "clips", "events", "fb"]
KEEP_FROM_BASE = ("weather", "fb", "clips", "newsclips")
W_LABELS = (("who", "WHO"), ("what", "WHAT"), ("where", "WHERE"), ("when", "WHEN"), ("why", "WHY"))


def esc(s):
    return html.escape(str(s or ""), quote=False)


def item_block(it):
    lines = [("⭐ TOP STORY: " if it.get("top") else "") + esc(it["title"]).upper()]
    summ = it.get("summary") or it.get("blurb") or ""
    if summ:
        lines.append(("SUMMARY: " if it.get("top") else "") + esc(summ))
    ws = [(lab, it.get(k)) for k, lab in W_LABELS if it.get(k)]
    for k, v in (it.get("key_points") or {}).items():
        ws.append((str(k).upper(), v))
    if ws:
        lines.append("KEY POINTS:")
        lines += [f"• {lab}: {esc(v)}" for lab, v in ws]
    if it.get("twist"): lines.append("THE TWIST: " + esc(it["twist"]))
    if it.get("take"): lines.append("THE TAKE: " + esc(it["take"]))
    if it.get("article_url"):
        lines.append("Source: " + esc(it.get("article_title") or "") + (" " if it.get("article_title") else "") + esc(it["article_url"]))
    jokes = it.get("jokes") or []
    if jokes:
        lines.append("😂 JOKES:")
        lines += ["• " + esc(j) for j in jokes]
    return "<br>".join(lines)


def build(picks, base):
    date = picks["date"]
    out = {}
    for k in KEEP_FROM_BASE:
        if k in base:
            out[k] = base[k]
    for key, sp in (picks.get("sections") or {}).items():
        if key in KEEP_FROM_BASE:
            continue
        t, c = DEFAULT_TITLES.get(key, (key.title(), "Daily"))
        items = []
        for i, it in enumerate(sp.get("items") or []):
            it = dict(it)
            it.setdefault("id", f"{date}-{key}-{i:02d}")
            if "summary" not in it and "blurb" in it:
                it["summary"] = it.pop("blurb")
            if it.get("summary") and "description" not in it:
                it["description"] = it["summary"]
            it["body"] = item_block(it)
            items.append(it)
        blocks = ([esc(sp["intro"])] if sp.get("intro") else []) + [it["body"] for it in items]
        sec = {"id": key, "title": sp.get("title") or t, "category": sp.get("category") or c, "type": "text",
               "content": "<br><br>".join(blocks), "notes": sp.get("notes") or "", "custom": False, "items": items}
        tops = [it["id"] for it in sorted(items, key=lambda x: x.get("top_rank", 99)) if it.get("top")]
        if tops:
            sec["top_ids"] = tops
        if items and items[0].get("article_url"):
            sec["article_url"], sec["article_title"] = items[0]["article_url"], items[0].get("article_title", "")
        out[key] = sec
    if isinstance(picks.get("flash"), dict):
        fl = dict(out.get("flash") or {"id": "flash", "title": "Flashback", "category": "9AM", "type": "text", "content": "", "items": []})
        fl.update(picks["flash"])
        if not fl.get("content") and fl.get("song"):
            fl["content"] = esc(f'{fl.get("artist", "")}, "{fl["song"]}"' + (f' ({fl["single_year"]})' if fl.get("single_year") else ""))
        out["flash"] = fl
    if isinstance(picks.get("courtney"), dict):
        out["courtney"] = picks["courtney"]
    ordered = {k: out[k] for k in ORDER if k in out}
    ordered.update({k: v for k, v in out.items() if k not in ordered})
    return ordered


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("picks")
    ap.add_argument("--out", required=True)
    ap.add_argument("--base")
    ap.add_argument("--clips-root", default="/workspace/morning-rush/clips")
    ap.add_argument("--no-normalize", action="store_true")
    a = ap.parse_args(argv)
    picks = json.load(open(a.picks, encoding="utf-8"))
    base_p = a.base or (a.out if os.path.isfile(a.out) else None)
    base = json.load(open(base_p, encoding="utf-8")) if base_p else {}
    sheet = build(picks, base)
    tmp = a.out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(sheet, f, ensure_ascii=False, indent=1)
        f.write("\n")
    os.replace(tmp, a.out)
    print(f"built {a.out}: {', '.join(k for k in sheet)}")
    if not a.no_normalize:
        norm = os.path.join(os.path.dirname(os.path.abspath(__file__)), "normalize_sheet.py")
        return subprocess.run([sys.executable, norm, a.out, "--clips-root", a.clips_root]).returncode
    return 0


if __name__ == "__main__":
    sys.exit(main())
