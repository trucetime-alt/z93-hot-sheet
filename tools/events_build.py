#!/usr/bin/env python3
"""Z93 Hot Sheet Events rebuild (events-feed.json).

One forward timeline for the Events section: This week at Z93 (giveaways, contests, Secret Santa, guests, manual events),
concerts (concerts.json from tools/concert_watch.py: Interlochen, NMC, City Opera House, Alluvion, Little River, Odawa, GLCA,
Fillmore, Northern Express live music, Ticketmaster when TICKETMASTER_API_KEY is set) and community events + local news from
Northern Express (northernexpress.com calendar, all categories, and its /news/rss/ feed).

Rules: never invent an event (every item carries the link it came from), 60-day horizon, past entries dropped, items with no
date or no description flagged, cross-source dedupe, station-wide hide list (concerts-hidden.json, shared with concert_watch),
firstSeen/newSinceYesterday tracking in concerts-state.json (key "events"). Polite: one calendar range request, one RSS request,
and at most --max-detail uncached event detail pages per run (1.2 s apart; cached in events-nx-cache.json, private).
Fail-soft: on any failure the previous events-feed.json is kept. When only Northern Express is unreachable, its events and news
come from the last good run (events-nx-cache.json, else the previous events-feed.json).

  events_build.py [--src DIR] [--out FILE] [--max-detail N] [--offline] [--today YYYY-MM-DD]
"""
from __future__ import annotations
import argparse, html, json, os, re, sys, time, urllib.request, urllib.error
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
try:
    from zoneinfo import ZoneInfo
    ET = ZoneInfo("America/New_York")
except Exception:  # pragma: no cover
    ET = timezone(timedelta(hours=-5))

BUILD = "events-v1"
HORIZON = 60
NX = "https://www.northernexpress.com"
UA = "Mozilla/5.0 (compatible; Z93HotSheet/1.0; +https://trucetime-alt.github.io/z93-hot-sheet/)"
PAGES = "https://trucetime-alt.github.io/z93-hot-sheet/"
TYPES = ("Giveaway", "Contest", "Concert", "Appearance-Remote", "Guest", "Community")
NEWS_DAYS = 21



SHIFT_WHO = {"truce": "AJ", "courtney": "Courtney", "callie": "Cali"}
JONAS_ID = "gv-jonas-brothers"
JONAS_OWNER = "AJ + Courtney + Cali"
JONAS_SHIFTS = ["truce", "courtney", "callie"]

def giveaway_who(g, winners=False):
    if (g or {}).get("id") == JONAS_ID:
        return JONAS_OWNER
    only = (g or {}).get("onlyShift") or ""
    if only:
        return SHIFT_WHO.get(only, only.title())
    if winners:
        return "AJ"
    return "AJ + Courtney"

def giveaway_owner(g, winners=False):
    return giveaway_who(g, winners=winners)

def giveaway_shifts(g, fallback):
    if (g or {}).get("id") == JONAS_ID:
        return list(JONAS_SHIFTS)
    return fallback

def http(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/json,application/rss+xml,*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def txt(s):
    s = re.sub(r"<script.*?</script>|<style.*?</style>", " ", s or "", flags=re.S | re.I)
    s = re.sub(r"<br\s*/?>", "\n", s, flags=re.I)
    s = re.sub(r"<[^>]+>", " ", s)
    s = html.unescape(html.unescape(s))
    return re.sub(r"[ \t\r\f\v]+", " ", s).strip()


def norm(s):
    return re.sub(r"[^a-z0-9 ]+", " ", (s or "").lower().replace("&", " and ")).strip()


def slugify(s):
    return re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")[:60]


def hhmm(s):
    m = re.search(r"(\d{1,2})(?::(\d\d))?\s*([ap])\.?\s*m\.?", s or "", re.I)
    if not m:
        if re.search(r"\bnoon\b", s or "", re.I):
            return "12:00"
        return ""
    h, mi, ap = int(m.group(1)), int(m.group(2) or 0), m.group(3).lower()
    if h == 12:
        h = 0
    if ap == "p":
        h += 12
    return f"{h:02d}:{mi:02d}"


def load(path, default):
    try:
        with open(path) as f:
            return json.load(f)
    except Exception:
        return default


def save(path, doc):
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(doc, f, indent=1, ensure_ascii=False)
    os.replace(tmp, path)


# ---------------------------------------------------------------- Northern Express
def nx_calendar(today, report):
    end = today + timedelta(days=HORIZON - 1)
    url = f"{NX}/calendar/ajax/in-range/{today.isoformat()}/{end.isoformat()}/"
    rows = []
    try:
        doc = json.loads(http(url, 30))
        s = doc.get("new_events") or ""
        for m in re.finditer(r'<p><a href="(/calendar/(\d{4})/(\d\d)/(\d\d)/([^"/]+)/)"><b>(.*?)</b>(.*?)</a></p>', s, re.S):
            parts = [p.strip() for p in txt(m.group(7)).split("\n") if p.strip()]
            tm = hhmm(parts[0]) if parts else ""
            venue = parts[-1] if parts and (len(parts) > 1 or not tm) else ""
            rows.append({"date": f"{m.group(2)}-{m.group(3)}-{m.group(4)}", "slug": m.group(5), "url": NX + m.group(1),
                         "title": txt(m.group(6)).strip('"“” '), "time": tm, "timeText": parts[0] if parts and tm else "", "venue": venue})
        report["calendar"] = {"status": "ok" if rows else "empty", "count": len(rows), "url": url}
    except Exception as e:
        report["calendar"] = {"status": "failed", "error": type(e).__name__, "count": 0, "url": url}
    return rows


def nx_detail(url):
    page = http(url, 20)
    i = page.find('id="calendarDetailBox"')
    box = page[i:i + 20000] if i >= 0 else page
    h5 = re.search(r"<h5[^>]*>(.*?)</h5>", box, re.S)
    lines = [l.strip() for l in txt(h5.group(1)).split("\n") if l.strip()] if h5 else []
    body = box[h5.end():] if h5 else box
    body = body.split('class="fluid eventDetailShare"')[0]
    paras = [txt(p) for p in re.findall(r"<p[^>]*>(.*?)</p>", body, re.S)]
    desc = " ".join(p for p in paras if p).strip()
    more = re.search(r'<a href="(https?://[^"]+)"[^>]*>\s*Click here for more information', body)
    out = {"desc": desc[:600], "lines": lines[:6], "moreUrl": html.unescape(more.group(1)) if more else ""}
    # h5 lines: weekday date | time | venue | category | price (category/price optional)
    if len(lines) >= 4:
        out["category"] = lines[3]
    if len(lines) >= 5:
        out["price"] = lines[4]
    if not out["desc"]:
        md = re.search(r'<meta name="description" content="([^"]*)"', page)
        if md:
            out["desc"] = txt(md.group(1))[:600]
    return out


def nx_news(today, report):
    url = f"{NX}/news/rss/"
    items = []
    try:
        x = http(url, 20)
        for it in re.findall(r"<item>(.*?)</item>", x, re.S):
            g = lambda t: (re.search(rf"<{t}>(.*?)</{t}>", it, re.S) or [None, ""])[1]
            title, link, pub = txt(g("title")), txt(g("link")), g("pubDate").strip()
            try:
                pdt = parsedate_to_datetime(pub).astimezone(ET)
            except Exception:
                pdt = None
            if not title or not link:
                continue
            age = (today - pdt.date()).days if pdt else None
            if age is not None and age > NEWS_DAYS:
                continue
            summ = txt(g("description"))
            summ = re.sub(r"\s+", " ", summ)
            cut = summ[:260]
            if len(summ) > 260:
                cut = cut.rsplit(" ", 1)[0] + "…"
            sect = (re.search(r"/news/([^/]+)/", link) or [None, "news"])[1]
            items.append({"id": "nxn-" + slugify(link.rstrip("/").rsplit("/", 1)[-1]), "title": title, "url": link.replace("://northernexpress.com", "://www.northernexpress.com"),
                          "pub": pdt.date().isoformat() if pdt else "", "section": sect, "summary": cut, "source": "Northern Express", "sourceId": "northern-express-news"})
        report["news"] = {"status": "ok" if items else "empty", "count": len(items), "url": url}
    except Exception as e:
        report["news"] = {"status": "failed", "error": type(e).__name__, "count": 0, "url": url}
    return items


CONCERT_RX = re.compile(r"\b(concert|band|live music|symphony|orchestra|philharmonic|phils|choir|choirs|chorale|jazz|quartet|trio|ensemble|singer|songwriter|bluegrass|caroling|carolers|recital|unplugged|acoustic|dj\b|music)", re.I)
COMEDY_RX = re.compile(r"\b(comedy|comedian|stand[- ]?up|improv)\b", re.I)


def nx_kind(title, cat, desc, live_urls, url):
    blob = f"{title} {desc}"
    if COMEDY_RX.search(title) or (cat and COMEDY_RX.search(cat)):
        return "Community", "comedy"
    if url in live_urls or (cat and re.search(r"music", cat, re.I)) or CONCERT_RX.search(title):
        return "Concert", "music"
    if re.search(r"exhibit|exhibition|gallery|art\b|arts\b|artists|museum|photograph|paint", blob, re.I):
        return "Community", "arts"
    if re.search(r"fundrais|donat|toy drive|give a kid|giving|charity|benefit|sock campaign|mitten", blob, re.I):
        return "Community", "giving"
    if re.search(r"christmas|holiday|santa|sleighbell|lights|winter|market|bazaar|open house|parade|nutcracker|ebenezer", blob, re.I):
        return "Community", "holiday"
    if re.search(r"theat|play\b|musical|ballet|dance|film|movie|reading|author|book", blob, re.I):
        return "Community", "stage"
    return "Community", "local"


WHY = {"comedy": "Comedy night up north: tease it for the weekend.", "music": "Local live music listeners can catch.",
       "arts": "Arts happening worth a quick mention.", "giving": "Community giving: easy feel-good mention.",
       "holiday": "Holiday happening listeners ask about.", "stage": "Stage and books: something to do up north.",
       "local": "Community happening up north."}


def collapse_nx(rows):
    """Recurring listings (exhibits, daily markets) collapse to one series item; one-offs stay as-is."""
    series = {}
    for r in rows:
        k = (norm(r["title"]), norm(r["venue"]))
        series.setdefault(k, []).append(r)
    out = []
    for k, L in series.items():
        L.sort(key=lambda r: (r["date"], r["time"]))
        first = dict(L[0])
        first["dates"] = sorted({r["date"] for r in L})
        first["slugBase"] = re.sub(r"-\d+$", "", first["slug"])
        out.append(first)
    return out


# ---------------------------------------------------------------- station items
def daterange(a, b):
    d = a
    while d <= b:
        yield d
        d += timedelta(days=1)


def fmt_t(t):
    try:
        h, m = map(int, t.split(":"))
    except Exception:
        return t
    return f"{(h % 12) or 12}{':%02d' % m if m else ''}{'pm' if h >= 12 else 'am'}"


def station_items(src, today, report):
    out = []
    gdoc = load(os.path.join(src, "giveaways.json"), {})
    glink = PAGES + "giveaways.json"
    n = 0
    for g in gdoc.get("giveaways") or []:
        if not g or g.get("active") is False or g.get("id") == "gv-secret-santa":
            continue
        try:
            start = date.fromisoformat(g.get("start") or "")
        except Exception:
            continue
        end = date.fromisoformat(g["end"]) if g.get("end") else start
        ev = date.fromisoformat(g["event"]) if g.get("event") else None
        win_from = max(start, (ev - timedelta(days=15)) if ev else start, today)   # time-limited: only the final ~15-day window
        typ = "Contest" if (g.get("type") == "contest" or re.search(r"contest", (g.get("name") or "") + (g.get("short") or ""), re.I)) else "Giveaway"
        acts = [a for a in (g.get("activationTimes") or []) if re.match(r"^\d\d:\d\d$", str(a))]
        kw = g.get("keywords") or {}
        kwtxt = ", ".join(f"{v}" for v in kw.values() if v) if isinstance(kw, dict) else ""
        how = ("Text keyword " + kwtxt) if kwtxt else ("Text the keyword given on air" if re.search(r"keyword", g.get("notes") or "", re.I) else "")
        shifts = [g["onlyShift"]] if g.get("onlyShift") else ["all"]
        desc = (g.get("prize") or g.get("notes") or "").strip()
        for d in daterange(win_from, end):
            n += 1
            out.append({"id": f"{g['id']}-{d.isoformat()}", "type": typ, "group": "z93", "title": f"{g.get('short') or g.get('name')} giveaway" if typ == "Giveaway" else (g.get("short") or g.get("name")),
                        "date": d.isoformat(), "time": acts[0] if acts else "", "activations": acts, "how": how,
                        "where": "On air · Z93 studio line" if g.get("studioLine") else "On air · Z93",
                        "who": giveaway_who(g),
                        "why": (f"{g.get('pairs')} pairs up for grabs" if g.get("pairs") else "Station giveaway") + (f"; winners {datetime.fromisoformat(g['announce']).strftime('%a %b %-d')}" if g.get("announce") else "") + ".",
                        "desc": desc, "url": g.get("url") or glink, "sources": ["z93-giveaways"], "shifts": giveaway_shifts(g, shifts), "owner": giveaway_owner(g), "ownerEditable": True,
                        "seriesId": g["id"], "eventDate": g.get("event") or ""})
        if g.get("announce"):
            a = date.fromisoformat(g["announce"])
            if today <= a <= today + timedelta(days=HORIZON - 1):
                out.append({"id": f"{g['id']}-winners", "type": typ, "group": "z93", "title": f"{g.get('short') or g.get('name')}: announce winners",
                            "date": a.isoformat(), "time": "", "activations": [], "how": "", "where": "On air · Z93", "who": giveaway_who(g, winners=True),
                            "why": g.get("announceText") or "Winners announced on air.", "desc": g.get("announceText") or desc,
                            "url": g.get("url") or glink, "sources": ["z93-giveaways"], "shifts": giveaway_shifts(g, shifts), "owner": giveaway_owner(g, winners=True), "ownerEditable": True, "seriesId": g["id"]})
                n += 1
    report["giveaways"] = {"status": "ok", "count": n, "url": glink}
    # Secret Santa: weekday Crosstalk announcements from giveaways.json start/end (Mon Nov 30 -> Tue Dec 8)
    ss = next((g for g in gdoc.get("giveaways") or [] if g.get("id") == "gv-secret-santa"), {}) or {}
    def _ss_d(key, fallback):
        try:
            return date.fromisoformat(ss.get(key) or "")
        except Exception:
            return fallback
    ss_start, ss_end = _ss_d("start", date(2026, 11, 30)), _ss_d("end", date(2026, 12, 8))
    ss_days = [d for d in daterange(ss_start, ss_end) if d.weekday() < 5]
    k = 0
    for i, d in enumerate(ss_days, 1):
        if d < today:
            continue
        k += 1
        prizes = ss.get("dailyPrizes") or ss.get("prizesByDay") or {}
        raw = (prizes.get(d.isoformat()) if isinstance(prizes, dict) else "") or ""
        def _fmt_ss_prize(raw):
            if not raw:
                return ""
            if isinstance(raw, str):
                return raw
            if isinstance(raw, dict):
                sponsor = str(raw.get("sponsor") or "").strip()
                prize = str(raw.get("prize") or raw.get("title") or "").strip()
                label = ", ".join(p for p in (sponsor, prize) if p)
                sn = str(raw.get("secretSanta") or "").strip(); wn = str(raw.get("winner") or "").strip()
                wl = (sn + " for " + wn) if (sn and wn) else (wn or sn)
                if wl:
                    label = "Today's Secret Santa: " + wl + (" — " + label if label else "")
                bits = [label] if label else []
                if raw.get("winnerPicked") or str(raw.get("status") or "") == "Winner picked":
                    bits.append("Winner picked")
                return " — ".join(bits)
            return str(raw)
        prize = _fmt_ss_prize(raw)
        bonus = (ss.get("bonusPrize") or ss.get("bonus") or "All winners also get a Two on the Town 2027 discount card.").strip()
        why = ((prize.rstrip(".") + ". " + bonus) if prize.startswith("Today's Secret Santa:") else (("Today's prize: " + prize + ". " + bonus) if prize else ("Announce it and call today's daily winner. " + bonus))).strip()
        desc = (ss.get("notes") or "Secret Santa announcement in the Cross Talk segment.").strip()
        if prize:
            desc = prize + (" — " + bonus if bonus else "") + " — " + desc
        out.append({"id": f"gv-secret-santa-{d.isoformat()}", "type": "Event", "group": "z93", "title": "Secret Santa announcement",
                    "date": d.isoformat(), "time": "09:30", "activations": [], "how": "Listeners nominate someone at Z93 Hits dot com",
                    "where": "On air · Cross Talk", "who": "AJ + Courtney", "why": why,
                    "desc": desc,
                    "url": PAGES + "giveaways.json", "sources": ["z93-giveaways"], "shifts": ["truce", "courtney"], "owner": "AJ + Courtney", "ownerEditable": True,
                    "seriesId": "gv-secret-santa", "series": {"day": i, "of": len(ss_days), "ends": ss_days[-1].isoformat()}})
    report["secretSanta"] = {"status": "ok", "count": k, "days": [d.isoformat() for d in ss_days]}
    # guests + manual events
    gu = load(os.path.join(src, "guests.json"), {}).get("guests") or []
    for g in gu:
        if not g or g.get("active") is False or not g.get("date"):
            continue
        out.append({"id": "gu-" + str(g.get("id") or slugify(g.get("name"))), "type": "Guest", "group": "z93", "title": g.get("name") or "Guest", "date": g["date"],
                    "time": (g.get("time") or "")[:5], "where": "Z93 studio", "who": g.get("name") or "", "why": g.get("role") or "In-studio guest.",
                    "desc": g.get("note") or "", "url": g.get("url") or PAGES + "guests.json", "sources": ["z93-guests"], "shifts": [g["onlyShift"]] if g.get("onlyShift") else ["all"]})
    report["guests"] = {"status": "ok", "count": len([g for g in gu if g and g.get("date")])}
    ev = load(os.path.join(src, "events.json"), {}).get("events") or []
    tmap = {"giveaway": "Giveaway", "contest": "Contest", "concert": "Concert", "remote": "Appearance-Remote", "appearance": "Appearance-Remote", "guest": "Guest"}
    for e in ev:
        if not e or not e.get("date"):
            continue
        out.append({"id": "ev-" + str(e.get("id")), "type": tmap.get(str(e.get("type") or "").lower(), "Community"), "group": "z93", "title": e.get("title") or "Event",
                    "date": e["date"], "time": (e.get("time") or "")[:5], "endTime": (e.get("endTime") or "")[:5], "where": e.get("where") or "", "who": e.get("who") or "Z93",
                    "why": e.get("why") or "", "desc": e.get("note") or "", "url": e.get("url") or PAGES + "events.json", "sources": ["z93-events"],
                    "shifts": [e["onlyShift"]] if e.get("onlyShift") else ["all"]})
    report["manualEvents"] = {"status": "ok", "count": len([e for e in ev if e and e.get("date")])}
    return out


# ---------------------------------------------------------------- concerts.json
CSRC = {"venue-page": "venue-page", "interlochen": "interlochen", "city-opera-house": "city-opera-house", "alluvion": "alluvion", "little-river": "little-river",
        "odawa": "odawa", "glcfa": "glca", "northern-express": "northern-express", "ticketmaster": "ticketmaster", "tour-tracker": "tour-tracker", "venue-ical": "venue-ical"}


def concert_items(src, today, report):
    doc = load(os.path.join(src, "concerts.json"), {})
    out = []
    for s in doc.get("shows") or []:
        try:
            d = date.fromisoformat(s.get("date") or "")
        except Exception:
            continue
        if d < today or d > today + timedelta(days=HORIZON - 1):
            continue
        srcs = [CSRC.get(x, x) for x in (s.get("sources") or [s.get("source") or "concerts"])]
        if "venue-page" in srcs and re.search(r"fillmore", s.get("venue") or "", re.I):
            srcs = ["fillmore" if x == "venue-page" else x for x in srcs]
        if "venue-page" in srcs and re.search(r"lansing center", s.get("venue") or "", re.I):
            srcs = ["lansing-center" if x == "venue-page" else x for x in srcs]
        nm = s.get("artist") or s.get("title")
        out.append({"id": s["id"], "type": "Concert", "group": "concerts", "title": s.get("title") or nm, "date": s["date"], "time": s.get("time") or "",
                    "where": ", ".join(x for x in [s.get("venue"), s.get("city")] if x), "who": nm, "why": (s.get("why") or "").capitalize() + ("." if s.get("why") else ""),
                    "desc": "", "url": s.get("url") or s.get("ticketUrl") or "", "ticketUrl": s.get("ticketUrl") or "", "sources": srcs, "shifts": ["all"],
                    "region": s.get("region") or "", "onSale": s.get("onSale") or "", "onSaleSoon": bool(s.get("onSaleSoon")), "announcedAt": s.get("announcedAt") or "",
                    "inRotation": bool(s.get("inRotation")), "kind": s.get("kind") or ""})
    report["concerts"] = {"status": "ok" if out else "empty", "count": len(out), "file": "concerts.json", "updated": doc.get("updated") or ""}
    return out


# ---------------------------------------------------------------- hide / dedupe / track
def load_hidden(src):
    return [h for h in (load(os.path.join(src, "concerts-hidden.json"), {}).get("hidden") or []) if isinstance(h, dict)]


def is_hidden(hidden, it):
    nt = norm(it.get("title"))
    for h in hidden:
        if h.get("id") and h["id"] == it["id"]:
            return True
        ht = norm(h.get("title") or "")
        if ht and ht in nt and (not h.get("date") or h["date"] == it.get("date")) and (not h.get("venue") or norm(h["venue"])[:10] in norm(it.get("where"))):
            return True
    return False


STOP = {"the", "a", "an", "and", "of", "with", "at", "in", "presents", "by", "live", "featuring", "show", "concert", "tour", "night", "tickets"}


def toks(s):
    return {w for w in norm(s).split() if w not in STOP and len(w) > 1}


def same(a, b):
    if a.get("url") and a.get("url") == b.get("url"):
        return True
    if a["date"] != b["date"]:
        return False
    x, y = toks(a["title"]), toks(b["title"])
    if not x or not y:
        return False
    if len(x & y) / min(len(x), len(y)) < 0.6:
        return False
    va, vb = norm(a.get("where"))[:10], norm(b.get("where"))[:10]
    return not va or not vb or va[:6] in norm(b.get("where")) or vb[:6] in norm(a.get("where"))


def dedupe(items):
    out = []
    for it in items:
        dup = next((o for o in out if o["group"] != "z93" and it["group"] != "z93" and same(o, it)), None)
        if dup is None:
            out.append(it)
            continue
        for s in it["sources"]:
            if s not in dup["sources"]:
                dup["sources"].append(s)
        dup.setdefault("links", [])
        if it.get("url") and it["url"] != dup.get("url") and it["url"] not in dup["links"]:
            dup["links"].append(it["url"])
        for k in ("desc", "time", "who", "category", "price"):
            if it.get(k) and not dup.get(k):
                dup[k] = it[k]
        if it["type"] == "Concert":
            dup["type"] = "Concert"
        dup["dupMerged"] = dup.get("dupMerged", 0) + 1
    return out


def track(src, items, today):
    path = os.path.join(src, "concerts-state.json")
    st = load(path, {})
    ev = st.get("events") or {}
    seen = ev.get("firstSeen") or {}
    base = not seen
    now = datetime.now(ET).isoformat(timespec="seconds")
    new_n = 0
    for it in items:
        k = it.get("seriesId") or it["id"]
        if k not in seen:
            seen[k] = ("baseline:" if base else "") + now
        f = seen[k]
        it["firstSeen"] = f.replace("baseline:", "")
        try:
            fdt = datetime.fromisoformat(it["firstSeen"])
            it["newSinceYesterday"] = (not f.startswith("baseline:")) and (datetime.now(ET) - fdt).total_seconds() <= 86400
        except Exception:
            it["newSinceYesterday"] = False
        new_n += it["newSinceYesterday"]
        it.setdefault("announcedAt", it["firstSeen"] if not f.startswith("baseline:") else "")
        it.setdefault("onSaleSoon", False)
    keep = {i.get("seriesId") or i["id"] for i in items}
    seen = {k: v for k, v in seen.items() if k in keep or (re.search(r"(\d{4}-\d{2}-\d{2})", k) or [None, "9999"])[1] >= today.isoformat()}
    st["events"] = {"updated": now, "firstSeen": seen, "note": "Events rebuild (tools/events_build.py): firstSeen per event/series id; 'baseline:' = first run."}
    save(path, st)
    return new_n


# ---------------------------------------------------------------- build
def build(src, today, max_detail, offline=False, prev=None):
    prev = prev or {}
    t0 = time.time()
    report = {"ticketmaster": {"status": "skipped" if not os.environ.get("TICKETMASTER_API_KEY") else "via-concerts", "count": 0}}
    cache_p = os.path.join(src, "events-nx-cache.json")
    cache = load(cache_p, {"version": 1, "detail": {}})
    items, flagged = [], []
    nxr = {}
    rows = [] if offline else nx_calendar(today, nxr)
    news = [] if offline else nx_news(today, nxr)
    if offline:
        rows = cache.get("lastRows") or []
        news = cache.get("lastNews") or []
        nxr = cache.get("lastReport") or {"calendar": {"status": "offline"}}
    else:
        if rows:
            cache["lastRows"] = rows
        if news:
            cache["lastNews"] = news
        if not rows:
            rows = cache.get("lastRows") or []
            if rows:
                nxr.setdefault("calendar", {})["fallback"] = "cached rows from last good run"
        if not news:
            oldest = (today - timedelta(days=NEWS_DAYS)).isoformat()
            news = [n for n in cache.get("lastNews") or prev.get("news") or [] if (n.get("pub") or oldest) >= oldest]
            if news:
                nxr.setdefault("news", {})["fallback"] = "news from last good run"
    series = collapse_nx(rows)
    conc = load(os.path.join(src, "concerts.json"), {})
    live_urls = {s.get("url") for s in conc.get("shows") or [] if "northern-express" in (s.get("sources") or [])}
    # detail pages: cached; soonest uncached first; polite spacing
    fetched = 0
    det = cache.setdefault("detail", {})
    for r in sorted(series, key=lambda r: r["date"]):
        key = r["slugBase"]
        if key in det or offline or fetched >= max_detail:
            continue
        try:
            det[key] = dict(nx_detail(r["url"]), at=datetime.now(ET).isoformat(timespec="seconds"))
        except Exception as e:
            det[key] = {"error": type(e).__name__, "at": datetime.now(ET).isoformat(timespec="seconds")}
        fetched += 1
        time.sleep(1.2)
    nxr["detailPages"] = {"fetchedThisRun": fetched, "cached": len(det), "max": max_detail}
    for r in series:
        d = det.get(r["slugBase"]) or {}
        desc, cat = d.get("desc") or "", d.get("category") or ""
        typ, tag = nx_kind(r["title"], cat, desc, live_urls, r["url"])
        future = [x for x in r["dates"] if x >= today.isoformat()]
        if not future:
            continue
        dates = future
        it = {"id": "nx-" + slugify(r["slugBase"]), "type": typ, "tag": tag, "group": "concerts" if typ == "Concert" else "community",
              "title": r["title"], "date": dates[0], "time": r["time"], "where": r["venue"] if r["venue"] and r["venue"].lower() != "see web site" else "",
              "who": (r["title"].split(" - ")[0].split(":")[0].strip() if tag == "comedy" else (r["title"] if typ == "Concert" else "")),
              "why": WHY[tag], "desc": desc, "category": cat, "price": d.get("price") or "", "url": r["url"], "moreUrl": d.get("moreUrl") or "",
              "sources": ["northern-express"], "shifts": ["all"]}
        if len(dates) > 1:
            it["series"] = {"dates": len(dates), "through": dates[-1]}
            it["endDate"] = dates[-1]
        if not it["who"]:
            it["who"] = "Listed by Northern Express"
        items.append(it)
    if not rows and not offline:      # no calendar and no cache (e.g. a new machine): keep the previous feed's Northern Express events
        items = [{k: v for k, v in i.items() if k != "flags"} for i in prev.get("items") or [] if str(i.get("id") or "").startswith("nx-")]
        if items:
            nxr.setdefault("calendar", {})["fallback"] = "events from the previous events-feed.json"
    nxr["calendarSeries"] = len(items)
    items += concert_items(src, today, report)
    items += station_items(src, today, report)
    hidden = load_hidden(src)
    before = len(items)
    items = [i for i in items if not is_hidden(hidden, i)]
    report["hidden"] = {"file": "concerts-hidden.json", "entries": len(hidden), "removed": before - len(items)}
    # past + horizon
    lo, hi = today.isoformat(), (today + timedelta(days=HORIZON - 1)).isoformat()
    items = [i for i in items if i.get("date") and lo <= (i.get("endDate") or i["date"]) and i["date"] <= hi]
    items.sort(key=lambda i: (i["group"] != "z93", i["date"], i.get("time") or "99:99"))
    items = dedupe(items)
    for i in items:
        if i["type"] not in TYPES:
            i["type"] = "Community"
        i.setdefault("time", "")
        for k in ("where", "who", "why", "desc", "url"):
            i[k] = (i.get(k) or "").strip()
        f = []
        if not i.get("date"):
            f.append("no-date")
        if not i["desc"]:
            f.append("no-description")
        if not i["url"]:
            f.append("no-link")
        if f:
            i["flags"] = f
            flagged.append({"id": i["id"], "title": i["title"], "date": i.get("date") or "", "flags": f, "url": i["url"]})
    try:
        new_n = track(src, items, today)
    except Exception as e:
        new_n = 0
        report["tracking"] = {"status": "failed", "error": type(e).__name__}
    items.sort(key=lambda i: (i["date"], i.get("time") or "99:99", i["title"]))
    report["northernExpress"] = nxr
    cache["lastReport"] = nxr
    save(cache_p, cache)
    by_src, by_type = {}, {}
    for i in items:
        by_type[i["type"]] = by_type.get(i["type"], 0) + 1
        for s in i["sources"]:
            by_src[s] = by_src.get(s, 0) + 1
    return {"version": 1, "build": BUILD, "updated": datetime.now(ET).isoformat(timespec="seconds"), "today": today.isoformat(), "horizonDays": HORIZON,
            "horizonEnd": hi, "types": list(TYPES), "counts": {"items": len(items), "bySource": by_src, "byType": by_type, "news": len(news), "flagged": len(flagged),
            "newSinceYesterday": new_n}, "sources": report, "items": items, "news": news, "flagged": flagged,
            "note": "Built by tools/events_build.py. Every item links to the page it came from; Z93 items link to the station's own data file.",
            "tookSec": round(time.time() - t0, 1)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default="/workspace/hot-sheet")
    ap.add_argument("--out", default="")
    ap.add_argument("--max-detail", type=int, default=40)
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--today", default="")
    ap.add_argument("--strict", action="store_true")
    a = ap.parse_args()
    out = a.out or os.path.join(a.src, "events-feed.json")
    today = date.fromisoformat(a.today) if a.today else datetime.now(ET).date()
    try:
        doc = build(a.src, today, a.max_detail, a.offline, prev=load(out, {}))
    except Exception as e:
        print(f"events_build: failed ({type(e).__name__}: {e}); keeping the previous {os.path.basename(out)}", file=sys.stderr)
        return 1 if a.strict else 0
    if not doc["items"]:
        print("events_build: no items; keeping the previous file", file=sys.stderr)
        return 1 if a.strict else 0
    save(out, doc)
    c = doc["counts"]
    print(f"events: {c['items']} items, {c['news']} news, {c['flagged']} flagged in {doc['tookSec']}s -> {out}")
    print("  by type:", json.dumps(c["byType"]))
    print("  by source:", json.dumps(c["bySource"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
