#!/usr/bin/env python3
"""Refresh Z93-area high school basketball (varsity boys + girls) into local-games.json.

Source: each school's public MaxPreps varsity schedule page (boys: /basketball/schedule/,
girls: /basketball/girls/schedule/). Every game keeps its own schedule page as `link`.

Rules (Hot Sheet standing rules):
  * Never guess. `result` is only set when MaxPreps has posted BOTH teams' W/L and a numeric
    score; otherwise null.
  * Games that look inconsistent are skipped and reported, not "fixed": a team listed twice on
    the same day against different opponents (unless the opponent's own area page confirms one),
    a home team that contradicts the listed venue, MaxPreps "Deleted" games, scrimmages
    (contest type 5), or an entry in tools/hs_bball_overrides.json "skip".
  * Non-basketball games already in local-games.json are kept only while the app would still
    show them (upcoming: until 6 h after start; results: 3 days).

Usage:
  python3 tools/hs_bball_refresh.py                 # dry run: prints games + problems, writes nothing
  python3 tools/hs_bball_refresh.py --days 6        # look-ahead window in days (default 6)
  python3 tools/hs_bball_refresh.py --write         # back up then rewrite local-games.json
  python3 tools/hs_bball_refresh.py --out FILE      # write to another file instead (staging/tests)

No routine/publish hook: run by hand (or wire it up later). It never publishes.
"""
from __future__ import annotations
import argparse, json, re, shutil, sys, time, urllib.request
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
LOCAL = ROOT / "local-games.json"
OVERRIDES = Path(__file__).resolve().parent / "hs_bball_overrides.json"
TZ = ZoneInfo("America/New_York")
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"

# (MaxPreps path under /mi/, on-air short name, emoji)
SCHOOLS = [
    ("traverse-city/traverse-city-central-trojans", "TC Central", "🏀"),
    ("traverse-city/traverse-city-west-titans", "TC West", "🏀"),
    ("traverse-city/st-francis-gladiators", "St. Francis", "🏀"),
    ("traverse-city/traverse-city-christian-sabres", "TC Christian", "🏀"),
    ("traverse-city/grand-traverse-academy-mustangs", "Grand Traverse Academy", "🏀"),
    ("kingsley/kingsley-stags", "Kingsley", "🦌"),
    ("elk-rapids/elk-rapids-elks", "Elk Rapids", "🏀"),
    ("suttons-bay/suttons-bay-norsemen", "Suttons Bay", "🏀"),
    ("maple-city/glen-lake-lakers", "Glen Lake", "🏀"),
    ("kalkaska/kalkaska-blazers", "Kalkaska", "🏀"),
    ("benzonia/benzie-central-huskies", "Benzie Central", "🏀"),
    ("buckley/buckley-bears", "Buckley", "🏀"),
    ("frankfort/frankfort-panthers", "Frankfort", "🏀"),
    ("leland/leland-comets", "Leland", "🏀"),
    ("manton/manton-rangers", "Manton", "🏀"),
    ("mancelona/mancelona-ironmen", "Mancelona", "🏀"),
    ("cadillac/cadillac-vikings", "Cadillac", "🏀"),
]
GENDERS = [("boys", "basketball/schedule/"), ("girls", "basketball/girls/schedule/")]
# MaxPreps team-array / contest-array positions (observed Nov 2026)
T_SCHOOLID, T_HA, T_WL, T_SCORE, T_NAME = 1, 4, 5, 6, 14
C_TEAMS, C_LOCATION, C_DATE, C_TYPE, C_STATE = 0, 5, 11, 15, 28


def fetch(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "en-US"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "replace")


def contests(html: str) -> tuple[str, list]:
    m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        raise ValueError("no __NEXT_DATA__")
    pp = json.loads(m.group(1))["props"]["pageProps"]
    return pp.get("pageTitle") or "", pp.get("contests") or []


def load_overrides() -> dict:
    try:
        return json.loads(OVERRIDES.read_text())
    except Exception:
        return {}


def gather(days: int, now: datetime, cache_dir: Path | None = None):
    sid_to_short = {}
    raw = []  # (gender, short, link, contest)
    problems = []
    for path, short, icon in SCHOOLS:
        for gender, tail in GENDERS:
            url = f"https://www.maxpreps.com/mi/{path}/{tail}"
            try:
                html = fetch(url)
                if cache_dir:
                    (cache_dir / (path.replace("/", "_") + f"-{gender}.html")).write_text(html)
                title, cs = contests(html)
            except Exception as e:
                problems.append(f"fetch failed {short} {gender}: {e}")
                continue
            if "26-27" not in title and not re.search(r"\b\d\d-\d\d\b", title or ""):
                pass
            yr = now.year if now.month >= 7 else now.year - 1
            season = f"{yr % 100:02d}-{(yr + 1) % 100:02d}"
            if season not in title:
                problems.append(f"{short} {gender}: no {season} schedule on MaxPreps (page shows '{title}')")
                continue
            for c in cs:
                raw.append((gender, short, icon, url, c))
            time.sleep(0.4)
    lo = now - timedelta(days=3)
    hi = (now + timedelta(days=days)).replace(hour=23, minute=59)
    games = {}
    for gender, short, icon, url, c in raw:
        state = c[C_STATE] or ""
        if "Deleted" in state or c[C_TYPE] == 5:
            continue
        try:
            dt = datetime.fromisoformat(c[C_DATE]).replace(tzinfo=TZ)
        except Exception:
            continue
        if not (lo <= dt <= hi):
            continue
        teams = c[C_TEAMS]
        if len(teams) != 2:
            continue
        home = next((t for t in teams if t[T_HA] == 1), None)
        away = next((t for t in teams if t[T_HA] == 2), None)
        if not home or not away:
            problems.append(f"{short} {gender} {dt:%a %m/%d}: no home/away on MaxPreps, skipped")
            continue
        key = (gender, dt.date().isoformat(), tuple(sorted([home[T_NAME], away[T_NAME]])))
        g = games.setdefault(key, {"gender": gender, "dt": dt, "home": home, "away": away,
                                   "loc": c[C_LOCATION] or "", "sources": [], "areas": set(), "icons": {}, "times": set()})
        g["sources"].append((short, url))
        g["areas"].add(short)
        g["icons"][short] = icon
        g["times"].add(dt.isoformat())
        if c[C_LOCATION] and not g["loc"]:
            g["loc"] = c[C_LOCATION]
    return games, problems


def _gid(g: dict) -> str:
    an, hn = g["away"][T_NAME], g["home"][T_NAME]
    return f"hsbb-{g['gender']}-{re.sub(r'[^a-z0-9]+', '-', (an + '-at-' + hn).lower()).strip('-')}-{g['dt'].date().isoformat()}"


def build(days: int, now: datetime, cache_dir: Path | None = None):
    ov = load_overrides()
    skip = set(ov.get("skip", []))
    notes = ov.get("notes", {})
    games, problems = gather(days, now, cache_dir)
    # same area team + gender twice on one day vs different opponents -> ambiguous unless 2 area pages agree
    by_team_day = {}
    for k, g in games.items():
        for a in g["areas"]:
            by_team_day.setdefault((a, g["gender"], k[1]), []).append(k)
    drop = set()
    for (a, gender, day), ks in by_team_day.items():
        if len(ks) > 1:
            confirmed = [k for k in ks if len(games[k]["areas"]) > 1]
            if len(confirmed) == 1:
                for k in ks:
                    if k not in confirmed:
                        drop.add(k)
                        problems.append(f"{a} {gender} {day}: also listed vs {'/'.join(k[2])} on one page only; kept the game both schools list")
            else:
                drop.update(ks)
                problems.append(f"{a} {gender} {day}: listed {len(ks)} times ({'; '.join(' vs '.join(k[2]) for k in ks)}), skipped as ambiguous")
    # same two schools + gender on two dates within 3 days -> one of them is probably stale
    pairs = {}
    for k, g in games.items():
        pairs.setdefault((g["gender"], k[2]), []).append(k)
    prefer = set(ov.get("prefer", []))
    for (gender, names), ks in pairs.items():
        ks = sorted(ks, key=lambda k: games[k]["dt"])
        for a_, b_ in zip(ks, ks[1:]):
            if (games[b_]["dt"] - games[a_]["dt"]).days <= 3:
                for k in (a_, b_):
                    gid = _gid(games[k])
                    if gid not in prefer:
                        drop.add(k)
                        problems.append(f"{' vs '.join(names)} {gender}: listed on both {a_[1]} and {b_[1]}; skipped {k[1]} (add its id to overrides 'prefer' once confirmed)")
    out = []
    for k, g in sorted(games.items(), key=lambda kv: kv[1]["dt"]):
        if k in drop:
            continue
        home, away, dt = g["home"], g["away"], g["dt"]
        if len(g["times"]) > 1:
            problems.append(f"{' vs '.join(k[2])} {g['gender']} {k[1]}: schools list different times {sorted(g['times'])}, skipped")
            continue
        hn, an = home[T_NAME], away[T_NAME]
        # venue naming the away school's building contradicts the home flag
        loc = g["loc"]
        if loc and an.split()[0].lower() in loc.lower() and hn.split()[0].lower() not in loc.lower():
            problems.append(f"{an} at {hn} {g['gender']} {k[1]}: venue '{loc}' contradicts home team, skipped")
            continue
        # perspective: the area school (prefer the home one when both are area schools)
        shorts = {s for s, _ in g["sources"]}
        area_home = next((s for s in shorts if s.lower() in hn.lower() or hn.lower() in s.lower() or s == "TC Central" and hn == "Traverse City Central" or s == "TC West" and hn == "Traverse City West" or s == "TC Christian" and hn == "Traverse City Christian"), None)
        me = area_home or sorted(shorts)[0]
        is_home = me == area_home
        vs = an if is_home else hn
        src = dict(g["sources"])[me]
        gid = _gid(g)
        if gid in skip:
            problems.append(f"{gid}: skipped by overrides ({ov.get('why', {}).get(gid, 'see overrides')})")
            continue
        us = home if is_home else away
        them = away if is_home else home
        result = None
        if us[T_WL] in ("W", "L", "T") and them[T_WL] in ("W", "L", "T") and isinstance(us[T_SCORE], int) and isinstance(them[T_SCORE], int):
            result = f"{us[T_WL]} {us[T_SCORE]}-{them[T_SCORE]}"
        n = notes.get(gid, {})
        out.append({
            "id": gid,
            "team": f"{me} {g['gender']}",
            "icon": g["icons"].get(me, "🏀"),
            "sport": "basketball",
            "gender": g["gender"],
            "atMs": int(dt.timestamp() * 1000),
            "start": dt.strftime("%Y-%m-%dT%H:%M-05:00") if dt.utcoffset() == timedelta(hours=-5) else dt.isoformat(timespec="minutes"),
            "vs": vs,
            "home": is_home,
            "where": loc,
            "stakes": n.get("stakes", ""),
            "line": n.get("line", ""),
            "tickets": n.get("tickets", ""),
            "link": n.get("link", src),
            "result": result,
            "sources": sorted({u for _, u in g["sources"]} | set(n.get("alsoConfirmed", []))),
        })
    return out, problems


def still_shows(g: dict, now_ms: int) -> bool:
    at = g.get("atMs") or 0
    return (now_ms - at < 3 * 864e5) if g.get("result") else (now_ms - at < 6 * 3600e3)


def validate(games: list[dict]) -> list[str]:
    errs = []
    for g in games:
        try:
            ms = int(datetime.fromisoformat(g["start"]).timestamp() * 1000)
            if ms != g["atMs"]:
                errs.append(f"{g['id']}: atMs {g['atMs']} != start {g['start']} ({ms})")
        except Exception as e:
            errs.append(f"{g.get('id')}: bad start {g.get('start')}: {e}")
    return errs


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=6)
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--out")
    ap.add_argument("--cache-dir")
    a = ap.parse_args()
    now = datetime.now(TZ)
    cache = Path(a.cache_dir) if a.cache_dir else None
    if cache:
        cache.mkdir(parents=True, exist_ok=True)
    bb, problems = build(a.days, now, cache)
    now_ms = int(now.timestamp() * 1000)
    try:
        cur = json.loads(LOCAL.read_text())
    except Exception:
        cur = {"games": []}
    keep = [g for g in cur.get("games", []) if g.get("sport") != "basketball" and still_shows(g, now_ms)]
    games = sorted(keep + bb, key=lambda g: g["atMs"])
    errs = validate(games)
    doc = {"note": "Local/high school games for the scoreboard. Basketball rows come from tools/hs_bball_refresh.py (MaxPreps varsity schedules; result only when a final is posted). Upcoming games show until 6 h after start; results show for 3 days.",
           "updated": now.isoformat(timespec="seconds"), "games": games}
    for g in bb:
        print(f"{g['start']}  {g['team']:<28} {'vs' if g['home'] else 'at'} {g['vs']:<26} {g['where'][:40]:<40} {g['result'] or ''}")
    print(f"\n{len(bb)} basketball games, {len(keep)} other local kept")
    for p in problems:
        print("  ! " + p)
    for e in errs:
        print("  X " + e)
    if errs:
        return 2
    if a.out or a.write:
        dest = Path(a.out) if a.out else LOCAL
        if a.write and not a.out:
            bk = ROOT / "backups" / f"local-games-pre-hsbball-{now:%Y%m%d}.json"
            if not bk.exists() and LOCAL.exists():
                shutil.copy2(LOCAL, bk)
                print(f"backup: {bk}")
        tmp = dest.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(doc, indent=1, ensure_ascii=False))
        tmp.replace(dest)
        print(f"wrote {dest}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
