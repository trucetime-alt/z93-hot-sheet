#!/usr/bin/env python3
"""Concert watch: upcoming shows for artists in the station's current rotation -> concerts.json (staged for v59).

Free sources only. Fully fail-soft: any source can fail and the rest still produce a file; nothing here can break
publishing (it always exits 0 unless --strict). The Ticketmaster key is read from the environment and is never
printed, logged or written anywhere.

Sources, in order (a source that fails is just reported as failed in concerts.json "sources"):
  1. Ticketmaster Discovery API   only if env TICKETMASTER_API_KEY is set (free key). Best data: on-sale + presale dates.
  2. Venue event pages / iCal     JSON-LD Event markup, iCal (.ics) feeds, and a few venue-specific page readers.
  3. Google News RSS              "announced / on sale" headlines for rotation artists in our region (announcements, no dates).
Regions: Detroit metro, Grand Rapids, Lansing, Kalamazoo, and Northern Michigan around the station
(Traverse City / Interlochen, Mount Pleasant, Manistee).

Matching + priority: artists come from the same place the music news uses (played.json, song-db.json, songs.json) so the
top-40 / current-rotation artists weigh most; curation.json "concerts" adds boostArtists / suppressArtists / extra venues.
"""
from __future__ import annotations
import argparse, html, json, os, re, sys, time, urllib.parse, urllib.request, urllib.error
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
try:
    import curate_ticker as ct          # reuse rotation-artist loader, fetch(), time parsing (module has no side effects on import)
except Exception as e:                   # pragma: no cover
    print(f"  ! concert_watch: cannot import curate_ticker ({type(e).__name__}); artists will be empty", file=sys.stderr)
    ct = None

try:
    import station_artists as sa        # sister stations' own artist lists
except Exception as e:
    print(f"  ! concert_watch: cannot import station_artists ({type(e).__name__})", file=sys.stderr)
    sa = None
STATIONS = ["gv1075"]

SRC = Path(os.environ.get("HS_SRC") or "/workspace/hot-sheet")
OUT = SRC / "concerts.json"
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
BUDGET_S = 150
ANN_MAX_DAYS = 14          # v59h: announcement headlines older than this are not news any more
HORIZON_DAYS = 540

HUBS = [  # name, lat, lon, radius mi, region
    ("Detroit", 42.3314, -83.0458, 45, "Detroit"),
    ("Grand Rapids", 42.9634, -85.6681, 30, "Grand Rapids"),
    ("Lansing", 42.7325, -84.5555, 25, "Lansing"),
    ("Kalamazoo", 42.2917, -85.5872, 25, "Kalamazoo"),
    ("Traverse City", 44.7631, -85.6206, 55, "Northern Michigan"),
    ("Mount Pleasant", 43.5978, -84.7675, 20, "Northern Michigan"),
    ("Manistee", 44.2445, -86.3242, 25, "Northern Michigan"),
]
# venue name pattern -> (display, region, tier 1 big / 2 mid / 3 small)
VENUES = [
    (r"little caesars arena", "Little Caesars Arena", "Detroit", 1), (r"ford field", "Ford Field", "Detroit", 1),
    (r"comerica park", "Comerica Park", "Detroit", 1), (r"fox theat", "Fox Theatre", "Detroit", 1),
    (r"pine knob|dte energy music", "Pine Knob Music Theatre", "Detroit", 1), (r"masonic", "Masonic Temple", "Detroit", 2),
    (r"fillmore", "The Fillmore Detroit", "Detroit", 2), (r"saint andrew|st\.? andrew", "Saint Andrew's Hall", "Detroit", 3),
    (r"van andel", "Van Andel Arena", "Grand Rapids", 1), (r"devos (performance|place)", "DeVos Performance Hall", "Grand Rapids", 2),
    (r"20 monroe|glc live", "GLC Live at 20 Monroe", "Grand Rapids", 2),
    (r"soaring eagle", "Soaring Eagle Casino", "Northern Michigan", 2), (r"little river casino", "Little River Casino", "Northern Michigan", 2),
    (r"interlochen|kresge", "Interlochen", "Northern Michigan", 2), (r"city opera house", "City Opera House", "Northern Michigan", 3),
    (r"cherry (capital|festival|fest)|open space|NMC|dennos", "Cherry Capital / Traverse City", "Northern Michigan", 2),
    (r"wings event center", "Wings Event Center", "Kalamazoo", 2), (r"breslin|lansing center|common ground|mac avenue|louie's|the loft", "Lansing", "Lansing", 2),
]
NEWS_VENUE_TERMS = ["Michigan", "Detroit", "Pine Knob", "Little Caesars Arena", "Fox Theatre", "Van Andel", "Grand Rapids",
                    "Traverse City", "Interlochen", "Soaring Eagle", "Little River Casino", "Kalamazoo", "Lansing", "Ford Field", "Comerica Park"]
CONCERT_WORDS = re.compile(r"\b(tour|concert|tickets?|on[- ]sale|presale|pre-sale|live in|to play|will play|headlin\w+|residency|dates?|announce[sd]?|adds?)\b", re.I)
NOW = datetime.now(timezone.utc)


def cfg() -> dict:
    try:
        return (json.loads((SRC / "curation.json").read_text()).get("concerts")) or {}
    except Exception:
        return {}


def http(url: str, timeout: int = 15, accept: str = "text/html,application/json,*/*", headers=None) -> str:
    h = {"User-Agent": UA, "Accept": accept, "Accept-Language": "en-US,en;q=0.9"}
    h.update(headers or {})
    with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout) as r:
        return r.read(2_500_000).decode("utf-8", "replace")


def venue_info(name: str, city: str = ""):
    blob = f"{name} {city}"
    for rx, disp, region, tier in VENUES:
        if re.search(rx, blob, re.I):
            return disp, region, tier
    return None


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9 ]", "", html.unescape(s or "").lower().replace("&", " and ")).strip()


def match_artists(blob: str, arts: dict, boost: set, suppress: set):
    b = " " + norm(blob) + " "
    hits = []
    for k, d in arts.items():
        nk = norm(k)
        if len(nk) < 3 or nk in suppress:
            continue
        if re.search(r"(?<![a-z0-9])" + re.escape(nk) + r"(?![a-z0-9])", b):
            if len(nk) <= 3 and not re.search(r"(?<![\w.])" + re.escape(str(d.get("name") or k)) + r"(?![\w.])(?!\s+[A-Z][a-z])", blob):
                continue            # datafix: "Bob" is not B.o.B, "Ali Wong" is not Ali
            if nk in {norm(x) for x in getattr(ct, "AMBIG_ARTIST", set())} and not re.search(r"\b(tour|concert|live|tickets)\b", b):
                continue            # ambiguous one-word names only count with concert context
            hits.append((k, d))
    for bx in boost:
        if bx and re.search(r"(?<![a-z0-9])" + re.escape(bx) + r"(?![a-z0-9])", b) and bx not in [norm(k) for k, _ in hits]:
            hits.append((bx, {"name": bx.title(), "w": 6.0, "plays": 0, "year": 0, "boost": True}))
    return hits


def to_dt(date: str, tm: str = "") -> datetime | None:
    try:
        if tm:
            return datetime.fromisoformat(f"{date}T{tm[:5]}:00")
        return datetime.fromisoformat(f"{date}T12:00:00")
    except Exception:
        return None


# ---------------------------------------------------------------- source 1: Ticketmaster
def src_ticketmaster(key: str, deadline: float):
    shows, errs = [], []
    start = NOW.strftime("%Y-%m-%dT%H:%M:%SZ")
    end = (NOW + timedelta(days=HORIZON_DAYS)).strftime("%Y-%m-%dT%H:%M:%SZ")
    for name, lat, lon, rad, region in HUBS:
        for page in range(0, 3):
            if time.time() > deadline:
                errs.append("time budget")
                return shows, errs
            q = {"apikey": key, "classificationName": "music", "latlong": f"{lat},{lon}", "radius": str(rad), "unit": "miles",
                 "startDateTime": start, "endDateTime": end, "size": "200", "page": str(page), "sort": "date,asc", "locale": "*"}
            try:
                j = json.loads(http("https://app.ticketmaster.com/discovery/v2/events.json?" + urllib.parse.urlencode(q), accept="application/json"))
            except urllib.error.HTTPError as e:
                errs.append(f"{name}: HTTP {e.code}")          # never include the URL: it carries the key
                break
            except Exception as e:
                errs.append(f"{name}: {type(e).__name__}")
                break
            evs = (j.get("_embedded") or {}).get("events") or []
            for e in evs:
                try:
                    st = (e.get("dates") or {}).get("start") or {}
                    vn = ((e.get("_embedded") or {}).get("venues") or [{}])[0]
                    atts = [a.get("name") for a in ((e.get("_embedded") or {}).get("attractions") or []) if a.get("name")]
                    sales = e.get("sales") or {}
                    pub = (sales.get("public") or {}).get("startDateTime")
                    pres = [{"name": p.get("name") or "Presale", "start": p.get("startDateTime")} for p in (sales.get("presales") or []) if p.get("startDateTime")]
                    shows.append({"source": "ticketmaster", "title": e.get("name") or "", "attractions": atts,
                                  "venue": vn.get("name") or "", "city": (vn.get("city") or {}).get("name") or "",
                                  "date": st.get("localDate") or "", "time": (st.get("localTime") or "")[:5], "url": e.get("url") or "",
                                  "onSale": pub, "presales": pres, "hubRegion": region,
                                  "status": ((e.get("dates") or {}).get("status") or {}).get("code") or ""})
                except Exception:
                    continue
            tp = (j.get("page") or {}).get("totalPages") or 1
            if page + 1 >= tp:
                break
            time.sleep(0.25)
    return shows, errs


# ---------------------------------------------------------------- source 2: venue pages / iCal
def parse_jsonld(page: str, base: str, venue_default: str = "", region_default: str = ""):
    out = []
    for m in re.finditer(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>', page, re.S | re.I):
        try:
            data = json.loads(html.unescape(m.group(1)).strip())
        except Exception:
            try:
                data = json.loads(m.group(1).strip())
            except Exception:
                continue
        stack = [data]
        while stack:
            d = stack.pop()
            if isinstance(d, list):
                stack.extend(d)
            elif isinstance(d, dict):
                if "@graph" in d:
                    stack.extend(d["@graph"] if isinstance(d["@graph"], list) else [d["@graph"]])
                t = d.get("@type")
                t = " ".join(t) if isinstance(t, list) else str(t or "")
                if re.search(r"Event", t) and d.get("startDate"):
                    loc = d.get("location") or {}
                    if isinstance(loc, list):
                        loc = loc[0] if loc else {}
                    perf = d.get("performer") or []
                    perf = [perf] if isinstance(perf, dict) else perf
                    out.append({"source": "venue-jsonld", "title": html.unescape(str(d.get("name") or "")),
                                "attractions": [p.get("name") for p in perf if isinstance(p, dict) and p.get("name")],
                                "venue": (loc.get("name") if isinstance(loc, dict) else "") or venue_default,
                                "city": ((loc.get("address") or {}).get("addressLocality") if isinstance(loc, dict) and isinstance(loc.get("address"), dict) else "") or "",
                                "date": str(d["startDate"])[:10], "time": (str(d["startDate"])[11:16] if "T" in str(d["startDate"]) else ""),
                                "url": urllib.parse.urljoin(base, str(d.get("url") or "")), "hubRegion": region_default})
    return out


def parse_ics(text: str, base: str, venue_default: str = "", region_default: str = ""):
    out = []
    text = re.sub(r"\r?\n[ \t]", "", text)
    for blk in re.findall(r"BEGIN:VEVENT(.*?)END:VEVENT", text, re.S):
        def g(k):
            m = re.search(r"^" + k + r"[^:\n]*:(.*)$", blk, re.M)
            return (m.group(1).strip() if m else "")
        ds = g("DTSTART")
        m = re.match(r"(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?", ds)
        if not m:
            continue
        out.append({"source": "venue-ical", "title": html.unescape(g("SUMMARY").replace("\\,", ",")),
                    "attractions": [], "venue": g("LOCATION").replace("\\,", ",").split(",")[0] or venue_default, "city": "",
                    "date": f"{m.group(1)}-{m.group(2)}-{m.group(3)}", "time": f"{m.group(4)}:{m.group(5)}" if m.group(4) else "",
                    "url": g("URL") or base, "hubRegion": region_default})
    return out


def read_interlochen(page: str, base: str):
    out = []
    for m in re.finditer(r'<p class="event__title">\s*<a href="([^"]+)">\s*(.*?)\s*</a>.*?<p class="event__date">(.*?)</p>', page, re.S):
        href, title, dt = m.group(1), re.sub(r"<[^>]+>", "", m.group(2)).strip(), re.sub(r"<[^>]+>", " ", m.group(3))
        dm = re.search(r"([A-Z][a-z]+) (\d{1,2}),\s*(\d{4})", re.sub(r"\s+", " ", dt))
        tm = re.search(r"(\d{1,2}):(\d{2}) ([ap])\.m\.", dt)
        if not dm:
            continue
        try:
            d = datetime.strptime(f"{dm.group(1)} {dm.group(2)} {dm.group(3)}", "%B %d %Y").strftime("%Y-%m-%d")
        except Exception:
            continue
        hh = mm = ""
        if tm:
            H = int(tm.group(1)) % 12 + (12 if tm.group(3) == "p" else 0)
            hh, mm = f"{H:02d}", tm.group(2)
        out.append({"source": "venue-page", "title": html.unescape(title), "attractions": [], "venue": "Interlochen", "city": "Interlochen",
                    "date": d, "time": f"{hh}:{mm}" if hh else "", "url": urllib.parse.urljoin(base, href), "hubRegion": "Northern Michigan"})
    return out


# ---------------------------------------------------------------- datafix 2026-11-30: Northern Michigan HTML readers
# Each reader takes the page text and returns raw rows. Any exception is caught per venue in src_venues (fail-soft).
MONTHS = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}


def _txt(s: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def _ymd(month: str, day, year=None) -> str:
    """'Dec', 5, 2026 -> '2026-12-05'. No year: the next occurrence on or after today (ET)."""
    mo = MONTHS.get(str(month).strip().lower()[:3])
    if not mo:
        return ""
    d = int(day)
    if year:
        y = int(year)
    else:
        t = datetime.now().date()
        y = t.year if (mo, d) >= (t.month, t.day) else t.year + 1
    try:
        return datetime(y, mo, d).strftime("%Y-%m-%d")
    except ValueError:
        return ""


def _hhmm(s: str, assume_pm: bool = False) -> str:
    m = re.search(r"(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\b", s or "", re.I)
    if m:
        H = int(m.group(1)) % 12 + (12 if m.group(3).lower() == "p" else 0)
        return f"{H:02d}:{m.group(2) or '00'}"
    m = re.search(r"\b(\d{1,2}):(\d{2})\b", s or "")
    if m:
        H = int(m.group(1))
        if assume_pm and H < 12:
            H += 12
        return f"{H:02d}:{m.group(2)}"
    return ""


def _row(source, title, date, time_="", url="", venue="", city="", **extra):
    r = {"source": source, "title": title, "attractions": [], "venue": venue, "city": city, "date": date, "time": time_,
         "url": url, "hubRegion": "Northern Michigan", "trusted": True}
    r.update(extra)
    return r


def read_cop(page: str, base: str):
    """City Opera House (Wix). Repeater items share a '__<uuid>' suffix; the warmup JSON carries date, title and links."""
    out = []
    for uid in dict.fromkeys(re.findall(r"__([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\"", page)):
        frag = re.findall(r'"comp-[a-z0-9]+__' + uid + r'":\{"html":"((?:[^"\\]|\\.)*)"', page)
        date = title = desc = ""
        for f in frag:
            try:
                raw = json.loads('"' + f.replace("\\'", "'") + '"')
            except Exception:
                raw = f.replace('\\"', '"').replace("\\/", "/")
            t = _txt(raw)
            m = re.match(r"^([A-Z][a-z]{2})[a-z]* (\d{1,2}), (\d{4})$", t)
            if m and not date:
                date = _ymd(m.group(1), m.group(2), m.group(3))
            if "<h3" in raw and not title:
                title = t
            elif "font_8" in raw and t and not desc:
                desc = t
        links = re.findall(r'"comp-[a-z0-9]+__' + uid + r'":\{"link":\{[^}]*?"href":"([^"]+)"', page)
        links = [l.replace("\\/", "/") for l in links]
        det = next((l for l in links if "cityoperahouse.org/events/" in l), "")
        tix = next((l for l in links if "agileticketing" in l), "")
        if title and date:
            out.append(_row("city-opera-house", title, date, "", det or tix or base, "City Opera House", "Traverse City",
                            ticketUrl=tix, onSaleStatus=("on sale now" if tix else ""), desc=desc[:300]))
    return out


def read_alluvion(page: str, base: str):
    """The Alluvion (Squarespace summary blocks)."""
    out = []
    for blk in page.split("summary-item-record-type-event")[1:]:
        hm = re.search(r'href="([^"]+)"[^>]*?data-title="([^"]+)"', blk, re.S)
        dm = re.search(r"summary-metadata-item--date\">([A-Z][a-z]+) (\d{1,2}), (\d{4})<", blk)
        if not hm or not dm:
            continue
        title = html.unescape(html.unescape(hm.group(2))).strip()
        body = _txt(blk)
        tm = re.search(r"Show starts at (\d{1,2}(?::\d{2})?\s*(?:[AaPp]\.?[Mm]\.?)?)", body)
        t = _hhmm(tm.group(1) if tm and ":" in tm.group(1) or (tm and re.search("[ap]", tm.group(1), re.I)) else "", assume_pm=True) if tm else ""
        out.append(_row("alluvion", title, _ymd(dm.group(1), dm.group(2), dm.group(3)), t, urllib.parse.urljoin(base, hm.group(1)),
                        "The Alluvion", "Traverse City", onSaleStatus=("on sale now" if re.search(r"Tickets \$\d+ in advance", body) else "")))
    return out


def read_lrcr(page: str, base: str):
    """Little River Casino Resort /concerts: Drupal fullCalendar settings JSON (title, url, start)."""
    out = []
    m = re.search(r'<script[^>]+data-drupal-selector="drupal-settings-json"[^>]*>(.*?)</script>', page, re.S)
    if not m:
        return out
    cfg_ = json.loads(m.group(1))
    for fc in cfg_.get("fullCalendarView") or []:
        try:
            opts = json.loads(fc.get("calendar_options") or "{}")
        except Exception:
            continue
        for e in opts.get("events") or []:
            st = str(e.get("start") or "")
            if not re.match(r"\d{4}-\d{2}-\d{2}", st):
                continue
            out.append(_row("little-river", _txt(e.get("title") or ""), st[:10], st[11:16] if "T" in st else "",
                            urllib.parse.urljoin(base, str(e.get("url") or "")), "Little River Casino", "Manistee"))
    return out


def read_odawa(page: str, base: str):
    """Odawa Casino entertainment archive: card text 'Title – December 11' then 'Friday, December 11 | Room | 9 PM'.
    When the card subtitle and the title disagree on the day (site typo), the title's date wins."""
    out = []
    i = page.find("<body")
    txt = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", page[i:], flags=re.S)
    lines = [l for l in (_txt(x) for x in re.split(r"<[^>]+>", txt)) if l]
    links = list(dict.fromkeys(re.findall(r'href="(https://(?:www\.)?odawacasino\.com/entertainment/[a-z0-9-]+/)"', page)))
    for j, l in enumerate(lines):
        m = re.match(r"^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), ([A-Z][a-z]+) (\d{1,2}) \| ([^|]+) \| (.+)$", l)
        if not m or j == 0:
            continue
        title = lines[j - 1]
        tdm = re.search(r"[–-]\s*([A-Z][a-z]+) (\d{1,2})$", title)
        date = _ymd(tdm.group(1), tdm.group(2)) if tdm else _ymd(m.group(2), m.group(3))
        room = m.group(4).strip()
        toks = set(re.sub(r"[^a-z0-9]+", " ", title.lower()).split()) - {"at", "in", "the", "a"}
        best = max(links, key=lambda u: len(toks & set(u.rstrip("/").rsplit("/", 1)[-1].split("-"))), default="")
        url = best if best and len(toks & set(best.rstrip("/").rsplit("/", 1)[-1].split("-"))) >= 2 else base
        title = re.sub(r"\s*[–-]\s*[A-Z][a-z]+ \d{1,2}$", "", title).strip()
        out.append(_row("odawa", title, date, _hhmm(m.group(5)), url, "Odawa Casino" + (f" · {room}" if room else ""), "Petoskey"))
    return out


def read_glcfa(page: str, base: str):
    """Great Lakes Center for the Arts /events/: 'eventItem' cards carry category classes (cinema, comedy, ...)."""
    out = []
    for blk in re.split(r'<div class="eventItem ', page)[1:]:
        cls = blk[: blk.find('"')]
        al = re.search(r'class="date" aria-label="([A-Z][a-z]+)\s+(\d{1,2})(?: to [A-Z][a-z]+\s+\d{1,2})?\s+(\d{4})"', blk)
        ti = re.search(r'<h3 class="title[^"]*">\s*<a href="([^"]+)"[^>]*>(.*?)</a>', blk, re.S)
        if not al or not ti:
            continue
        st = re.search(r'class="start">\s*([^<]+)', blk)
        tk = re.search(r'<a href="([^"]+)"[^>]*class="tickets ([^"]*)"', blk)
        pres = re.search(r'class="presented-by">(.*?)</div>', blk, re.S)
        tag = re.search(r'<h4 class="tagline">(.*?)</h4>', blk, re.S)
        cats = [c for c in ("cinema", "comedy", "dance", "concerts", "concert", "family", "holiday") if re.search(r"\b" + c + r"\b", cls)]
        out.append(_row("glcfa", _txt(ti.group(2)), _ymd(al.group(1), al.group(2), al.group(3)), _hhmm(st.group(1)) if st else "",
                        ti.group(1), "Great Lakes Center for the Arts", "Bay Harbor", categories=cats,
                        presentedBy=_txt(pres.group(1)) if pres else "", desc=_txt(tag.group(1)) if tag else "", ticketUrl=tk.group(1) if tk else "",
                        onSaleStatus=("on sale now" if tk and "onsalenow" in tk.group(2) else "")))
    return out


NX_HORIZON_DAYS = 14


def read_nexpress(page: str, base: str):
    """Northern Express live-music calendar: community gigs (pubs, wineries). Kept to a 14-day horizon."""
    out = []
    today = datetime.now().date()
    for m in re.finditer(r'<div class="grouper-container">\s*<p>\s*<a href="([^"]+)">(.*?)</a>', page, re.S):
        href, inner = m.group(1), m.group(2)
        bs = [_txt(x) for x in re.findall(r"<b>(.*?)</b>", inner, re.S)]
        if len(bs) < 2:
            continue
        title = bs[0].rstrip(":").strip()
        dm = None
        venue = ""
        for b in bs[1:]:
            dm = dm or re.search(r"([A-Z][a-z]{2}) (\d{1,2}), (\d{4})(?: - (.+))?", b)
            if not re.search(r"\d{4}", b) and not venue:
                venue = b
        if not dm:
            continue
        date = _ymd(dm.group(1), dm.group(2), dm.group(3))
        try:
            if (datetime.fromisoformat(date).date() - today).days > NX_HORIZON_DAYS:
                continue
        except Exception:
            continue
        vname, _, city = venue.rpartition(", ")
        out.append(_row("northern-express", title, date, _hhmm(dm.group(4) or ""), urllib.parse.urljoin(base, href),
                        vname or venue, {"TC": "Traverse City"}.get(city, city), trusted=False, community=True))
    return out


READERS = {"cop": read_cop, "alluvion": read_alluvion, "lrcr": read_lrcr, "odawa": read_odawa, "glcfa": read_glcfa,
           "nexpress": read_nexpress}
SOURCE_IDS = {"ticketmaster": "ticketmaster", "venue-jsonld": "venue-page", "venue-ical": "venue-ical", "venue-page": "interlochen"}
# rows from these venue pages are concert rooms: they skip the title music-word filter (the non-music deny list still applies)
MUSIC_ROOMS = {"Interlochen", "City Opera House", "The Alluvion", "Little River Casino", "Odawa Casino", "Great Lakes Center for the Arts",
               "The Fillmore Detroit", "Pine Knob"}
# never a concert, whatever the source
NON_MUSIC = re.compile(r"\b(trivia|open mic|karaoke|bingo|comedy|comedian|stand-?up|cinema|film|movie|screening|magic|dog show|stunt|"
                       r"lecture|seminar|conference|meeting|workshop|class|vendor|applications?|gala|market|yoga|fundraiser|"
                       r"celebration of champions|singo|game day|watch party|trade show|expo|musical\b|broadway|peter pan|\bdj\b)", re.I)
NON_MUSIC_DESC = re.compile(r"\b(comedian|comedy|magic\w*|musical adventure|festival of art|vendor|film|movie|screening|lecture)\b", re.I)
MUSIC_DESC = re.compile(r"\b(music|band|concert|sings?|singer|songs?|orchestra|choir|jazz|tribute)\b", re.I)
NON_MUSIC_CATS = {"cinema", "comedy"}


VENUE_PAGES = [  # (name, url, kind, default venue, region)   url may be "a|b" = try a, then b
    ("Lansing Center (iCal)", "https://www.lansingcenter.com/events?ical=1", "ics", "Lansing Center", "Lansing"),
    ("Lansing Center (JSON-LD)", "https://www.lansingcenter.com/events", "jsonld", "Lansing Center", "Lansing"),
    # datafix 2026-11-30: the landing page carries the "Upcoming Events" list (event__title/event__date); /all-events is JS-only
    # and tickets.interlochen.org/events now redirects to this same page.
    ("Interlochen", "https://www.interlochen.org/concerts-and-events", "interlochen", "Interlochen", "Northern Michigan"),
    ("Van Andel Arena", "https://www.vanandelarena.com/events", "jsonld", "Van Andel Arena", "Grand Rapids"),
    ("DeVos Performance Hall", "https://www.devosperformancehall.com/events", "jsonld", "DeVos Performance Hall", "Grand Rapids"),
    ("Wings Event Center", "https://www.wingseventcenter.com/events", "jsonld", "Wings Event Center", "Kalamazoo"),
    ("Cherry Festival", "https://www.cherryfestival.org/events", "jsonld", "Cherry Capital / Traverse City", "Northern Michigan"),
    # datafix 2026-11-30: dedicated HTML readers for Northern Michigan rooms that list shows in static HTML
    ("City Opera House", "https://www.cityoperahouse.org/events", "cop", "City Opera House", "Northern Michigan"),
    ("The Alluvion", "https://www.thealluvion.org/concert", "alluvion", "The Alluvion", "Northern Michigan"),
    ("Little River Casino", "https://www.lrcr.com/concerts", "lrcr", "Little River Casino", "Northern Michigan"),
    ("Odawa Casino", "https://odawacasino.com/entertainment/|https://odawacasino.com/?post_type=entertainment", "odawa", "Odawa Casino", "Northern Michigan"),
    ("Great Lakes Center for the Arts", "https://www.greatlakescfa.org/events/", "glcfa", "Great Lakes Center for the Arts", "Northern Michigan"),
    ("Northern Express live music", "https://www.northernexpress.com/calendar/category/live-music/", "nexpress", "", "Northern Michigan"),
    ("Soaring Eagle", "https://www.soaringeaglecasino.com/events/", "jsonld", "Soaring Eagle Casino", "Northern Michigan"),
    # datafix 2026-11-30: KovZpZAEkA6A was Ovens Auditorium; the Fillmore Detroit is KovZpZAEAktA
    ("The Fillmore Detroit", "https://www.livenation.com/venue/KovZpZAEAktA/the-fillmore-detroit-events", "jsonld", "The Fillmore Detroit", "Detroit"),
    ("Pine Knob", "https://www.livenation.com/venue/KovZpZAEdIkA/pine-knob-music-theatre-events", "jsonld", "Pine Knob Music Theatre", "Detroit"),
    ("313 Presents (Fox, Saint Andrew's, LCA)", "https://www.313presents.com/events", "jsonld", "", "Detroit"),
    ("Ford Field", "https://www.fordfield.com/events", "jsonld", "Ford Field", "Detroit"),
]
FILLMORE_URL = "https://www.livenation.com/venue/KovZpZAEAktA/the-fillmore-detroit-events"
EXTRA_PAGES_KEY = "venuePages"     # curation.json concerts.venuePages: [{name,url,kind,venue,region}]


def src_venues(deadline: float, extra):
    shows, report = [], {}
    for name, url, kind, vdef, region in VENUE_PAGES + extra:
        if time.time() > deadline:
            report[name] = {"status": "skipped", "error": "time budget", "count": 0}
            continue
        try:
            txt, err = "", None
            for u in url.split("|"):            # "a|b": try each URL until one returns a real page (bot-check pages don't count)
                try:
                    txt = http(u, timeout=14, accept="text/calendar,text/html,*/*")
                    if "<title>One moment, please" in txt[:3000]:
                        txt, err = "", RuntimeError("bot-check page")
                        continue
                    url = u
                    break
                except Exception as e_:
                    err = e_
            if not txt and err:
                raise err
            if kind in READERS:
                got = READERS[kind](txt, url)
            elif kind == "ics":
                got = parse_ics(txt, url, vdef, region) if "BEGIN:VCALENDAR" in txt[:300] else []
            elif kind == "interlochen":
                got = read_interlochen(txt, url)
                for g in got:                       # quotes around titles ("The Nutcracker") are page styling
                    g["title"] = g["title"].strip().strip('"“”').strip()
                    g["trusted"] = True
            else:
                got = parse_jsonld(txt, url, vdef, region)
            for g in got:
                g.setdefault("venuePage", name)
            report[name] = {"status": "ok" if got else "no-events-in-static-page", "count": len(got)}
            shows.extend(got)
        except urllib.error.HTTPError as e:
            report[name] = {"status": "failed", "error": f"HTTP {e.code}", "count": 0}
        except Exception as e:
            report[name] = {"status": "failed", "error": type(e).__name__, "count": 0}
        time.sleep(0.3)
    return shows, report


# ---------------------------------------------------------------- source 3: Google News announcements
def src_news(arts: dict, deadline: float):
    items, report = [], {"status": "ok", "count": 0}
    top = sorted(arts.values(), key=lambda d: -d["w"])[:30]
    names = [d["name"] for d in top if len(d["name"]) >= 3]
    batches = [names[i:i + 5] for i in range(0, len(names), 5)]
    seen = set()
    for b in batches:
        if time.time() > deadline:
            report["status"] = "partial"
            break
        q = "(" + " OR ".join(f'"{n}"' for n in b) + ") (tour OR concert OR tickets) (Michigan OR Detroit OR \"Grand Rapids\" OR \"Traverse City\" OR \"Pine Knob\" OR Lansing) when:14d"
        try:
            txt = http("https://news.google.com/rss/search?hl=en-US&gl=US&ceid=US:en&q=" + urllib.parse.quote(q), accept="application/rss+xml,*/*")
            from xml.etree import ElementTree as ET
            for it in ET.fromstring(txt).iter("item"):
                title = html.unescape((it.findtext("title") or "").strip())
                link = (it.findtext("link") or "").strip()
                if not title or title in seen or not CONCERT_WORDS.search(title):
                    continue
                if not any(v.lower() in title.lower() for v in NEWS_VENUE_TERMS):
                    continue
                seen.add(title)
                at = ct.parse_time(it.findtext("pubDate")) if ct else None
                items.append({"title": title, "link": link, "at": at.isoformat() if at else "", "src": (it.findtext("source") or "Google News")})
        except Exception as e:
            report["status"] = "partial"
            report.setdefault("errors", []).append(type(e).__name__)
        time.sleep(1.6)
    report["count"] = len(items)
    return items, report


# ---------------------------------------------------------------- datafix 2026-11-30: hide list, dedupe, daily tracking
HIDDEN = SRC / "concerts-hidden.json"     # station-wide hide list; the builder never lists these again
STATE = SRC / "concerts-state.json"       # firstSeen per show id (private: not published)
SOURCE_RANK = {"ticketmaster": 0, "interlochen": 1, "city-opera-house": 1, "alluvion": 1, "little-river": 1, "odawa": 1, "glcfa": 1,
               "venue-page": 2, "venue-ical": 2, "tour-tracker": 3, "northern-express": 4}
_STOP = {"the", "a", "an", "and", "of", "with", "at", "in", "presents", "presented", "by", "alluvion", "jazz", "series", "live", "featuring",
         "feat", "wsg", "show", "concert", "tour", "night", "tickets", "ovation", "hall", "victories"}


def load_hidden() -> list:
    try:
        doc = json.loads(HIDDEN.read_text())
        return [h for h in (doc.get("hidden") or []) if isinstance(h, dict)]
    except Exception:
        return []


def is_hidden(hidden: list, sid: str, title: str, date: str, venue: str) -> bool:
    nt = norm(title)
    for h in hidden:
        if h.get("id") and h["id"] == sid:
            return True
        ht = norm(h.get("title") or "")
        if ht and ht in nt and (not h.get("date") or h["date"] == date) and (not h.get("venue") or norm(h["venue"])[:10] in norm(venue)):
            return True
    return False


def _toks(title: str) -> set:
    return {w for w in norm(title).split() if w not in _STOP and len(w) > 1}


def same_show(row: dict, title: str, venue: str) -> bool:
    va, vb = (re.sub(r"^the ", "", norm(x))[:12] for x in (row.get("venue") or "", venue))
    if va and vb and not (va.startswith(vb[:8]) or vb.startswith(va[:8])):
        return False
    a, b = _toks(row.get("title") or ""), _toks(title)
    if not a or not b:
        return norm(row.get("title") or "") == norm(title)
    return len(a & b) / min(len(a), len(b)) >= 0.6


def _parse_iso(s: str):
    try:
        d = datetime.fromisoformat(str(s).replace("Z", "+00:00"))
        return d if d.tzinfo else d.replace(tzinfo=datetime.now().astimezone().tzinfo)
    except Exception:
        return None


def track(shows: list, ann: list, report: dict) -> dict:
    """firstSeen per show id (concerts-state.json). newSinceYesterday = first seen in the last 24 h; onSaleSoon = public on-sale or a
    presale starting within the next 7 days. A source's first successful run is a baseline (its shows are not flagged new)."""
    now = datetime.now().astimezone()
    try:
        st = json.loads(STATE.read_text())
    except Exception:
        st = {}
    seen = st.get("firstSeen") or {}
    src_ok = set(st.get("sourcesSeen") or [])
    ok_now = {"ticketmaster"} if (report.get("ticketmaster") or {}).get("status") == "ok" else set()
    for s in shows:
        ok_now.update(s.get("sources") or [])
    new_n = soon_n = 0
    for s in shows:
        first = seen.get(s["id"])
        baseline = False
        if not first:
            first = now.isoformat(timespec="seconds")
            baseline = not any(x in src_ok for x in s.get("sources") or [])
            seen[s["id"]] = first if not baseline else "baseline:" + first
            first = seen[s["id"]]
        is_base = str(first).startswith("baseline:")
        fdt = _parse_iso(str(first).replace("baseline:", ""))
        s["firstSeen"] = str(first).replace("baseline:", "")
        s["newSinceYesterday"] = bool(fdt and not is_base and (now - fdt).total_seconds() <= 86400)
        when = []
        for k in [s.get("onSale")] + [p.get("start") for p in s.get("presale") or []]:
            t = _parse_iso(k) if k else None
            if t and now <= t <= now + timedelta(days=7):
                when.append(t)
        s["onSaleSoon"] = bool(when)
        if when:
            s["onSaleSoonAt"] = min(when).isoformat(timespec="minutes")
        # announcedAt: the newest fresh announcement headline naming this show's artist, when there is one
        names = {x.lower() for x in (s.get("matched") or [])}
        for a in ann:
            if names and names & {x.lower() for x in a.get("artists") or []} and a.get("at"):
                s["announcedAt"] = a["at"]
                s.setdefault("announcementUrl", a.get("link") or "")
                break
        if s["newSinceYesterday"]:
            new_n += 1
            s["priority"] = round(s["priority"] + 15, 1)
        if s["onSaleSoon"]:
            soon_n += 1
            s["priority"] = round(s["priority"] + 12, 1)
    # forget ids whose show date has passed (ids embed the date)
    today = now.date().isoformat()
    seen = {k: v for k, v in seen.items() if (re.search(r"(\d{4}-\d{2}-\d{2})", k) or [None, "9999"])[1] >= today}
    st = {**{k: v for k, v in st.items() if k not in ("version", "updated", "sourcesSeen", "firstSeen")}, "version": 1, "updated": now.isoformat(timespec="seconds"), "sourcesSeen": sorted(src_ok | ok_now), "firstSeen": seen}   # keep the events block
    tmp = STATE.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(st, indent=1, ensure_ascii=False))
    tmp.replace(STATE)
    return {"status": "ok", "newSinceYesterday": new_n, "onSaleSoon": soon_n, "stateFile": STATE.name,
            "note": "newSinceYesterday = first seen by the finder in the last 24 h; onSaleSoon = on-sale or presale within 7 days"}


# ---------------------------------------------------------------- outage fallback
def page_of(row: dict) -> str:
    """Which source page a published row came from. Rows written before the "page" field existed are matched by source, then venue."""
    if row.get("page"):
        return row["page"]
    src, venue = row.get("source") or "", norm(row.get("venue") or "")
    if src == "ticketmaster":
        return "ticketmaster"
    kinds = {"city-opera-house": "cop", "alluvion": "alluvion", "little-river": "lrcr", "odawa": "odawa", "glcfa": "glcfa",
             "northern-express": "nexpress", "venue-page": "interlochen", "venue-ical": "ics", "venue-jsonld": "jsonld"}
    for name, _url, kind, vdef, _region in VENUE_PAGES:
        if kind == kinds.get(src) and (kind not in ("ics", "jsonld") or (vdef and norm(vdef) == venue)):
            return name
    return ""


def carry_over(shows: list, report: dict, hidden: list, today) -> int:
    """A source that could not be read this run keeps its upcoming shows from the previous concerts.json.
    Sources that were read are never topped up, so a show their page dropped still goes away."""
    venues = report.get("venues") or {}
    down = {n for n, r in venues.items() if r.get("status") in ("failed", "skipped")}
    if (report.get("ticketmaster") or {}).get("status") == "failed":
        down.add("ticketmaster")
    if not down:
        return 0
    try:
        prev = json.loads(OUT.read_text()).get("shows") or []
    except Exception:
        return 0
    n = 0
    for p in prev:
        dt = to_dt(p.get("date") or "", p.get("time") or "")
        page = page_of(p)
        if not dt or dt.date() < today or not (page in down or ("_all" in down and page != "ticketmaster")):
            continue
        if is_hidden(hidden, p.get("id") or "", p.get("title") or "", p["date"], p.get("venue") or ""):
            continue
        if any(s["date"] == p["date"] and same_show(s, p.get("title") or "", p.get("venue") or "") for s in shows):
            continue
        row = dict(p, page=page, carriedOver=True)
        # track() adds these bonuses again below; take the old ones off so priority does not climb every run
        row["priority"] = round(row.get("priority", 0) - (15 if row.pop("newSinceYesterday", False) else 0) - (12 if row.pop("onSaleSoon", False) else 0), 1)
        row.pop("onSaleSoonAt", None)
        row["daysOut"] = (dt.date() - today).days
        row["window"] = "soon" if row["daysOut"] < 30 else "plan" if row["daysOut"] <= 180 else "far"
        shows.append(row)
        n += 1
    return n


# ---------------------------------------------------------------- assemble
def build(strict=False) -> dict:
    t0 = time.time()
    deadline = t0 + BUDGET_S
    C = cfg()
    boost = {norm(x) for x in (C.get("boostArtists") or [])}
    suppress = {norm(x) for x in (C.get("suppressArtists") or [])}
    arts = {}
    try:
        arts = ct.load_rotation_artists(NOW) if ct else {}
    except Exception as e:
        print(f"  ! rotation artists: {type(e).__name__}", file=sys.stderr)
    station_arts = {st: sa.load(st) for st in STATIONS} if sa else {}
    report = {}
    raw = []
    key = os.environ.get("TICKETMASTER_API_KEY", "").strip()
    if key:
        try:
            s, errs = src_ticketmaster(key, t0 + BUDGET_S * 0.6)
            raw += s
            report["ticketmaster"] = {"status": "ok" if s else "failed", "count": len(s), **({"errors": errs[:6]} if errs else {})}
        except Exception as e:
            report["ticketmaster"] = {"status": "failed", "error": type(e).__name__, "count": 0}
    else:
        report["ticketmaster"] = {"status": "skipped", "error": "TICKETMASTER_API_KEY not set", "count": 0}
    try:
        s, rep = src_venues(deadline, C.get(EXTRA_PAGES_KEY) and [(x.get("name", x.get("url")), x["url"], x.get("kind", "jsonld"), x.get("venue", ""), x.get("region", "")) for x in C[EXTRA_PAGES_KEY]] or [])
        raw += s
        report["venues"] = rep
    except Exception as e:
        report["venues"] = {"_all": {"status": "failed", "error": type(e).__name__}}
    ann, nrep = [], {"status": "skipped", "count": 0}
    try:
        ann, nrep = src_news(arts, deadline)
    except Exception as e:
        nrep = {"status": "failed", "error": type(e).__name__, "count": 0}
    report["googleNews"] = nrep

    # datafix 2026-11-30: persistent hide list (concerts-hidden.json) + cross-source dedupe + per-source provenance
    hidden = load_hidden()
    shows, by_key = [], {}
    today = datetime.now().date()
    hidden_count = 0
    for r in raw:
        d = r.get("date") or ""
        dt = to_dt(d, r.get("time") or "")
        if not dt or dt.date() < today or (dt.date() - today).days > HORIZON_DAYS:
            continue
        title = (r.get("title") or "").strip()
        vi = venue_info(r.get("venue") or "", r.get("city") or "")
        blob = " ".join([title] + (r.get("attractions") or []))
        hits = match_artists(blob, arts, boost, suppress)
        for_station = {st: m for st, a in station_arts.items() if (m := sa.match(blob, a, show=True))}
        room = r.get("venuePage") in MUSIC_ROOMS or (r.get("trusted") and not r.get("community"))
        if NON_MUSIC.search(title) or (set(r.get("categories") or []) & NON_MUSIC_CATS):
            if not hits:
                continue      # trivia, open mics, films, comedy, galas, DJ nights ... are not concerts
        if not hits and r.get("desc") and NON_MUSIC_DESC.search(r["desc"]) and not MUSIC_DESC.search(r["desc"]):
            continue
        if not hits and not for_station and not vi and not r.get("onSale") and not room and not r.get("community"):
            continue
        if not hits and not for_station and not room and not r.get("community") and r.get("source") != "ticketmaster" and not re.search(r"concert|live|tour|band|symphony|orchestra|music|jazz|choir|festival|fest\b|in concert|presents", title, re.I):
            continue      # unmatched rows from general pages must look like a music event (skips conferences, clinics, trade shows)
        vdisp = (vi[0] if vi else r.get("venue") or "")
        sid = "cw-" + re.sub(r"[^a-z0-9]+", "-", f"{title[:40]}-{d}-{vdisp[:14]}".lower()).strip("-")
        if is_hidden(hidden, sid, title, d, vdisp):
            hidden_count += 1
            continue
        src_id = SOURCE_IDS.get(r.get("source") or "", r.get("source") or "")
        # same show from two sources: same date, same room (or one side unknown), titles overlap
        dup = None
        for cand in by_key.get(d, []):
            if same_show(cand, title, vdisp):
                dup = cand
                break
        if dup is not None:
            if src_id not in dup["sources"]:
                dup["sources"].append(src_id)
            better = SOURCE_RANK.get(src_id, 5) < SOURCE_RANK.get(dup["sources"][0], 5)
            for k_, v_ in (("time", r.get("time")), ("onSale", r.get("onSale")), ("url", r.get("url")), ("ticketUrl", r.get("ticketUrl"))):
                if v_ and (better or not dup.get(k_)):
                    dup[k_] = v_
            if better:
                dup["sources"].insert(0, dup["sources"].pop(dup["sources"].index(src_id)))
                dup["source"] = r.get("source") or dup["source"]
            continue
        tier = vi[2] if vi else 3
        region = vi[1] if vi else (r.get("hubRegion") or "")
        w = max([d_["w"] for _, d_ in hits], default=0.0)
        plays = max([d_.get("plays", 0) for _, d_ in hits], default=0)
        pri = 0.0
        if hits:
            pri = 30 + min(40, w * 6) + (20 if plays else 0) + (10 if any(d_.get("boost") for _, d_ in hits) else 0)
        pri += {1: 8, 2: 5, 3: 2}.get(tier, 0) + (3 if region == "Northern Michigan" else 0)
        if room and region == "Northern Michigan" and not hits:
            pri += 8          # ticketed local rooms outrank bar gigs
        days = (dt.date() - today).days
        pres = [p for p in (r.get("presales") or []) if p.get("start")]
        flag = "soon" if days < 30 else "plan" if days <= 180 else "far"
        row = {
            "id": sid,
            "artist": (hits[0][1]["name"] if hits else (r.get("attractions") or [title])[0]), "title": title,
            "matched": [d_["name"] for _, d_ in hits][:4], "inRotation": bool(plays or (hits and not all(d_.get("boost") for _, d_ in hits))),
            "venue": vdisp, "city": r.get("city") or "", "region": region,
            "date": d, "time": r.get("time") or "", "daysOut": days, "window": flag,
            "onSale": r.get("onSale") or "", "presale": [{"name": p["name"], "start": p["start"]} for p in pres][:3],
            "url": r.get("url") or "", "source": r.get("source") or "", "priority": round(pri, 1),
            "why": ("in rotation: " + ", ".join(d_["name"] for _, d_ in hits[:2])) if hits else ("local live music" if r.get("community") else "local concert room" if room else "big local venue"),
            "sources": [src_id], "page": r.get("venuePage") or src_id, "kind": "community" if r.get("community") else "ticketed",
        }
        if for_station:
            row["stations"] = for_station        # {"gv1075": ["Eagles"]}: a sister station plays them
        for k_ in ("ticketUrl", "onSaleStatus", "categories", "presentedBy"):
            if r.get(k_):
                row[k_] = r[k_]
        shows.append(row)
        by_key.setdefault(d, []).append(row)
    report["hidden"] = {"file": HIDDEN.name, "entries": len(hidden), "removed": hidden_count}
    report["carriedOver"] = {"status": "ok", "count": carry_over(shows, report, hidden, today)}
    shows.sort(key=lambda s: (-s["priority"], s["date"]))
    # keep every matched show and every ticketed local-room show; cap community gigs and other unmatched filler
    matched = [s for s in shows if s["matched"]]
    rooms = [s for s in shows if not s["matched"] and s["why"] == "local concert room"]
    stationed = [s for s in shows if s.get("stations") and not s["matched"] and s["why"] != "local concert room"]
    community = [s for s in shows if not s["matched"] and not s.get("stations") and s["kind"] == "community"][: int(C.get("maxCommunity", 40))]
    filler = [s for s in shows if not s["matched"] and not s.get("stations") and s["why"] == "big local venue"][: int(C.get("maxFiller", 25))]
    shows = sorted(matched + rooms + stationed + community + filler, key=lambda s: (-s["priority"], s["date"]))[: int(C.get("max", 250))]
    for a in ann:
        hits = match_artists(a["title"], arts, boost, suppress)
        a["artists"] = [d_["name"] for _, d_ in hits][:3]
        a["priority"] = round(20 + (min(40, max([d_["w"] for _, d_ in hits], default=0) * 6) if hits else 0), 1)
    # v59h freshness: an announcement headline is news only while it's recent. Drop anything older than
    # ANN_MAX_DAYS (or undated), keep ONE headline per artist (the newest), and carry a readable publish date.
    _now = datetime.now(timezone.utc)
    _fresh, _stale = [], 0
    for a in ann:
        at = ct.parse_time(a.get("at")) if (ct and a.get("at")) else None
        if not at or (_now - at).total_seconds() > ANN_MAX_DAYS * 86400:
            _stale += 1
            continue
        a["ageDays"] = round((_now - at).total_seconds() / 86400, 1)
        a["pub"] = at.astimezone(ct.TZ if ct else timezone.utc).strftime("%Y-%m-%d")
        a["old"] = a["ageDays"] >= 3
        _fresh.append(a)
    _best = {}
    for a in sorted([a for a in _fresh if a["artists"]], key=lambda a: a.get("at") or "", reverse=True):
        k = a["artists"][0].lower()
        if k not in _best:
            _best[k] = a
        else:
            _best[k].setdefault("alsoCovered", 0)
            _best[k]["alsoCovered"] += 1
    ann = sorted(_best.values(), key=lambda a: (-a["priority"], a.get("ageDays", 99)))[:25]
    report["announcementsDropped"] = {"olderThanDays": ANN_MAX_DAYS, "count": _stale}
    tracking = {}
    try:
        tracking = track(shows, ann, report)
    except Exception as e:                 # tracking must never break the build
        tracking = {"status": "failed", "error": type(e).__name__}
    shows.sort(key=lambda s: (-s["priority"], s["date"]))
    return {"version": 1, "tracking": tracking, "updated": datetime.now().astimezone().isoformat(timespec="seconds"), "region": "Detroit, Grand Rapids, Lansing, Kalamazoo, Northern Michigan",
            "artistsWatched": len(arts), "sources": report, "shows": shows, "announcements": ann, "tookSec": round(time.time() - t0, 1)}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--strict", action="store_true", help="exit non-zero on failure (publish runs without it)")
    a = ap.parse_args()
    try:
        doc = build()
    except Exception as e:  # never break publishing
        print(f"concert_watch: failed ({type(e).__name__}); leaving the previous concerts.json in place", file=sys.stderr)
        return 1 if a.strict else 0
    tmp = OUT.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(doc, indent=1, ensure_ascii=False))
    tmp.replace(OUT)
    print(f"concerts: {len(doc['shows'])} shows, {len(doc['announcements'])} announcements, {doc['artistsWatched']} artists watched in {doc['tookSec']}s -> {OUT}")
    for name, rep in doc["sources"].items():
        if name == "venues":
            for v, r in rep.items():
                print(f"  venue {v}: {r.get('status')} ({r.get('count')}){' ' + r['error'] if r.get('error') else ''}")
        else:
            print(f"  {name}: {rep.get('status')} ({rep.get('count')}){' ' + rep['error'] if rep.get('error') else ''}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
