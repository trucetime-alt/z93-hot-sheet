#!/usr/bin/env python3
"""Tour tracker: upcoming tour dates for the pop artists in Z93's current rotation -> tours.json.

Zero AI cost, free public sources only, fully fail-soft (always exits 0; on total failure the old tours.json is kept).

Source: each artist's public Ticketmaster artist page (https://www.ticketmaster.com/<slug>-tickets/artist/<id>).
The page is server-rendered and carries the artist's full upcoming event list (venue, city, state, lat/lon, start
time, on-sale date, cancelled/postponed flags) in its embedded page data, 20 events per page. Artist ids are found
once from the public Ticketmaster search page (exact name match only, so tribute acts never match) and remembered in
tours.json "ids" (curation.json "tours.ids" can pin one by hand). Bandsintown's public API now answers 403 for
unregistered app_ids and Songkick answers 406 to scripts, so neither is used. If TICKETMASTER_API_KEY ever exists it
is not needed here. Nothing is invented: every date row carries its source URL and the as-of time it was read.

Artists: rotation artists from the same loader the music news uses (played.json, song-db.json, songs.json), current
ones only (song year >= 2018 or a current spin), plus the core pop list below when they are in rotation.
curation.json "tours": {"add": [...], "skip": [...], "ids": {"Artist": "123"}} tunes it.

Output (tours.json):
  artists: [{name, tmId, url, status: touring|no-dates|not-found|error, total, next: [event...], checked}]
  nearby:  one row per artist, the next show near Michigan: {artist, date, time, venue, city, state, mi, area,
            milesFromTC, daysAway, url, source, sourceUrl, asOf, more, moreDates}
           Michigan shows (Detroit, Grand Rapids, Lansing, Kalamazoo, Traverse City, anywhere MI) are primary;
           Chicago, Toledo, Cleveland and Toronto areas are secondary (mi: false).

  stations: {gv1075: {asOf, artistsChecked, artistsListed, artists, nearby}} the same two lists for a sister station's
            own older artists. Read after the main file is saved, for STATION_BUDGET_S at most, least recently tried
            first, so a long list fills in over a few days and each artist keeps its own "checked" time.

Call it from tools/publish_pages.sh right after concert_watch.py (it re-reads at most once per 20 h, so the
5 AM run does the work and later publishes skip in under a second):
  timeout 300 python3 "$SRC/tools/tour_tracker.py" || echo "WARN: tour_tracker failed; keeping existing tours.json" >&2
"""
from __future__ import annotations
import html, json, math, os, re, sys, time, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
try:
    from zoneinfo import ZoneInfo
except Exception:  # pragma: no cover
    ZoneInfo = None

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
try:
    import curate_ticker as ct
except Exception as e:  # pragma: no cover
    print(f"  ! tour_tracker: cannot import curate_ticker ({type(e).__name__})", file=sys.stderr)
    ct = None
try:
    import station_artists as sa
except Exception as e:  # pragma: no cover
    print(f"  ! tour_tracker: cannot import station_artists ({type(e).__name__})", file=sys.stderr)
    sa = None

SRC = Path(os.environ.get("HS_SRC") or "/workspace/hot-sheet")
OUT = Path(os.environ.get("HS_TOURS_OUT") or (SRC / "tours.json"))
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
BUDGET_S = float(os.environ.get("HS_TOURS_BUDGET") or 240)
MAX_ARTISTS = 30
MAX_PAGES = 5
NEXT_PER_ARTIST = 8
# sister stations with their own artist list (stations/<id>-artists.json) -> tours.json "stations"
STATIONS = ["gv1075"]
STATION_BUDGET_S = float(os.environ.get("HS_TOURS_STATION_BUDGET") or 90)
HARD_STOP_S = 280           # publish_pages.sh kills this script at 300 s
ET = ZoneInfo("America/New_York") if ZoneInfo else timezone(timedelta(hours=-5))

POP_CORE = ["Olivia Rodrigo", "Taylor Swift", "Sabrina Carpenter", "Chappell Roan", "Billie Eilish", "Ariana Grande",
            "Dua Lipa", "Harry Styles", "Bruno Mars", "Lady Gaga", "Teddy Swims", "Ed Sheeran", "Tate McRae",
            "Benson Boone", "Alex Warren", "Zara Larsson", "KATSEYE", "sombr", "Justin Bieber", "The Weeknd",
            "Miley Cyrus", "Katy Perry", "Post Malone", "Gracie Abrams", "Doechii", "Kesha", "Kelly Clarkson",
            "Jonas Brothers", "Ella Langley", "Audrey Hobert", "Lorde", "Charli xcx", "Rosé", "Lizzo", "Adele"]
SKIP_DEFAULT = {"beyonce", "miley", "tones", "temper city", "stella lefty"}   # duplicates / not a touring act name

# areas: (label, lat, lon, radius mi, primary?)
AREAS = [
    ("Traverse City", 44.7631, -85.6206, 70, True), ("Grand Rapids", 42.9634, -85.6681, 35, True),
    ("Lansing", 42.7325, -84.5555, 30, True), ("Kalamazoo", 42.2917, -85.5872, 30, True),
    ("Detroit", 42.3314, -83.0458, 45, True), ("Mount Pleasant", 43.5978, -84.7675, 30, True),
    ("Chicago", 41.8781, -87.6298, 40, False), ("Toledo", 41.6528, -83.5379, 25, False),
    ("Cleveland", 41.4993, -81.6944, 35, False), ("Toronto", 43.6532, -79.3832, 40, False),
]
TC = (44.7631, -85.6206)


def miles(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    d = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 3958.8 * 2 * math.asin(math.sqrt(d))


def get(url: str, timeout: int = 20) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/xhtml+xml",
                                               "Accept-Language": "en-US,en;q=0.9"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def slug(name: str) -> str:
    s = name.lower().replace("&", "and").replace("é", "e").replace("ë", "e").replace("ö", "o")
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s


def find_id(name: str) -> str | None:
    page = get("https://www.ticketmaster.com/search?q=" + urllib.parse.quote(name))
    want = slug(name)
    for m in re.finditer(r"/([a-z0-9-]+)-tickets/artist/(\d+)", page):
        if m.group(1) == want:
            return m.group(2)
    return None


def next_data(page: str) -> dict:
    m = re.search(r'<script[^>]*id="__NEXT_DATA__"[^>]*>(.*?)</script>', page, re.S)
    return json.loads(m.group(1)) if m else {}


def artist_events_blocks(nd: dict):
    q = (((nd.get("props") or {}).get("pageProps") or {}).get("initialReduxState") or {}).get("api", {}).get("queries", {})
    for k, v in q.items():
        if k.startswith("artistEvents(") and isinstance(v, dict):
            args = v.get("originalArgs") or {}
            if args.get("startDate") or args.get("useStrictDateRange"):
                continue            # the "this week" strip, not the full list
            d = v.get("data") or {}
            if isinstance(d, dict):
                yield d


def local_start(ev: dict) -> tuple[str, str]:
    d = ev.get("dates") or {}
    s = d.get("startDate") or ""
    tz = ev.get("timeZone") or "America/New_York"
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if ZoneInfo:
            dt = dt.astimezone(ZoneInfo(tz))
        tbd = ev.get("tba") or d.get("dateDisplay") in ("dateTBD", "dateTBA")
        return dt.strftime("%Y-%m-%d"), ("" if tbd or d.get("dateDisplay") == "showDate" else dt.strftime("%H:%M"))
    except Exception:
        return (s[:10], "")


def artist_events(name: str, tm_id: str, budget_end: float) -> tuple[list[dict], int, str]:
    base = f"https://www.ticketmaster.com/{slug(name)}-tickets/artist/{tm_id}"
    out, seen, total = [], set(), 0
    for p in range(MAX_PAGES):
        if time.time() > budget_end:
            break
        url = base if p == 0 else f"{base}?page={p}"
        page = get(url)
        got = 0
        for blk in artist_events_blocks(next_data(page)):
            total = max(total, int(blk.get("total") or 0))
            for ev in blk.get("events") or []:
                if ev.get("id") in seen:
                    continue
                seen.add(ev.get("id"))
                got += 1
                out.append(ev)
        if not got or len(seen) >= total:
            break
        time.sleep(1.0)
    return out, total, base


def area_of(lat, lon, state, country):
    best = None
    if lat is None or lon is None:
        return None
    for label, a, o, r, prim in AREAS:
        d = miles((lat, lon), (a, o))
        if d <= r and (best is None or (prim and not best[2]) or (prim == best[2] and d < best[1])):
            best = (label, d, prim)
    if not best and (state or "").upper() == "MI" and (country or "US") == "US":
        best = ("Michigan", miles((lat, lon), TC), True)
    return best


def pick_artists(now) -> list[str]:
    cur = {}
    try:
        cur = json.loads((SRC / "curation.json").read_text()).get("tours") or {}
    except Exception:
        pass
    skip = SKIP_DEFAULT | {s.lower() for s in cur.get("skip") or []}
    arts = ct.load_rotation_artists(now) if ct else {}
    by = {d["name"].lower(): d for d in arts.values()}
    names: list[tuple[float, str]] = []
    for d in arts.values():
        n = d["name"]
        if n.lower() in skip or len(n) < 3:
            continue
        yr = int(d.get("year") or 0)
        core = n.lower() in {x.lower() for x in POP_CORE}
        current = yr >= 2018 or (yr == 0 and d.get("plays", 0) >= 2)
        if (core and d["w"] >= 3) or (current and d["w"] >= 4):
            names.append((d["w"] + (6 if core else 0), n))
    for n in cur.get("add") or []:
        names.append((99, n))
    names.sort(key=lambda x: -x[0])
    out, seen = [], set()
    for _, n in names:
        k = n.lower()
        if k in seen:
            continue
        seen.add(k)
        out.append(n)
    return out[:MAX_ARTISTS]


def artist_rows(name: str, tm_id: str, url: str, evs: list[dict], now_et) -> tuple[dict, dict | None]:
    """One artist's page events -> (artists[] entry, nearby[] row or None)."""
    today, as_of = now_et.strftime("%Y-%m-%d"), now_et.isoformat(timespec="seconds")
    ups = []
    for ev in evs:
        if ev.get("cancelled") or ev.get("virtual"):
            continue
        names_on_bill = [a.get("name", "").lower() for a in ev.get("artists") or []]
        if names_on_bill and name.lower() not in names_on_bill:
            continue
        date, tm = local_start(ev)
        if not date or date < today:
            continue
        v = ev.get("venue") or {}
        lat, lon = v.get("latitude"), v.get("longitude")
        ar = area_of(lat, lon, v.get("state"), v.get("countryCode"))
        ups.append({
            "date": date, "time": tm, "title": html.unescape(ev.get("title") or ""),
            "venue": v.get("name") or "", "city": v.get("city") or "", "state": v.get("state") or "",
            "country": v.get("countryCode") or "",
            "mi": bool(ar and ar[2]), "area": ar[0] if ar else "",
            "milesFromTC": round(miles((lat, lon), TC)) if lat is not None and lon is not None else None,
            "postponed": bool(ev.get("postponed") or ev.get("rescheduled")), "soldOut": bool(ev.get("soldOut")),
            "onSale": ((ev.get("dates") or {}).get("onsaleDate") or ""),
            "url": ev.get("url") or url,
        })
    ups.sort(key=lambda x: (x["date"], x["time"]))
    art = {"name": name, "tmId": tm_id, "url": url, "status": "touring" if ups else "no-dates",
                    "total": len(ups), "next": ups[:NEXT_PER_ARTIST], "checked": as_of,
                    "source": "Ticketmaster artist page"}
    row = None
    near = [u for u in ups if u["area"]]
    if near:
        mi = [u for u in near if u["mi"]]
        first = (mi or near)[0]          # a Michigan show wins the row; the rest ride in "+N more dates"
        others = [u for u in near if u is not first]
        d0 = datetime.strptime(first["date"], "%Y-%m-%d").date()
        row = dict(first, artist=name, daysAway=(d0 - now_et.date()).days,
                         source="Ticketmaster artist page", sourceUrl=url, asOf=as_of,
                         more=len(others), moreDates=[{"date": u["date"], "venue": u["venue"], "city": u["city"],
                                                       "state": u["state"], "mi": u["mi"], "url": u["url"]}
                                                      for u in others[:6]])
    return art, row


def save(doc: dict) -> None:
    tmp = OUT.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(doc, indent=1, ensure_ascii=False))
    tmp.replace(OUT)


def read_station(station: str, doc: dict, prev: dict, now_et, budget_end: float) -> None:
    """Fill doc["stations"][station], saving after every artist so a killed run keeps what it read."""
    names = [a["name"] for a in sa.load(station) if a["tours"]] if sa else []
    if not names:
        return
    old = {a.get("name"): a for a in prev.get("artists") or [] if a.get("name") in names}
    old_rows = {r.get("artist"): r for r in prev.get("nearby") or [] if r.get("artist") in names}
    today, as_of = now_et.strftime("%Y-%m-%d"), now_et.isoformat(timespec="seconds")
    ids = doc["ids"]
    tried = {n: t for n, t in (prev.get("tried") or {}).items() if n in names}
    names.sort(key=lambda n: tried.get(n) or "")     # never tried first, then the oldest; a failing artist waits its turn too
    read = 0

    def store():
        rows = sorted((r for r in old_rows.values() if r.get("date", "") >= today), key=lambda r: (r["date"], not r["mi"]))
        doc["stations"][station] = {"asOf": as_of, "artistsListed": len(names), "artistsChecked": len(old), "tried": tried,
                                    "artists": sorted(old.values(), key=lambda a: a["name"].lower()), "nearby": rows}
        save(doc)

    for i, name in enumerate(names):
        if time.time() > budget_end:
            break
        if i:
            time.sleep(1.2)
        tried[name] = as_of
        try:
            tm_id = ids.get(name) or find_id(name)
            if not tm_id:
                old[name] = {"name": name, "status": "not-found", "checked": as_of, "next": []}
                old_rows.pop(name, None)
            else:
                ids[name] = tm_id
                evs, _total, url = artist_events(name, tm_id, budget_end)
                old[name], row = artist_rows(name, tm_id, url, evs, now_et)
                old_rows.pop(name, None)
                if row:
                    old_rows[name] = row
            read += 1
        except Exception as e:                       # keep the last good read
            print(f"  ! tours {station} {name}: {type(e).__name__}", file=sys.stderr)
            continue
        store()
    store()
    print(f"tours.json {station}: {read} artists read now, {len(old)}/{len(names)} known, {len(old_rows)} near Michigan")


def main() -> int:
    t0 = time.time()
    # once a day is plenty (tour dates don't move hourly; keeps publishes fast and Ticketmaster happy)
    max_age_h = float(os.environ.get("HS_TOURS_MAX_AGE_H") or 20)
    if "--force" not in sys.argv:
        try:
            old = json.loads(OUT.read_text())
            age_h = (datetime.now(timezone.utc) - datetime.fromisoformat(old["updated"])).total_seconds() / 3600
            if age_h < max_age_h:
                print(f"tours.json is {age_h:.1f}h old (< {max_age_h:g}h); skipping (use --force to re-read)")
                return 0
        except Exception:
            pass
    now = datetime.now(timezone.utc)
    now_et = now.astimezone(ET)
    today = now_et.strftime("%Y-%m-%d")
    as_of = now_et.isoformat(timespec="seconds")
    prev = {}
    try:
        prev = json.loads(OUT.read_text())
    except Exception:
        pass
    ids = dict(prev.get("ids") or {})
    try:
        ids.update((json.loads((SRC / "curation.json").read_text()).get("tours") or {}).get("ids") or {})
    except Exception:
        pass
    prev_art = {a.get("name"): a for a in prev.get("artists") or []}
    names = pick_artists(now)
    artists, rows, errors = [], [], {}
    budget_end = t0 + BUDGET_S
    for i, name in enumerate(names):
        if time.time() > budget_end:
            if name in prev_art:      # keep yesterday's read rather than drop the artist (as-of date says how old)
                artists.append(dict(prev_art[name], stale=True))
            errors[name] = "skipped: time budget"
            continue
        if i:
            time.sleep(1.2)
        try:
            tm_id = ids.get(name)
            if not tm_id:
                tm_id = find_id(name)
                time.sleep(1.0)
                if not tm_id:
                    artists.append({"name": name, "status": "not-found", "checked": as_of, "next": []})
                    continue
                ids[name] = tm_id
            evs, total, url = artist_events(name, tm_id, budget_end)
        except Exception as e:
            errors[name] = type(e).__name__ + ": " + str(e)[:80]
            if name in prev_art:
                artists.append(dict(prev_art[name], stale=True))
            else:
                artists.append({"name": name, "status": "error", "checked": as_of, "next": []})
            print(f"  ! tours {name}: {errors[name]}", file=sys.stderr)
            continue
        art, row = artist_rows(name, tm_id, url, evs, now_et)
        artists.append(art)
        if row:
            rows.append(row)
        print(f"  ✓ tours {name}: {art['total']} upcoming, {'a date' if row else 'none'} near Michigan")
    rows.sort(key=lambda r: (r["date"], not r["mi"]))
    ok = sum(1 for a in artists if a.get("status") in ("touring", "no-dates"))
    if not ok and prev:
        print("  ! tour_tracker: nothing read; keeping existing tours.json", file=sys.stderr)
        return 0
    doc = {"version": 1, "updated": as_of, "asOf": as_of,
           "region": "Michigan (primary) + Chicago, Toledo, Cleveland, Toronto (secondary)",
           "source": "Ticketmaster public artist pages (read once per publish; dates are never typed in by hand)",
           "artistsChecked": len(artists), "nearby": rows, "artists": artists, "ids": ids, "errors": errors,
           "stations": dict(prev.get("stations") or {}), "tookSec": round(time.time() - t0, 1)}
    save(doc)
    print(f"tours.json: {len(rows)} nearby artists, {ok}/{len(artists)} artists read, {doc['tookSec']}s")
    for st in STATIONS:
        try:
            read_station(st, doc, (prev.get("stations") or {}).get(st) or {}, now_et,
                         min(time.time() + STATION_BUDGET_S, t0 + HARD_STOP_S - 25))
        except Exception as e:                       # never undo the Z93 list that is already saved
            print(f"  ! tours {st}: {type(e).__name__}: {e}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:  # never break publishing
        print(f"  ! tour_tracker failed: {type(e).__name__}: {e}", file=sys.stderr)
        sys.exit(0)
