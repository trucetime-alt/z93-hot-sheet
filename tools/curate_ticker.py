#!/usr/bin/env python3
"""Curate local + national headlines for the Z93 Hot Sheet.

Pulls Traverse City / northern Michigan and national feeds, keeps a rolling
24-hour window, dedupes stories across sources, and scores them for a
weekday morning show. Writes ticker.json for the app.

Run (safe to run several times a day):
  python3 /workspace/hot-sheet/tools/curate_ticker.py
"""
from __future__ import annotations

import hashlib, html, json, os, re, ssl, sys, time, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path
from xml.etree import ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parent))
try:
    import audience            # which stories fit a station's listeners (stations/<id>-audience.json)
except Exception as _e:        # an older copy of the tools without it still builds the ticker
    print(f"  ! audience: {type(_e).__name__}: {_e}", file=sys.stderr)
    audience = None

SRC = Path(os.environ.get("HS_SRC") or "/workspace/hot-sheet")  # round 1: fixed root so the staged copy writes the live files once promoted
FEED_DIR = SRC / "feed"   # shared news feed for Hot Sheet: feed/YYYY-MM-DD.json
OUT = SRC / "ticker.json"
CACHE = SRC / "ticker-cache.json"
SHEET = SRC / "latest-hot-sheet.json"
TZ = timezone(timedelta(hours=-5))  # America/New_York standard; DST handled via system when formatting
WINDOW_H = 24
SOFT_LOCAL_H = 36
UA = ("Mozilla/5.0 (compatible; Z93HotSheet/1.0; "
      "+https://trucetime-alt.github.io/z93-hot-sheet/)")
CTX = ssl.create_default_context()

# ---------------- feeds ----------------
LOCAL_FEEDS = [
    {"name": "UpNorthLive", "kind": "rss", "url": "https://upnorthlive.com/news/local.rss"},
    {"name": "IPR", "kind": "rss", "url": "https://www.interlochenpublicradio.org/ipr-news.rss"},
    {"name": "9&10", "kind": "910", "url": "https://www.9and10news.com/latest/"},
    {"name": "Record-Eagle", "kind": "rss", "url": "https://www.record-eagle.com/search/?f=rss&t=article&c=news&l=50&s=start_time&sd=desc"},
    {"name": "MLive", "kind": "rss", "url": "https://www.mlive.com/arc/outboundfeeds/rss/category/news/?outputType=xml", "filter": "local"},
    {"name": "Google News Local", "kind": "rss",
     "url": "https://news.google.com/rss/search?q=when:1d+(%22Traverse+City%22+OR+%22northern+Michigan%22+OR+Petoskey+OR+Cadillac+OR+Gaylord+OR+Charlevoix+OR+Leelanau+OR+%22Grand+Traverse%22+OR+Kingsley+OR+Mancelona)&hl=en-US&gl=US&ceid=US:en"},
]
NATIONAL_FEEDS = [
    {"name": "ABC News", "kind": "rss", "url": "https://abcnews.com/abcnews/usheadlines"},
    {"name": "NYT", "kind": "rss", "url": "https://rss.nytimes.com/services/xml/rss/nyt/US.xml"},
    {"name": "Fox News", "kind": "rss", "url": "https://moxie.foxnews.com/google-publisher/us.xml"},
    {"name": "NPR", "kind": "rss", "url": "https://feeds.npr.org/1001/rss.xml"},
    {"name": "CBS", "kind": "rss", "url": "https://www.cbsnews.com/latest/rss/us"},
    {"name": "NBC", "kind": "rss", "url": "https://feeds.nbcnews.com/nbcnews/public/news"},
    {"name": "BBC", "kind": "rss", "url": "https://feeds.bbci.co.uk/news/world/us_and_canada/rss.xml"},
    {"name": "Google News US", "kind": "rss",
     "url": "https://news.google.com/rss/headlines/section/topic/NATION?hl=en-US&gl=US&ceid=US:en"},
]

LOCAL_PLACES = re.compile(
    r"\b(traverse city|grand traverse|leelanau|antrim county|benzie|kalkaska|wexford|"
    r"charlevoix|emmet county|cheboygan|otsego|crawford county|manistee|petoskey|"
    r"harbor springs|boyne city|boyne mountain|boyne falls|grayling|elk rapids|"
    r"interlochen|mancelona|frankfort|beulah|thompsonville|crystal mountain|"
    r"glen arbor|northport|suttons bay|old mission|cherry capital|\btvc\b|tcaps|"
    r"garfield township|east bay township|west bay|boardman lake|peninsula township|"
    r"mackinac|mackinaw|sault ste|northern michigan|up north|acme township|"
    r"blair township|cherryland|northwest michigan|nwmh|munson medical|"
    r"northwestern michigan college|sleeping bear|point betsie|torch lake|"
    r"elk lake|walloon|horton bay|kingsley schools|kingsley high|kingsley stags)\b",
    re.I,
)
# short town names that also match cars, resorts, first names, other states
AMBIGUOUS_PLACE = re.compile(r"\b(cadillac|gaylord|kingsley|acme|blair|empire|honor|alden|boyne)\b", re.I)
MI_CONTEXT = re.compile(r"\b(michigan|mich\.|northern michigan|up north|grand traverse|n\.\s*mich)\b", re.I)
MICHIGAN = re.compile(r"\b(michigan|lions|wolverines|spartans|\bmsu\b|\bum\b|mhsaa)\b", re.I)

# newsrooms here, whose headlines often leave the town out
LOCAL_OUTLETS = {"9and10News.com", "9 & 10 News", "Cadillac News", "The Ticker", "Traverse City Ticker", "Leelanau Ticker",
                 "Traverse City Record-Eagle", "MyNorth.com", "Petoskey News-Review"}

def is_local_place(blob: str) -> bool:
    if LOCAL_PLACES.search(blob):
        # reject known false friends
        if re.search(r"gaylord national|cadillac f1|cadillac cts|cadillac escalade|"
                     r"cadillac lyriq|stake in cadillac|pastor kingsley", blob, re.I):
            return False
        return True
    m = AMBIGUOUS_PLACE.search(blob)
    if m and MI_CONTEXT.search(blob):
        if re.search(r"gaylord national|cadillac f1|pastor kingsley", blob, re.I):
            return False
        return True
    return False

RELEVANT = [
    ("weather", re.compile(r"\b(weather|forecast|snow(?:storm|fall)?|blizzard|ice storm|wind chill|flood(?:ing)?|tornado|lake effect|winter storm|frost warning|hard freeze)\b", re.I), 16, "WEATHER"),
    ("roads", re.compile(r"\b(road|roads|highway|i-75|us-31|m-72|m-22|mdot|traffic|closure|crash|accident|pileup|ferry|bridge|airport|ground stop|flight|tvc)\b", re.I), 14, "ROADS"),
    ("schools", re.compile(r"\b(school|schools|closings?|tcaps|students?|teachers?|classrooms?|bus )\b", re.I), 14, "SCHOOLS"),
    ("sports", re.compile(r"\b(lions|wolverines|spartans|mhsaa|playoff|championship|kingsley|football|basketball|hockey|baseball|softball)\b", re.I), 12, "SPORTS"),
    ("community", re.compile(r"\b(festival|parade|tree lighting|holiday|thanksgiving|christmas|community|buck pole|light up|farmers market|charity|fundraiser)\b", re.I), 12, "LOCAL"),
    ("entertainment", re.compile(r"\b(concert|tour|album|movie|film|tv show|celebrity|grammy|oscar|jonas|gta|music|comedy)\b", re.I), 8, "NATIONAL"),
    ("viral", re.compile(r"\b(viral|rescued|surprise|heartwarming|odd |unusual|record-breaking|record )\b", re.I), 8, "NATIONAL"),
    ("money", re.compile(r"\b(jobs?|hiring|unemployment|housing market|rent prices?|grocery prices?|inflation|wages?|gas prices?)\b", re.I), 8, "NATIONAL"),
]

CRIME_GORE = re.compile(
    r"\b(murder(?:ed|s)?|homicide|stabbed|stabbing|shot and killed|shooting death|"
    r"officers? shot|suspect dead|bomb case|bombing|explosive device|placed (?:a |the )?bomb|"
    r"bomb (?:threat|scare|plot|near|at)|bodies? found|dismember|"
    r"decapitat|rape|raped|sexual assault|sexual abuse|sexual misconduct|sexual harassment|"
    r"abuse allegations?|verbal abuse|accused of .{0,40}abuse|child porn|autopsy|gruesome|graphic video|"
    r"mass shooting|deaths? of (?:her|his|their|the)(?: \w+)? children|"
    r"retrial .{0,40}deaths?)\b", re.I)
FATAL = re.compile(r"\b(killed|suspect dead|fatal(ly)?|death toll|deaths of)\b", re.I)
POLITICS_FIGHT = re.compile(
    r"\b(trump|biden|trudeau|kamala(?: harris)?|vance|newsom|maga|"
    r"democrat(?:ic|s)?|republican(?:s)?|\bgop\b|impeach|"
    r"far-right|far-left|partisan|culture war|slams|rips|blasts|feud with|rant)\b", re.I)
# Tighter than POLITICS_FIGHT: music column should not lead with politicians or abuse/sex allegations.
# (POLITICS_FIGHT also has slams/rips/blasts, which are common in album reviews.)
MUSIC_AVOID_POLITICS = re.compile(
    r"\b(trump|biden|trudeau|kamala(?: harris)?|vance|newsom|maga|"
    r"democrat(?:ic|s)?|republican(?:s)?|\bgop\b|impeach|"
    r"prime minister|white house|congress(?:ional)?|\bsenator\b|\bgovernor\b|"
    r"far-right|far-left|partisan|culture war|"
    # v59h: avoid list also covers war / international conflict / terror stories that mention a pop star
    r"mossad|israel\w*|palestin\w*|gaza|hamas|hezbollah|ukrain\w*|russia\w*|kremlin|putin|zelensk\w*|"
    r"terror\w*|isis|jihad\w*|attack plot|bomb plot|warship|missile|airstrikes?|troops|military|wartime)\b", re.I)
MUSIC_AVOID_ABUSE = re.compile(
    r"\b(rape|raped|sexual assault|sexually assaulted|sexual abuse|sexual misconduct|"
    r"sexual harassment|sex crime|indecent assault|child porn|"
    r"abuse allegations?|verbal abuse|jealous rages?|accused of .{0,60}(?:abuse|assault|rape)|"
    # v59h: criminal-court stories read as allegations on air even when the headline doesn't say so
    r"russell brand|accusers?|criminal trial|sex(?:ual)? (?:offen[cs]es?|charges?)|questioned .{0,40}court|testif\w* .{0,30}(?:trial|court))\b", re.I)

def music_avoid(blob: str) -> str | None:
    """Why this item should stay out of the music column, or None if it is fine."""
    if MUSIC_AVOID_ABUSE.search(blob or ""):
        return "avoid: abuse or sexual allegations"
    if MUSIC_AVOID_POLITICS.search(blob or ""):
        return "avoid: politician / politics"
    return None
LOCAL_CIVIC = re.compile(
    r"\b(county|township|city commission|city council|millage|clerk|drain commissioner|"
    r"school board|election results|voters?|ballot)\b", re.I)
STOCK = re.compile(
    r"\b(dow jones|s&p 500|s&p500|nasdaq|stock market|wall street|futures rise|futures fall|"
    r"shares (?:surge|jump|plunge|fall|rally)|equity markets?|closing bell)\b", re.I)
PROMO = re.compile(r"\b(joins good day|sponsored|watch live(?: at| &| and)|listen live|on demand|gaylord national(?: resort)?|book your stay|holiday (?:package|getaway))\b", re.I)

STOP = set("this that with from they have been were will about after after your their what when were said than then into over also just more most some been could would should after before where which while after".split())


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def et_iso(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    # format in America/New_York via zoneinfo if available
    try:
        from zoneinfo import ZoneInfo
        local = dt.astimezone(ZoneInfo("America/New_York"))
    except Exception:
        local = dt.astimezone(TZ)
    return local.isoformat(timespec="seconds")


def et_label(dt: datetime | None = None) -> str:
    dt = dt or now_utc()
    try:
        from zoneinfo import ZoneInfo
        local = dt.astimezone(ZoneInfo("America/New_York"))
    except Exception:
        local = dt.astimezone(TZ)
    h = local.strftime("%-I:%M %p").lstrip("0") if hasattr(time, "strftime") else local.strftime("%I:%M %p").lstrip("0")
    return local.strftime("%Y-%m-%d ") + h + " ET"


def parse_time(val) -> datetime | None:
    if val is None or val == "":
        return None
    if isinstance(val, (int, float)):
        if val > 1e12:
            val = val / 1000.0
        return datetime.fromtimestamp(val, tz=timezone.utc)
    s = str(val).strip()
    if not s:
        return None
    try:
        return parsedate_to_datetime(s).astimezone(timezone.utc)
    except Exception:
        pass
    s2 = s.replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(s2)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def fetch(url: str, timeout: int = 15, retries: int = 1) -> tuple[int, str, bytes]:
    last = None
    for i in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers={
                "User-Agent": UA,
                "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, text/html, */*",
                "Accept-Language": "en-US,en;q=0.9",
            })
            with urllib.request.urlopen(req, timeout=timeout, context=CTX) as r:
                return r.status, r.geturl(), r.read()
        except urllib.error.HTTPError as e:
            last = e
            if e.code in (429, 503, 502) and i < retries:
                time.sleep(2.5 * (i + 1))
                continue
            raise
        except Exception as e:
            last = e
            if i < retries:
                time.sleep(1.2)
                continue
            raise
    raise last



# ---- longer story text: keep 2–4 full sentences (~60-120 words) per story (article prose, not a headline cluster)
DESC_WORDS = 120
DESC_MIN_WORDS = 45          # shorter than this -> try the article page
DESC_CACHE = SRC / "desc-cache.json"
DESC_BUDGET_S = 75           # total time we may spend fetching article pages per run
DESC_MAX_FETCH = 70


def clean_text(t: str) -> str:
    t = re.sub(r"(?is)<(script|style|noscript)\b.*?</\1>", " ", t or "")
    t = re.sub(r"<[^>]+>", " ", t)
    t = html.unescape(t)
    t = re.sub(r"\s+", " ", t).strip()
    t = re.sub(r"\s*(Read more|Continue reading|Click here|Sign up|Subscribe)\b.*$", "", t, flags=re.I) if len(t) > 400 else t
    return t


_ABBR_RE = re.compile(
    r"(?i)\b(?:Mr|Mrs|Ms|Mx|Dr|Rep|Sen|Gov|Gen|Lt|Col|St|Jr|Sr|Inc|Ltd|Co|vs|etc|Prof|Rev|"
    r"Sgt|Capt|Ave|Blvd|Rd|Dept|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|"
    r"Ala|Ariz|Calif|Colo|Conn|Fla|Ga|Ill|Ind|Kan|Ky|La|Mass|Md|Mich|Minn|Miss|Mo|"
    r"Mont|Neb|Nev|Okla|Ore|Pa|Tenn|Tex|Va|Vt|Wash|Wis|Wyo|U\.S|U\.N|D\.C|N\.Y|L\.A)\."
)
_INITIAL_RE = re.compile(r"\b([A-Z])\.")


def sentences_of(t: str) -> list[str]:
    t = (t or "").strip()
    if not t:
        return []
    hold: list[str] = []

    def _stash(m: re.Match) -> str:
        hold.append(m.group(0))
        return f"\x00{len(hold) - 1}\x00"

    prot = _ABBR_RE.sub(_stash, t)
    prot = _INITIAL_RE.sub(_stash, prot)
    parts = re.split(r"(?<=[.!?])(?:['\"”')\]]+)?\s+", prot)
    out = []
    for p in parts:
        p = re.sub(r"\x00(\d+)\x00", lambda m: hold[int(m.group(1))], p).strip()
        if p:
            out.append(p)
    return out


def is_prose(t: str) -> bool:
    """True when the text looks like real sentences, not a glued-together headline cluster."""
    t = (t or "").strip()
    if not t:
        return False
    sents = sentences_of(t)
    if len(sents) >= 2:
        return True
    if len(sents) == 1 and t[-1:] in ".!?" and len(t.split()) >= 20:
        return True
    return False


_CODE_RE = re.compile(r"function\s*\(|=>|&&|\|\||===|!==|\bvar\s+\w+\s*=|\bthis\.\w+\s*=|[{};]\s*[{};]|\w+\(\w*\)\s*\{")


def looks_like_code(t: str) -> bool:
    """True when scraped text is page JavaScript/CSS rather than article prose."""
    t = t or ""
    if not t:
        return False
    if len(_CODE_RE.findall(t)) >= 2:
        return True
    sym = sum(t.count(c) for c in "{}();=|&[]")
    return len(t) > 40 and sym / len(t) > 0.04


def desc_quality(t: str) -> tuple:
    """Rank a description so real sentences beat a longer headline cluster."""
    t = (t or "").strip()
    if looks_like_code(t):
        return (-1, 0, 0)
    sents = sentences_of(t)
    return (1 if is_prose(t) else 0, min(len(sents), 4), len(t.split()))


def desc_needs_enrichment(desc: str) -> bool:
    """Fetch the article page when the RSS/cluster text is short or is not 2–4 real sentences."""
    d = desc or ""
    w = len(d.split())
    if w < DESC_MIN_WORDS:
        return True
    if not is_prose(d):
        return True
    if len(sentences_of(d)) < 2:
        return True
    return False


def trim_words(t: str, n: int = DESC_WORDS) -> str:
    """Keep 2–4 complete sentences within n words. Never cut mid-sentence or add a dangling ellipsis."""
    t = clean_text(t)
    if not t:
        return t
    sents = sentences_of(t)
    parts, words = [], 0
    for s in sents:
        sw = len(s.split())
        if parts and words + sw > n:
            # still take a second sentence if we only have one and it fits a modest overflow
            if len(parts) == 1 and words + sw <= int(n * 1.25):
                parts.append(s)
            break
        if not parts and sw > n:
            # first sentence is longer than the budget: keep a real sentence whole;
            # cap headline-cluster / no-period text at n words, no dangling ellipsis
            if s[-1:] in ".!?" and is_prose(s):
                return s
            return " ".join(s.split()[:n])
        parts.append(s)
        words += sw
        if len(parts) >= 4 and words >= 60:
            break
    if parts:
        return " ".join(parts).strip()
    w = t.split()
    return t if len(w) <= n else " ".join(w[:n])


def clip_chars(t: str, n: int = 1200) -> str:
    """Hard cap for raw RSS storage; prefer a sentence end, never a mid-word cut."""
    t = t or ""
    if len(t) <= n:
        return t
    cut = t[:n]
    m = list(re.finditer(r"[.!?]+(?:['\"”')\]]+)?(?=\s|$)", cut))
    if m:
        return cut[: m[-1].end()].strip()
    return cut.rsplit(" ", 1)[0].rstrip(",;:—- ")


def article_text(page: str) -> str:
    """og:description / meta description first, then the first real paragraph(s). Cleaned, deduped."""
    parts = []
    for pat in (r'<meta[^>]+property=["\']og:description["\'][^>]+content=["\']([^"\']+)["\']',
                r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:description["\']',
                r'<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']+)["\']'):
        m = re.search(pat, page, re.I)
        if m:
            parts.append(clean_text(m.group(1)))
            break
    body = page
    m = re.search(r"(?is)<article\b.*?</article>", page)
    if m:
        body = m.group(0)
    paras = [clean_text(x) for x in re.findall(r"(?is)<p\b[^>]*>(.*?)</p>", body)]
    paras = [x for x in paras if len(x.split()) >= 12 and not re.search(r"(?i)cookie|subscribe|sign up|newsletter|copyright|all rights|advertis|follow us|download our app", x)]
    for x in paras[:3]:
        if parts and (x[:60] in parts[0] or parts[0][:60] in x):
            if len(x) > len(parts[0]):
                parts[0] = x
            continue
        parts.append(x)
        if len(" ".join(parts).split()) >= DESC_WORDS * 0.8:
            break
    return trim_words(" ".join(parts), DESC_WORDS)


# ---------------- freshness (v59h): every item carries its publish date; old ones are flagged, very old ones dropped ----
# Why: a May tour-dates article surfaced on Nov 23 with nothing saying it was old. Rules:
#   * every item out of this script carries pub (YYYY-MM-DD ET), ageDays and old (ageDays >= OLD_DAYS)
#   * an RSS date can be a re-publish/update stamp; when we load the article page anyway we read its real
#     datePublished (article:published_time / JSON-LD / parsely / sailthru) and, if it's older, we trust the page
#   * older than MAX_AGE_DAYS -> dropped everywhere (picks, more, pool, alt); older than OLD_DAYS -> never a pick
#   * no date at all -> kept only below the picks, flagged undated so the app says "date ?"
OLD_DAYS = 3.0
MAX_AGE_DAYS = 14.0
PUBDATE_CACHE = SRC / "pubdate-cache.json"
PUBDATE_BUDGET_S = 35
PUBDATE_MAX_FETCH = 40
_PUB_PATS = [
    r'<meta[^>]+(?:property|name|itemprop)=["\'](?:article:published_time|og:article:published_time|datePublished|parsely-pub-date|sailthru\.date|pubdate|publish-date|publication_date|dc\.date|DC\.date\.issued)["\'][^>]*content=["\']([^"\']+)["\']',
    r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name|itemprop)=["\'](?:article:published_time|datePublished|parsely-pub-date|sailthru\.date|pubdate|publish-date)["\']',
    r'"datePublished"\s*:\s*"([^"]+)"',
]
_PUB_CACHE: dict | None = None


def page_pub_date(page: str) -> datetime | None:
    """The article's own publish date from its HTML (not the feed's stamp). Meta tags first, then the FIRST JSON-LD
    datePublished (the page's main article; video/listing pages carry many more for related items further down)."""
    for pat in _PUB_PATS:
        for m in re.finditer(pat, page[:2_000_000], re.I):
            dt = parse_time(m.group(1).strip())
            if dt and datetime(2000, 1, 1, tzinfo=timezone.utc) < dt < now_utc() + timedelta(days=1):
                return dt
    return None


def pub_cache() -> dict:
    global _PUB_CACHE
    if _PUB_CACHE is None:
        try:
            _PUB_CACHE = json.loads(PUBDATE_CACHE.read_text()) if PUBDATE_CACHE.exists() else {}
        except Exception:
            _PUB_CACHE = {}
    return _PUB_CACHE


def pub_cache_save() -> None:
    c = pub_cache()
    if len(c) > 900:
        for k in list(c)[:-600]:
            c.pop(k, None)
    try:
        PUBDATE_CACHE.write_text(json.dumps(c, ensure_ascii=False))
    except Exception:
        pass


def stamp(o: dict, now: datetime) -> dict:
    """Adds pub / pubLabel / ageDays / old / undated to an output item, from its atMs."""
    ms = o.get("atMs")
    if not ms:
        o.update(pub=None, pubLabel="", ageDays=None, old=False, undated=True)
        return o
    at = datetime.fromtimestamp(ms / 1000, tz=timezone.utc)
    loc = at.astimezone(TZ)
    age = max(0.0, (now - at).total_seconds() / 86400)
    o.update(pub=loc.strftime("%Y-%m-%d"), pubLabel=loc.strftime("%b %-d"), ageDays=round(age, 2), old=age >= OLD_DAYS, undated=False)
    return o


def _set_at(o: dict, at: datetime) -> None:
    o["at"] = et_iso(at)
    o["atMs"] = int(at.timestamp() * 1000)


def verify_dates(doc: dict, now: datetime) -> dict:
    """Check the article page's own publish date for shown items with a publisher link (Google News links can't be
    read without JS). Cached by link; time-boxed; fail-soft."""
    stats = {"checked": 0, "cached": 0, "redated": 0, "skipped": 0, "errors": 0}
    cache = pub_cache()
    t0 = time.time()
    todo = []
    for scope in ("music", "local", "national"):
        sec = doc.get(scope) or {}
        todo += (sec.get("picks") or []) + (sec.get("more") or [])[:15]
    for it in todo:
        link = it.get("link") or ""
        host = urllib.parse.urlparse(link).netloc
        if not link.startswith("http") or "news.google.com" in host:
            continue
        if link in cache:
            stats["cached"] += 1
        elif stats["checked"] >= PUBDATE_MAX_FETCH or time.time() - t0 > PUBDATE_BUDGET_S:
            stats["skipped"] += 1
            continue
        else:
            stats["checked"] += 1
            try:
                _st, _u, raw = fetch(link, timeout=8, retries=0)
                dt = page_pub_date(raw[:2_000_000].decode("utf-8", "replace"))
                cache[link] = dt.isoformat() if dt else ""
            except Exception:
                cache[link] = ""
                stats["errors"] += 1
            time.sleep(0.25)
        dt = parse_time(cache.get(link)) if cache.get(link) else None
        if dt and it.get("atMs") and dt.timestamp() * 1000 < it["atMs"] - 36 * 3600e3:
            it["feedAt"] = it.get("at")
            _set_at(it, dt)
            it["dateSrc"] = "page"
            it["redated"] = True
            stats["redated"] += 1
    pub_cache_save()
    return stats


def apply_freshness(doc: dict, now: datetime) -> dict:
    """Stamp every item, drop the too-old, keep old/undated out of the picks and refill picks with fresh items."""
    stats = {"dropped": [], "demoted": [], "undated": 0, "old": 0}
    for scope in ("local", "national", "music", "gossip"):
        sec = doc.get(scope)
        if not isinstance(sec, dict):
            continue
        for bucket in ("picks", "more", "pool", "alt"):
            L = sec.get(bucket)
            if not isinstance(L, list):
                continue
            keep = []
            for o in L:
                stamp(o, now)
                if o["ageDays"] is not None and o["ageDays"] > MAX_AGE_DAYS:
                    stats["dropped"].append({"scope": scope, "bucket": bucket, "title": o.get("title"), "pub": o.get("pub"),
                                             "source": o.get("source"), "ageDays": round(o["ageDays"], 1)})
                    continue
                stats["undated"] += 1 if o.get("undated") else 0
                stats["old"] += 1 if o.get("old") else 0
                keep.append(o)
            sec[bucket] = keep
        picks, more = sec.get("picks"), sec.get("more")
        if isinstance(picks, list) and isinstance(more, list):
            bad = [o for o in picks if (o.get("old") or o.get("undated")) and not o.get("pin") and "Hot Sheet" not in (o.get("sources") or [])]
            if bad:
                for o in bad:
                    stats["demoted"].append({"scope": scope, "title": o.get("title"), "pub": o.get("pub"), "undated": bool(o.get("undated"))})
                n = len(picks)
                picks = [o for o in picks if o not in bad]
                fresh = [o for o in more if not o.get("old") and not o.get("undated") and not o.get("offpick")]
                while len(picks) < n and fresh:
                    f = fresh.pop(0)
                    more.remove(f)
                    picks.append(f)
                sec["picks"] = picks
                sec["more"] = bad + more
    return stats


# ---------------- music de-dup (v59h): one entry per artist per kind of story ("one Bruno Mars tour item is enough") ----
TOPIC_BUCKETS = [
    ("tour", re.compile(r"\b(tour|tours|touring|tickets?|concerts?|tour dates|residency|stadium|presales?|on[- ]sale|setlist|headlin\w+ show|dates? announced|adds? (?:new )?(?:dates|shows))\b", re.I)),
    ("awards", re.compile(r"\b(grammys?|cmas?|amas?|vmas?|awards?|nominat\w+|nominees?)\b", re.I)),
    ("chart", re.compile(r"\b(billboard|charts?|hot 100|airplay|no\. ?1|number one|#1|tops|debuts at)\b", re.I)),
    ("release", re.compile(r"\b(new (?:album|single|song|music|video)|album|single|music video|releases?|drops|deluxe|tracklist|ep)\b", re.I)),
]


def topic_bucket(title: str) -> str | None:
    for name, rx in TOPIC_BUCKETS:
        if rx.search(title or ""):
            return name
    return None


def dedupe_music(out: list[dict]) -> tuple[list[dict], int]:
    """out is ranked best-first. Same lead artist + same kind of story collapses to one entry: it takes the best rank
    in the group, but shows the NEWEST dated source's title/link (other outlets ride along as sources/votes)."""
    groups: dict = {}
    order = []
    for cl in out:
        arts = cl.get("artists") or []
        b = topic_bucket(cl.get("title") or "")
        key = (arts[0].lower(), b) if arts and b else ("#", id(cl))
        if key not in groups:
            groups[key] = [cl]
            order.append(key)
        else:
            groups[key].append(cl)
    res, merged = [], 0
    for key in order:
        g = groups[key]
        if len(g) == 1:
            res.append(g[0])
            continue
        merged += len(g) - 1
        best = g[0]
        newest = max(g, key=lambda c: c["at"].timestamp() if c.get("at") else 0)
        win = dict(best)
        if newest is not best:
            for k in ("title", "link", "at", "desc", "source", "raw"):
                if newest.get(k):
                    win[k] = newest[k]
        srcs = []
        for c in g:
            for x in c.get("sources") or []:
                if x not in srcs:
                    srcs.append(x)
        win["sources"] = srcs
        win["votes"] = max(c.get("votes") or 1 for c in g) + len(g) - 1
        win["collapsed"] = len(g) - 1
        res.append(win)
    return res, merged


def enrich_descriptions(doc: dict) -> dict:
    """Fail-soft: fill in longer descriptions for picks and top 'more' items. Cached by link, polite, time-boxed."""
    stats = {"fetched": 0, "ok": 0, "cached": 0, "skipped": 0, "errors": 0}
    try:
        cache = json.loads(DESC_CACHE.read_text()) if DESC_CACHE.exists() else {}
    except Exception:
        cache = {}
    t0 = time.time()
    todo = []
    for scope in ("local", "national", "music"):
        sec = doc.get(scope) or {}
        for it in (sec.get("picks") or []) + (sec.get("more") or []):
            if not it.get("link") or not desc_needs_enrichment(it.get("desc") or ""):
                continue
            todo.append(it)
    seen_links = set()
    for it in todo:
        link = it["link"]
        if link in seen_links:
            continue
        seen_links.add(link)
        if link in cache:
            if cache[link] and looks_like_code(cache[link]):
                cache[link] = ""
            if cache[link]:
                it["desc"] = cache[link]
            stats["cached"] += 1
            continue
        host = urllib.parse.urlparse(link).netloc
        if "news.google.com" in host or not link.startswith("http") or stats["fetched"] >= DESC_MAX_FETCH or time.time() - t0 > DESC_BUDGET_S:
            stats["skipped"] += 1
            continue
        stats["fetched"] += 1
        try:
            _st, _url, raw = fetch(link, timeout=8, retries=0)
            _pg = raw[:600_000].decode("utf-8", "replace")
            text = article_text(_pg)
            try:
                _dt = page_pub_date(_pg)
                if _dt:                      # only a hit is cached here; a miss gets a full-page look in verify_dates
                    pub_cache()[link] = _dt.isoformat()
            except Exception:
                pass
            if text and desc_quality(text) > desc_quality(it.get("desc") or ""):
                it["desc"] = trim_words(text, DESC_WORDS)
                cache[link] = it["desc"]
                stats["ok"] += 1
            elif text and is_prose(text):
                cache[link] = trim_words(text, DESC_WORDS)
            else:
                cache[link] = ""
        except Exception:
            cache[link] = ""
            stats["errors"] += 1
        time.sleep(0.25)
    for scope in ("local", "national", "music"):   # same story, same text across scopes
        sec = doc.get(scope) or {}
        for it in (sec.get("picks") or []) + (sec.get("more") or []):
            if it.get("link") and cache.get(it["link"]) and desc_quality(cache[it["link"]]) > desc_quality(it.get("desc") or ""):
                it["desc"] = cache[it["link"]]
    if len(cache) > 600:
        cache = dict(list(cache.items())[-400:])
    try:
        DESC_CACHE.write_text(json.dumps(cache, ensure_ascii=False))
    except Exception:
        pass
    return stats


def localname(tag: str) -> str:
    return tag.split("}", 1)[-1] if tag and tag.startswith("{") else (tag or "")


def child(el, *names):
    names = set(names)
    for c in list(el):
        if localname(c.tag) in names:
            return c
    return None


def text_of(el, *names) -> str:
    c = child(el, *names)
    if c is None:
        return ""
    return " ".join((c.text or "").split())


def link_of(el) -> str:
    # rss: <link>url</link> or atom: <link href>
    for c in list(el):
        if localname(c.tag) != "link":
            continue
        href = (c.get("href") or "").strip()
        if href:
            rel = (c.get("rel") or "alternate").lower()
            typ = (c.get("type") or "")
            if rel in ("alternate", "") or typ.startswith("text/html") or not typ:
                return href
        if c.text and c.text.strip().startswith("http"):
            return c.text.strip()
    return ""


def source_of(el) -> str:
    c = child(el, "source")
    if c is None:
        return ""
    return " ".join((c.text or "").split())


def parse_rss(data: bytes, default_src: str) -> list[dict]:
    # strip leading junk / utf-8 bom
    raw = data.lstrip(b"\xef\xbb\xbf \t\r\n")
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        # sometimes HTML entities break things; retry after a loose fix
        raw = re.sub(rb"&(?!#?\w+;)", b"&amp;", raw)
        root = ET.fromstring(raw)
    items = [e for e in root.iter() if localname(e.tag) in ("item", "entry")]
    out = []
    for el in items:
        title = html.unescape(text_of(el, "title"))
        link = link_of(el)
        guid = text_of(el, "guid", "id")
        if not link and guid.startswith("http"):
            link = guid
        desc = html.unescape(text_of(el, "description", "summary"))
        if desc:
            desc = re.sub(r"<[^>]+>", " ", desc)
            desc = html.unescape(re.sub(r"\s+", " ", desc)).strip()
        when = (text_of(el, "pubDate", "published", "updated", "date")
                or (child(el, "date") and (child(el, "date").text or "")))
        # dc:date often has a namespaced tag already covered by localname in text_of? text_of only looks at children names
        if not when:
            for c in list(el):
                if localname(c.tag) in ("date", "pubDate", "published", "updated"):
                    when = (c.text or "").strip()
                    break
        src = source_of(el) or default_src
        # Google News titles: "Headline - Source"
        t = title
        if src and t.endswith(" - " + src):
            t = t[: -(len(src) + 3)].strip()
        else:
            m = re.search(r"\s+-\s+([A-Z][\w .&'-]{2,40})$", t)
            if m and default_src.startswith("Google"):
                src = m.group(1).strip() or src
                t = t[: m.start()].strip()
        if not t:
            continue
        out.append({
            "title": t,
            "link": link,
            "at": parse_time(when),
            "src": src,
            "desc": clip_chars(desc, 1200),
        })
    return out


def parse_910(data: bytes) -> list[dict]:
    text = data.decode("utf-8", "replace")
    hrefs = re.findall(r'href="((?:https://www\.9and10news\.com)?/(?:sports/)?20\d{2}/\d{2}/\d{2}/[^"]+/)"', text)
    titles = [html.unescape(t) for t in re.findall(r'"headlines"\s*:\s*\{\s*"basic"\s*:\s*"((?:\\.|[^"\\])*)"', text)]
    def slugify(t):
        t = html.unescape(t).lower()
        t = re.sub(r"[^a-z0-9]+", "-", t).strip("-")
        return t
    title_by_slug = {}
    for t in titles:
        try:
            t2 = bytes(t, "utf-8").decode("unicode_escape")
        except Exception:
            t2 = t
        title_by_slug[slugify(t2)] = t2
    seen, out = set(), []
    for h in hrefs:
        path = re.sub(r"^https://www\.9and10news\.com", "", h)
        if path in seen:
            continue
        seen.add(path)
        m = re.search(r"/(20\d{2})/(\d{2})/(\d{2})/([^/]+)/?$", path)
        if not m:
            continue
        y, mo, d, slug = m.group(1), m.group(2), m.group(3), m.group(4)
        title = title_by_slug.get(slug)
        if not title:
            # closest slug start
            for s, t in title_by_slug.items():
                if s.startswith(slug[:40]) or slug.startswith(s[:40]):
                    title = t
                    break
        if not title:
            title = slug.replace("-", " ").strip().capitalize()
            title = re.sub(r"\b([a-z])", lambda m: m.group(1).upper(), title.lower()) if False else title
            # title-case slug words, keep small words
            words = slug.split("-")
            small = {"a", "an", "the", "and", "or", "of", "to", "for", "in", "on", "at", "with", "from"}
            title = " ".join(w.upper() if w in {"tvc", "faa", "mhsaa"} else (w if i and w in small else w.capitalize())
                             for i, w in enumerate(words))
        if title.strip().lower() in {"alert bar", "advertisement"}:
            continue
        try:
            from zoneinfo import ZoneInfo
            at = datetime(int(y), int(mo), int(d), 12, 0, tzinfo=ZoneInfo("America/New_York")).astimezone(timezone.utc)
        except Exception:
            at = datetime(int(y), int(mo), int(d), 17, 0, tzinfo=timezone.utc)
        out.append({
            "title": title.strip(),
            "link": "https://www.9and10news.com" + path,
            "at": at,
            "src": "9&10",
            "desc": "",
        })
    return out


def parse_sheet() -> list[dict]:
    if not SHEET.is_file():
        return []
    try:
        doc = json.loads(SHEET.read_text())
    except Exception:
        return []
    buzz = (doc.get("buzz") or {}).get("content") or ""
    buzz = re.sub(r"<br\s*/?>", "\n", buzz, flags=re.I)
    buzz = re.sub(r"<[^>]+>", "", buzz)
    updated = ((doc.get("weather") or {}).get("updated")
               or (doc.get("weather") or {}).get("pulled"))
    at = parse_time(updated) or now_utc()
    cur = None
    out = []
    for line in buzz.splitlines():
        m = re.match(r"^\s*━+\s*(.+?)\s*━+\s*$", line)
        if m:
            cur = m.group(1).upper().strip()
            continue
        st = re.match(r"^\s*\d+\)\s+(.+)$", line)
        if st and cur in {"LOCAL", "SPORTS", "NATIONAL"}:
            title = re.sub(r"\s*🔊\s*$", "", st.group(1)).strip()
            out.append({
                "title": title,
                "link": "",
                "at": at,
                "src": "Hot Sheet",
                "desc": "",
                "group": cur,
            })
    return out


def norm_title(t: str) -> str:
    t = html.unescape(t or "").lower()
    t = re.sub(r"\s+", " ", t)
    t = re.sub(r"[^a-z0-9 ]+", "", t)
    return t.strip()


def title_key(t: str) -> str:
    words = [w for w in norm_title(t).split() if len(w) > 3 and w not in STOP]
    return " ".join(words[:6])


def tokens(t: str) -> set[str]:
    return {w for w in norm_title(t).split() if len(w) > 3 and w not in STOP}


def similar(a: str, b: str) -> bool:
    ka, kb = title_key(a), title_key(b)
    if ka and ka == kb:
        return True
    ta, tb = tokens(a), tokens(b)
    if not ta or not tb:
        return False
    inter = len(ta & tb)
    if inter >= 4:
        return True
    j = inter / len(ta | tb)
    return j >= 0.62 and inter >= 3


def age_hours(at: datetime | None, now: datetime) -> float:
    if not at:
        return 20.0
    return max(0.0, (now - at).total_seconds() / 3600.0)


def publishable_link(url: str) -> str:
    """Google News /rss/articles/ URLs do not redirect to the publisher and often hang or blank on phones.
    Prefer a publisher URL when we have one; otherwise use the HTML /articles/ path, which at least loads in a browser."""
    u = (url or "").strip()
    if not u:
        return u
    return u.replace("https://news.google.com/rss/articles/", "https://news.google.com/articles/").replace(
        "http://news.google.com/rss/articles/", "http://news.google.com/articles/")

def prefer_link(items: list[dict]) -> str:
    def rank(it):
        link = it.get("link") or ""
        if "news.google.com" in link:
            return 5
        if it.get("src") in {"UpNorthLive", "9&10", "Record-Eagle", "IPR"}:
            return 0
        if link:
            return 1
        return 9
    items = sorted(items, key=rank)
    return publishable_link(next((i["link"] for i in items if i.get("link")), ""))


def prefer_src(sources: list[str]) -> str:
    for s in ("Record-Eagle", "UpNorthLive", "9&10", "IPR", "MLive", "Hot Sheet"):
        if s in sources:
            return s
    return sources[0] if sources else ""


def score_item(cluster: dict, scope: str, now: datetime) -> tuple[float, str, str]:
    title = cluster["title"]
    blob = title + " " + (cluster.get("desc") or "")
    sources = cluster["sources"]
    votes = len(set(sources) - {"Google News Local", "Google News US"})
    if votes < 1:
        votes = len(set(sources))
    # google counts as a weak extra vote if another source is already there? already merged
    pts = 0.0
    why = []
    if votes >= 2:
        pts += 28 * (votes - 1)
        why.append(f"{votes} sources")
    age = age_hours(cluster.get("at"), now)
    if age <= 3:
        pts += 22; why.append("fresh")
    elif age <= 8:
        pts += 16
    elif age <= 16:
        pts += 10
    else:
        pts += 4
    local = is_local_place(blob)
    if scope == "local":
        if local:
            pts += 18; why.append("local")
        elif MICHIGAN.search(blob):
            pts += 6
        else:
            pts -= 8  # weakly local at best
    else:
        if local:
            pts += 14; why.append("local angle")
        elif re.search(r"\bmichigan\b", blob, re.I):
            pts += 8; why.append("Michigan")
    tag = "LOCAL" if scope == "local" else "NATIONAL"
    for name, rx, bonus, tname in RELEVANT:
        if rx.search(blob):
            pts += bonus
            why.append(name)
            if name in {"weather", "roads", "schools", "sports"}:
                tag = tname
            break
    if CRIME_GORE.search(blob):
        pts -= 42
        why.append("downranked: graphic crime")
    elif FATAL.search(blob) and re.search(r"\b(crash|shooting|stab|homicide|killed)\b", blob, re.I):
        pts -= 16
        why.append("downranked: fatality")
    if STOCK.search(blob):
        pts -= 36
        why.append("downranked: markets")
    if POLITICS_FIGHT.search(blob) and not (scope == "local" and LOCAL_CIVIC.search(blob)):
        # local civic + a party name is OK; national fight is not a show lead
        if not LOCAL_CIVIC.search(blob):
            pts -= 30
            why.append("downranked: political fight")
    if PROMO.search(blob):
        pts -= 24
        why.append("promo")
    return pts, " · ".join(why) or "headline", tag


def cluster_items(items: list[dict], now: datetime, hard_h: float, soft_h: float) -> list[dict]:
    # keep if published or last-seen within soft window; hard window used later
    usable = []
    for it in items:
        at = it.get("at")
        age = age_hours(at, now)
        if at and age > soft_h and age < 200:
            continue
        if not it.get("title"):
            continue
        usable.append(it)
    clusters: list[dict] = []
    for it in usable:
        found = None
        for cl in clusters:
            if similar(cl["title"], it["title"]):
                found = cl
                break
        if not found:
            found = {
                "title": it["title"],
                "link": it.get("link") or "",
                "at": it.get("at"),
                "sources": [],
                "desc": it.get("desc") or "",
                "raw": [],
            }
            clusters.append(found)
        found["raw"].append(it)
        src = it.get("src") or ""
        if src and src not in found["sources"]:
            found["sources"].append(src)
        if it.get("at") and (not found["at"] or it["at"] > found["at"]):
            found["at"] = it["at"]
            # prefer a more recent title if it's not worse
            if len(it["title"]) >= 20:
                found["title"] = it["title"]
        if it.get("desc") and desc_quality(it["desc"]) > desc_quality(found.get("desc") or ""):
            found["desc"] = it["desc"]
    # drop clusters whose newest time is older than hard window, unless Hot Sheet sourced (today's show)
    kept = []
    for cl in clusters:
        age = age_hours(cl.get("at"), now)
        if "Hot Sheet" in cl["sources"]:
            kept.append(cl)
        elif age <= hard_h:
            kept.append(cl)
        elif age <= soft_h and len(cl["sources"]) >= 2:
            kept.append(cl)
    for cl in kept:
        cl["link"] = prefer_link(cl["raw"])
        cl["source"] = prefer_src(cl["sources"])
        cl["votes"] = len(set(cl["sources"]) - {"Google News Local", "Google News US"}) or len(cl["sources"])
        # google-only still counts as 1
    return kept


def sid(prefix: str, title: str) -> str:
    h = hashlib.sha1(title_key(title).encode() or title.lower().encode()).hexdigest()[:10]
    return f"{prefix}-{h}"


def audience_fit(aud: dict | None, title: str, desc: str, scope: str) -> tuple[float, list[str], str]:
    return audience.fit(aud, title, desc, scope) if audience and aud else (0.0, [], "")


def pack(clusters: list[dict], scope: str, now: datetime, n_picks: int = 12, aud: dict | None = None) -> tuple[list[dict], list[dict], list[dict]]:
    """aud: a station's rules from audience.load(). clusters is left untouched, so each station can pack the same stories."""
    scored = []
    for cl in clusters:
        blob0 = cl["title"] + " " + (cl.get("desc") or "")
        if topic_match(blob0, "suppressTopics"):
            continue          # curation.json suppressTopics: don't rehash (e.g. Truce's own Ironman story)
        fit_pts, fit_why, drop = audience_fit(aud, cl["title"], cl.get("desc") or "", scope)
        if any(x.get("force_hot") for x in cl.get("raw") or []):
            fit_pts, fit_why, drop = 0.0, [], ""      # Detroit / Michigan scores always run
        if drop == "all":
            continue
        pts, why, tag = score_item(cl, scope, now)
        pts += fit_pts
        why = " · ".join([why] + fit_why)
        cl = dict(cl)
        pin = topic_match(blob0, "pinTopics")
        if pin:
            pts += float(pin.get("boost", 200)); why += (" · " if why else "") + (pin.get("label") or "pinned")
            cl["pin"] = pin.get("label") or "Pinned"; cl["pinIcon"] = pin.get("icon") or ""
            if any(x.get("force_hot") for x in cl.get("raw") or []): pass
        hot, hwhy = trend_flags(cl, scope, now)
        crap = any(x in why for x in ("graphic crime", "markets", "political fight"))
        if drop == "always" or (drop == "picks" and not hot):
            cl["offpick"] = True
        if hot and not crap and not cl.get("offpick"):
            cl["hot"] = True; pts += 400; why += (" · " if why else "") + "🔥 " + hwhy
        if any(r.get("force_hot") for r in cl.get("raw") or []):
            cl["tag"] = "SPORTS"
        cl["score"] = round(pts, 1)
        cl["why"] = why
        cl["tag"] = "SPORTS" if any(r.get("force_hot") for r in cl.get("raw") or []) else tag
        scored.append(cl)
    scored.sort(key=lambda c: (-(2 if c.get("hot") else 1 if c.get("pin") else 0), -c["score"], -(c["at"].timestamp() if c.get("at") else 0)))
    # picks: top 8–12 that aren't heavily downranked
    picks, rest = [], []
    for cl in scored:
        if len(picks) < n_picks and not cl.get("offpick") and (cl.get("hot") or cl.get("pin") or cl["score"] >= 8) and not any(x in cl["why"] for x in ("graphic crime", "markets", "political fight", "fatality")) and "promo" not in cl["why"]:
            picks.append(cl)
        else:
            rest.append(cl)
    if len(picks) < 8:
        for cl in list(rest):
            if len(picks) >= 8:
                break
            if cl.get("offpick") or any(x in cl["why"] for x in ("graphic crime", "markets", "political fight", "fatality", "promo")):
                continue
            picks.append(cl)
            rest.remove(cl)
    rest.sort(key=lambda c: bool(c.get("offpick")))      # stable: off-target stories go below the rest
    # cap more list so the JSON stays lean, but keep a lot of local breadth
    cap = 40 if scope == "local" else 48
    # full ranked pool for the app's 'Get more' (offline-fast): everything below the cutoff, soft-rejected items included,
    # hard blocks (suppressTopics are skipped above; graphic crime) never.
    pool = [c for c in rest[cap:] if "graphic crime" not in (c.get("why") or "")][:POOL_MAX]
    rest = rest[:cap]
    return picks, rest, pool


POOL_MAX = 120


def pool_out(cl: dict, prefix: str) -> dict:
    o = item_out(cl, prefix)
    o["desc"] = trim_words(cl.get("desc") or "", 60)
    o["soft"] = bool(cl.get("offpick")) or any(x in (cl.get("why") or "") for x in ("markets", "political fight", "fatality", "promo"))
    return o


# ---- alternate sources for the app's "Get more" (free RSS only; fetched at publish time so the app never needs CORS) ----
GN_TOPIC = "https://news.google.com/rss/headlines/section/topic/{t}?hl=en-US&gl=US&ceid=US:en"
ALT_FEEDS = {
    "local": [
        {"name": "Google News Traverse City", "kind": "rss", "url": "https://news.google.com/rss/search?q=%22Traverse+City%22+when:3d&hl=en-US&gl=US&ceid=US:en"},
        {"name": "Google News Michigan", "kind": "rss", "url": GN_TOPIC.format(t="NATION") .replace("headlines/section/topic/NATION", "search") + "&q=Michigan+news+when:2d"},
        {"name": "Google News Northern MI", "kind": "rss", "url": "https://news.google.com/rss/search?q=%22northern+Michigan%22+OR+Petoskey+OR+Charlevoix+OR+Cadillac+when:5d&hl=en-US&gl=US&ceid=US:en"},
    ],
    "national": [
        {"name": "Google News Top", "kind": "rss", "url": "https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en"},
        {"name": "Google News World", "kind": "rss", "url": GN_TOPIC.format(t="WORLD")},
        {"name": "Google News Sports", "kind": "rss", "url": GN_TOPIC.format(t="SPORTS")},
        {"name": "CNN", "kind": "rss", "url": "http://rss.cnn.com/rss/cnn_topstories.rss"},
        {"name": "USA Today", "kind": "rss", "url": "http://rssfeeds.usatoday.com/usatodaycomnation-topstories"},
    ],
    "gossip": [
        {"name": "Google News Entertainment", "kind": "rss", "url": GN_TOPIC.format(t="ENTERTAINMENT")},
        {"name": "TMZ", "kind": "rss", "url": "https://www.tmz.com/rss.xml"},
        {"name": "People", "kind": "rss", "url": "https://people.com/feed/"},
    ],
    "music": [
        {"name": "Google News Music", "kind": "rss", "url": "https://news.google.com/rss/search?q=music+news+when:2d&hl=en-US&gl=US&ceid=US:en"},
    ],
}


def build_alt(doc: dict, now: datetime, budget_s: float = 50.0, aud: dict | None = None, raw: dict | None = None) -> dict:
    """raw: filled with {scope: [items]} before any audience rule, for the sister stations' own lists (station_alt)."""
    t0 = time.time()
    have = {}
    for scope in ("local", "national", "music"):
        sec = doc.get(scope) or {}
        have[scope] = {title_key(i.get("title") or "") for k in ("picks", "more", "pool") for i in sec.get(k) or []}
    allhave = set().union(*have.values())
    stats = {}
    for scope, feeds in ALT_FEEDS.items():
        out, seen, fits = [], set(), {}
        for f in feeds:
            if time.time() - t0 > budget_s:
                stats[f["name"]] = "skipped: time budget"
                continue
            items, err, n = pull_feed(f)
            stats[f["name"]] = err or n
            for it in items:
                k = title_key(it.get("title") or "")
                if not k or k in seen or k in allhave or CRIME_GORE.search(it.get("title") or ""):
                    continue
                if topic_match(it["title"] + " " + (it.get("desc") or ""), "suppressTopics"):
                    continue
                if raw is not None:
                    raw.setdefault(scope, []).append(dict(it, src=it.get("src") or f["name"]))
                fit_pts, _why, drop = audience_fit(aud, it["title"], it.get("desc") or "", scope)
                if drop in ("always", "all"):
                    continue
                seen.add(k)
                fits[k] = fit_pts
                at = it.get("at")
                out.append({"id": sid("alt", it["title"]), "title": it["title"], "source": it.get("src") or f["name"], "link": it.get("link") or "",
                            "at": et_iso(at) if at else None, "atMs": int(at.timestamp() * 1000) if at else None,
                            "desc": trim_words(it.get("desc") or "", 60), "alt": True})
            time.sleep(0.5)
        # best fit first, then newest: ten points of fit are worth about four hours
        out.sort(key=lambda x: -((x.get("atMs") or 0) / 3600e3 + fits.get(title_key(x["title"]), 0) * 0.4))
        if scope == "gossip":
            doc["gossip"] = {"alt": out[:30]}
        else:
            doc.setdefault(scope, {})["alt"] = out[:30]
    return stats


BREAKING_KW = re.compile(r"\b(breaking|shooting|shooter|gunman|explosion|evacuat\w+|tornado|tornado warning|earthquake|hurricane|wildfire|"
                         r"power outage|blackout|lockdown|amber alert|plane crash|collapse[sd]?|dies|dead at|killed|hostage|manhunt|"
                         r"state of emergency|school closing|closures?|severe weather|blizzard|ice storm|white house|resigns?|indicted)\b", re.I)


def station_alt(sdoc: dict, raw: dict, aud: dict, now: datetime) -> None:
    """The "Get more" and gossip lists for a sister station, from what build_alt() already fetched."""
    have = {title_key(i.get("title") or "") for s in ("local", "national", "music") for k in ("picks", "more", "pool") for i in (sdoc.get(s) or {}).get(k) or []}
    for scope, items in raw.items():
        rows, seen = [], set()
        for it in items:
            k, at = title_key(it["title"]), it.get("at")
            pts, _why, drop = audience_fit(aud, it["title"], it.get("desc") or "", scope)
            if k in seen or k in have or drop in ("always", "all"):
                continue
            seen.add(k)
            rows.append((-((at.timestamp() if at else 0) / 3600 + pts * 0.4),
                         {"id": sid("alt", it["title"]), "title": it["title"], "source": it["src"], "link": it.get("link") or "",
                          "at": et_iso(at) if at else None, "atMs": int(at.timestamp() * 1000) if at else None,
                          "desc": trim_words(it.get("desc") or "", 60), "alt": True}))
        rows.sort(key=lambda r: r[0])
        sdoc.setdefault(scope, {})["alt"] = [r[1] for r in rows[:30]]


def build_breaking(doc: dict, now: datetime) -> dict:
    """breaking.json: what the app's banner polls. Static-site reality: this file only refreshes when this script runs
    (publish / routine). The app also re-reads CORS-friendly RSS itself every ~5 min during the shift."""
    out = []
    for scope in ("local", "national"):
        sec = doc.get(scope) or {}
        more = sec.get("more") or []
        # crime and deaths stay out of the picks, but a fresh local emergency must still reach the banner
        for it in (sec.get("picks") or []) + [x for x in more[:15] if scope == "local" or not x.get("offpick")] + [x for x in more[15:] + (sec.get("pool") or []) if x.get("offpick") and scope == "local"]:
            title = it.get("title") or ""
            age = age_hours(parse_time(it.get("at")), now) if it.get("at") else 99
            if CRIME_GORE.search(title) or it.get("old") or it.get("undated"):
                continue
            why = ""
            if it.get("hot") and (BREAKING_KW.search(title) or it.get("votes", 1) >= 3) and age <= 6:
                why = "trending + breaking keyword" if BREAKING_KW.search(title) else f"trending · {it.get('votes')} outlets"
            elif it.get("votes", 1) >= 3 and age <= 3:
                why = f"{it['votes']} outlets in {age:.0f}h"
            elif BREAKING_KW.search(title) and it.get("votes", 1) >= 2 and age <= 4:
                why = "breaking keyword · " + str(it.get("votes")) + " outlets"
            elif scope == "local" and BREAKING_KW.search(title) and age <= 3:
                why = "local breaking keyword"
            if why:
                out.append({"id": it["id"], "title": title, "link": it.get("link") or "", "source": it.get("source") or "",
                            "at": it.get("at"), "atMs": it.get("atMs"), "pub": it.get("pub"), "pubLabel": it.get("pubLabel"),
                            "score": it.get("score") or 0, "why": why, "scope": scope})
    seen, uniq = set(), []
    for x in sorted(out, key=lambda x: (-(x["score"]), -(x.get("atMs") or 0))):
        k = title_key(x["title"])
        if k in seen:
            continue
        seen.add(k)
        uniq.append(x)
    return {"version": 1, "updated": et_iso(now), "updatedMs": int(now.timestamp() * 1000), "items": uniq[:8]}


def item_out(cl: dict, prefix: str) -> dict:
    at = cl.get("at")
    return {
        "id": sid(prefix, cl["title"]),
        "title": cl["title"],
        "source": cl.get("source") or (cl.get("sources") or [""])[0],
        "sources": cl.get("sources") or [],
        "votes": cl.get("votes") or 1,
        "at": et_iso(at) if at else None,
        "atMs": int(at.timestamp() * 1000) if at else None,
        "link": publishable_link(cl.get("link") or ""),
        "tag": cl.get("tag") or "",
        "score": cl.get("score") or 0,
        "why": cl.get("why") or "",
        "desc": trim_words(cl.get("desc") or "", DESC_WORDS),
        "hot": bool(cl.get("hot")),
        "pin": cl.get("pin") or "",
        "pinIcon": cl.get("pinIcon") or "",
        "dateSrc": "feed" if at else "",
        **({"offpick": True} if cl.get("offpick") else {}),
        **({"collapsed": cl["collapsed"]} if cl.get("collapsed") else {}),
    }


def load_cache() -> list[dict]:
    if not CACHE.is_file():
        return []
    try:
        doc = json.loads(CACHE.read_text())
        return list(doc.get("items") or [])
    except Exception:
        return []


def save_cache(items: list[dict], now: datetime) -> None:
    # persist a 36h roll so the next run can vote across checks
    cut = now - timedelta(hours=SOFT_LOCAL_H + 4)
    slim = []
    seen = set()
    for it in items:
        at = it.get("at")
        if at and at < cut:
            continue
        key = (it.get("src"), title_key(it.get("title") or ""))
        if key in seen:
            continue
        seen.add(key)
        slim.append({
            "title": it["title"],
            "link": it.get("link") or "",
            "at": at.isoformat() if isinstance(at, datetime) else at,
            "src": it.get("src") or "",
            "desc": clip_chars(it.get("desc") or "", 1200),
        })
    CACHE.write_text(json.dumps({"updated": et_iso(now), "items": slim}, indent=1))


def revive_cache(raw: list[dict]) -> list[dict]:
    out = []
    for it in raw:
        at = parse_time(it.get("at"))
        out.append({
            "title": it.get("title") or "",
            "link": it.get("link") or "",
            "at": at,
            "src": it.get("src") or "",
            "desc": it.get("desc") or "",
        })
    return out


def pull_feed(feed: dict) -> tuple[list[dict], str | None, int]:
    name, kind, url = feed["name"], feed["kind"], feed["url"]
    try:
        status, final, data = fetch(url, retries=1 if "Google" in name or name == "Record-Eagle" else 0)
        if kind == "910":
            items = parse_910(data)
        else:
            items = parse_rss(data, name)
        if feed.get("filter") == "local":
            items = [it for it in items if is_local_place(it["title"] + " " + (it.get("desc") or ""))]
        # stamp default source if parser left Google wrapper
        for it in items:
            if not it.get("src"):
                it["src"] = name
        return items, None, len(items)
    except urllib.error.HTTPError as e:
        return [], f"HTTP {e.code}", 0
    except Exception as e:
        return [], f"{type(e).__name__}: {e}", 0


def write_feed(doc: dict, now: datetime) -> None:
    """Shared news feed (round 1): one file per ET day that Hot Sheet reads instead of its own scan.
    Items: {title,url,source,published,section,local,summary}. Merges with earlier runs the same day (5/9/1)."""
    FEED_DIR.mkdir(parents=True, exist_ok=True)
    day = now.astimezone(TZ).strftime("%Y-%m-%d")
    path = FEED_DIR / f"{day}.json"
    try:
        old = json.loads(path.read_text()).get("items", [])
    except Exception:
        old = []
    items, seen = [], set()
    def push(it):
        key = (it.get("url") or "").split("?")[0] or norm_title(it.get("title") or "")
        if not key or key in seen:
            return
        seen.add(key); items.append(it)
    for scope, local in (("music", False), ("local", True), ("national", False)):
        for bucket in ("picks", "more"):
            for p in (doc.get(scope) or {}).get(bucket, []):
                tag = str(p.get("tag") or "").lower()
                push({"title": p.get("title") or "", "url": p.get("link") or "", "source": p.get("source") or "",
                      "published": p.get("at") or "", "section": "music" if scope == "music" else (tag or scope), "local": local,
                      "summary": (p.get("desc") or "")[:240], "votes": p.get("votes", 1), "pick": bucket == "picks",
                      "pub": p.get("pub"), "old": bool(p.get("old")),
                      **({"tags": p.get("tags") or [], "artists": p.get("artists") or [], "top": bool(p.get("top")), "boost": p.get("boost", 0)} if scope == "music" else {})})
    for it in old:
        push(it)
    out = {"version": 1, "date": day, "updated": et_iso(now), "items": items}
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(out, indent=1, ensure_ascii=False))
    tmp.replace(path)
    print(f"Wrote feed {path} ({len(items)} items)")


# ---------------- music news (v59): current-rotation artists + '90s-to-now nostalgia ----------------
# Free sources only (RSS + Google News RSS). No AI calls, no paid APIs. Fully fail-soft: any problem here
# leaves ticker.json's local/national exactly as before and just omits (or empties) the "music" scope.
MUSIC_FEEDS = [
    {"name": "Billboard", "kind": "rss", "url": "https://www.billboard.com/feed/"},
    {"name": "Billboard Pop", "kind": "rss", "url": "https://www.billboard.com/c/music/pop/feed/", "src": "Billboard"},
    {"name": "Billboard Country", "kind": "rss", "url": "https://www.billboard.com/c/music/country/feed/", "src": "Billboard"},
    {"name": "Rolling Stone", "kind": "rss", "url": "https://www.rollingstone.com/music/feed/"},
    {"name": "Pitchfork", "kind": "rss", "url": "https://pitchfork.com/feed/feed-news/rss"},
    {"name": "Stereogum", "kind": "rss", "url": "https://www.stereogum.com/feed/"},
    {"name": "Consequence", "kind": "rss", "url": "https://consequence.net/feed/"},
    {"name": "NME", "kind": "rss", "url": "https://www.nme.com/news/music/feed"},
    {"name": "SPIN", "kind": "rss", "url": "https://www.spin.com/feed/"},
    {"name": "Uproxx", "kind": "rss", "url": "https://uproxx.com/music/feed/"},
    {"name": "Ultimate Classic Rock", "kind": "rss", "url": "https://ultimateclassicrock.com/feed/", "nostalgia": True},
    {"name": "Variety Music", "kind": "rss", "url": "https://variety.com/v/music/feed/"},
    {"name": "E! News", "kind": "rss", "url": "https://www.eonline.com/syndication/feeds/rssfeeds/topstories.xml", "artist_only": True},
]
MUSIC_CACHE = SRC / "music-cache.json"
MUSIC_WINDOW_H = 48
MUSIC_BUDGET_S = 75           # whole music pass stays under this; anything slower is skipped
GN = "https://news.google.com/rss/search?hl=en-US&gl=US&ceid=US:en&q="

MUSIC_WORDS = re.compile(r"\b(music|song|songs|single|album|albums|ep|tour|tours|concert|concerts|singer|band|rapper|"
                         r"grammys?|billboard|hot 100|chart|charts|streaming|spotify|festival|setlist|lyrics|"
                         r"video|performance|performs|vocalist|record label|duet|collab(?:oration)?)\b", re.I)
NOSTALGIA_RX = re.compile(r"\b(90s|'90s|\u201990s|1990s|nineties|2000s|aughts|y2k|nostalgi\w*|throwback|reunion|"
                          r"reunit\w*|reunite[sd]?|anniversary|anniversaries|20th|25th|30th|re-?release|"
                          r"remaster\w*|deluxe edition|classic album|boy band|girl group|tour reunion|"
                          r"\bTRL\b|napster|limewire|mixtape)\b", re.I)
MUSIC_TOP_RX = re.compile(r"\b(dies|dead|death|passes away|hospitali[sz]ed|arrested|engaged|married|breakup|divorce|pregnan\w*|"
                          r"surprise[- ]?(?:drop|album|release)|new album|new single|tour dates|reunion|super bowl|halftime|"
                          r"grammy nominations?|debuts? at|no\. ?1|number one|cancels?)\b", re.I)
BREAKING_RX = re.compile(r"\b(dies|dead|death|passes away|hospitali[sz]ed|arrested|lawsuit|sues|sued|engaged|"
                         r"married|split|breakup|divorce|pregnan\w*|announces?|announced|surprise[- ]?(?:drop|album|release)|"
                         r"drops|new album|new single|new song|tour dates|tour|cancels?|postpones?|reunion|"
                         r"headline[sr]?|super bowl|halftime|grammy nominations?|wins|no\. ?1|number one|debuts? at|"
                         r"returns?|comeback|collab|feat\.|joins)\b", re.I)
JUNK_MUSIC = re.compile(r"\b(horoscope|giveaway|sponsored|deal of the day|best deals|black friday deals|review:|"
                        r"podcast|crossword|quiz)\b", re.I)
AMBIG_ARTIST = {"sting", "pink", "seal", "train", "journey", "queen", "prince", "muse", "usher", "adele", "cher",
                "madonna", "drake", "future", "common", "chic", "yes", "live", "cake", "korn", "bush", "blur",
                "weezer", "eve", "ice", "ciara", "sia", "lorde", "halsey", "tyga", "miley", "kesha", "sombr",
                "dido", "enya", "beck", "moby", "lizzo", "rosé", "rose", "ros", "melanie", "air", "heart",
                "foreigner", "boston", "kansas", "europe", "chicago", "toto", "rush", "styx", "yes", "genesis",
                "alanis", "nelly", "ne-yo", "akon", "lit", "creed", "smash mouth", "third eye blind"}
SPLIT_ARTIST = re.compile(r"\s*(?:,|&|\band\b(?=\s+[A-Z])|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b|\bx\b|\bvs\.?|\+)\s*", re.I)
KEEP_AND = {"dexter and the moonrocks", "tones and i", "florence and the machine", "hall and oates",
            "simon and garfunkel", "prince and the revolution", "kool and the gang", "earth wind and fire",
            "bell biv devoe", "hootie and the blowfish", "the black eyed peas", "belle and sebastian",
            "bob seger and the silver bullet band", "tom petty and the heartbreakers", "matt and kim"}


def _norm_art(a: str) -> str:
    a = html.unescape(a or "").strip()
    return re.sub(r"\s+", " ", a)


def split_artists(raw: str) -> list[str]:
    raw = _norm_art(raw)
    if not raw or "?" in raw:      # played.json has mangled names like "ROS?"
        return []
    if raw.lower() in KEEP_AND or raw.lower().replace("&", "and") in KEEP_AND:
        return [raw]
    out = []
    for part in SPLIT_ARTIST.split(raw):
        part = part.strip(" .")
        if len(part) >= 3 and not re.fullmatch(r"(the|and|ft|feat)", part, re.I):
            out.append(part)
    return out or [raw]


def write_played_summary(now: datetime) -> int:
    """played-summary.json: tiny public summary (title, artist, plays in 60 days, last play) for the app's played-history check."""
    pl = json.loads((SRC / "played.json").read_text()).get("songs", {})
    cut60 = now - timedelta(days=60)
    rows = []
    for sdoc in pl.values():
        ts = [d for d in (parse_time(t) for t in sdoc.get("plays_at") or []) if d and d >= cut60]
        if ts:
            rows.append({"t": sdoc.get("title") or "", "a": sdoc.get("artist") or "", "n": len(ts), "last": et_iso(max(ts))})
    rows.sort(key=lambda r: -r["n"])
    tmp = SRC / "played-summary.json.tmp"
    tmp.write_text(json.dumps({"updated": et_iso(now), "songs": rows}, ensure_ascii=False, separators=(",", ":")))
    tmp.replace(SRC / "played-summary.json")
    return len(rows)


def load_rotation_artists(now: datetime) -> dict[str, dict]:
    """artist (display name) -> {w: weight, era: newest song year, plays: recent plays}.
    Sources: played.json (what actually aired, last 60 days, recent plays count most) +
    song-db.json / songs.json (the app's song pools, newer songs weigh more)."""
    arts: dict[str, dict] = {}
    aliases = ((audience.load("z93") if audience else {}).get("music") or {}).get("aliases") or {}      # names the play log garbles

    def bump(name: str, w: float, year=None, plays=0):
        for a in split_artists(name):
            k = a.lower()
            d = arts.setdefault(k, {"name": a, "w": 0.0, "year": 0, "plays": 0})
            d["w"] += w
            d["plays"] += plays
            if year and int(year) > d["year"]:
                d["year"] = int(year)

    try:
        if not (SRC / "played.json").exists():      # not in the public repo: the published 60-day summary has the counts
            for r in json.loads((SRC / "played-summary.json").read_text()).get("songs") or []:
                n, last = int(r.get("n") or 0), parse_time(r.get("last"))
                if n and last and last >= now - timedelta(days=60):
                    bump(aliases.get(r.get("a") or "", r.get("a") or ""), n * (1.0 if last >= now - timedelta(days=14) else 0.7), plays=n)
            pl = {}
        else:
            pl = json.loads((SRC / "played.json").read_text()).get("songs", {})
        cut14, cut60 = now - timedelta(days=14), now - timedelta(days=60)
        for s in pl.values():
            recent = old = 0
            for t in s.get("plays_at") or []:
                dt = parse_time(t)
                if not dt or dt < cut60:
                    continue
                if dt >= cut14:
                    recent += 1
                else:
                    old += 1
            if recent or old:
                bump(aliases.get(s.get("artist") or "", s.get("artist") or ""), 2.0 * recent + 0.7 * old, plays=recent + old)
    except Exception as e:
        print(f"  ! music: played.json: {e}", file=sys.stderr)
    try:  # v59: songs played off-system (Spotify etc.) logged in the app's "Log a play" -> manual-plays.json (menu: Export manual plays)
        mp = json.loads((SRC / "manual-plays.json").read_text()).get("plays", [])
        cut14, cut60 = now - timedelta(days=14), now - timedelta(days=60)
        for r in mp:
            dt = parse_time(r.get("at"))
            if dt and dt >= cut60 and r.get("artist"):
                bump(r["artist"], 2.0 if dt >= cut14 else 0.7, plays=1)
    except FileNotFoundError:
        pass
    except Exception as e:
        print(f"  ! music: manual-plays.json: {e}", file=sys.stderr)
    for fn, key in (("song-db.json", "songs"), ("songs.json", "pools")):
        try:
            doc = json.loads((SRC / fn).read_text())
            rows = doc.get(key) or []
            if isinstance(rows, dict):
                rows = [x for v in rows.values() for x in v]
            for s in rows:
                y = s.get("year") or 0
                try:
                    y = int(y)
                except Exception:
                    y = 0
                w = 1.5 if y >= 2020 else 1.1 if y >= 2013 else 0.7 if y >= 2000 else 0.5
                bump(s.get("artist") or "", w, year=y)
        except Exception as e:
            print(f"  ! music: {fn}: {e}", file=sys.stderr)
    return arts


def build_artist_matcher(arts: dict[str, dict]):
    """One compiled regex over all artist names (longest first). Returns match(blob)->list of keys."""
    names = sorted(arts.keys(), key=lambda k: -len(k))
    if not names:
        return lambda blob: []
    parts = [re.escape(n) for n in names]
    rx = re.compile(r"(?<![\w'])(" + "|".join(parts) + r")(?![\w])", re.I)

    def match(blob: str) -> list[str]:
        hits = []
        for m in rx.finditer(blob):
            k = m.group(1).lower()
            if k in hits:
                continue
            if k in AMBIG_ARTIST or len(k) <= 4:
                # common-word / short names need a capitalised hit in the text AND music context
                cap = arts[k]["name"]
                if cap not in blob and cap.title() not in blob:
                    continue
                if not MUSIC_WORDS.search(blob):
                    continue
            hits.append(k)
        return hits
    return match


def music_queries(arts: dict[str, dict]) -> list[dict]:
    top = sorted(arts.values(), key=lambda d: -d["w"])
    names = [d["name"] for d in top if len(d["name"]) >= 3 and d["name"].lower() not in AMBIG_ARTIST][:36]
    qs = []
    for i in range(0, len(names), 6):
        grp = names[i:i + 6]
        q = "(" + " OR ".join('"' + n.replace('"', "") + '"' for n in grp) + ") when:2d"
        qs.append({"name": f"Google News Artists {i // 6 + 1}", "kind": "rss",
                   "url": GN + urllib.parse.quote(q), "artist_only": True})
    nost = ['("90s" OR "\'90s" OR "2000s" OR Y2K OR "boy band" OR "reunion tour") (band OR album OR singer OR tour OR music) when:3d',
            '(anniversary OR "deluxe edition" OR reissue OR remaster OR "reunite") ("90s" OR "2000s" OR "classic album") music when:3d']
    for j, q in enumerate(nost):
        qs.append({"name": f"Google News Nostalgia {j + 1}", "kind": "rss", "url": GN + urllib.parse.quote(q), "nostalgia": True})
    return qs


def music_cache_load() -> list[dict]:
    try:
        return revive_cache(json.loads(MUSIC_CACHE.read_text()).get("items") or [])
    except Exception:
        return []


def music_cache_save(items: list[dict], now: datetime) -> None:
    cut = now - timedelta(hours=MUSIC_WINDOW_H + 6)
    slim, seen = [], set()
    for it in items:
        at = it.get("at")
        if at and at < cut:
            continue
        key = (it.get("src"), title_key(it.get("title") or ""))
        if key in seen:
            continue
        seen.add(key)
        slim.append({"title": it["title"], "link": it.get("link") or "",
                     "at": at.isoformat() if isinstance(at, datetime) else at,
                     "src": it.get("src") or "", "desc": clip_chars(it.get("desc") or "", 1200),
                     "nostalgia": bool(it.get("nostalgia"))})
    MUSIC_CACHE.write_text(json.dumps({"updated": et_iso(now), "items": slim}, indent=1, ensure_ascii=False))


def curate_music(now: datetime, aud: dict | None = None) -> dict:
    """Returns the "music" scope for ticker.json: {picks, more, sources, fetched, errors, artists}."""
    t0 = time.time()
    fetched: dict[str, int] = {}
    errors: dict[str, str] = {}
    arts = load_rotation_artists(now)
    mcfg = (aud or {}).get("music") or {}
    for name in (mcfg.get("christmasOnly") or []) + (mcfg.get("notArtists") or []):
        arts.pop(name.lower(), None)
    contest: list[str] = []
    try:
        if aud:
            contest = [n.lower() for n in audience.contest_acts(json.loads((SRC / "giveaways.json").read_text()), now.astimezone(TZ).date())]
    except Exception as e:
        print(f"  ! music: giveaways.json: {type(e).__name__}: {e}", file=sys.stderr)
    for name in contest:            # acts we're giving tickets to are always looked up
        arts.setdefault(name, {"name": name.title(), "w": 0.0, "year": 0, "plays": 0})["w"] += 30
    throwback = re.compile(mcfg["throwback"], re.I) if mcfg.get("throwback") else None
    match = build_artist_matcher(arts)
    collected = music_cache_load()
    feeds = MUSIC_FEEDS + music_queries(arts)
    for i, feed in enumerate(feeds):
        if time.time() - t0 > MUSIC_BUDGET_S:
            errors[feed["name"]] = "skipped: time budget"
            continue
        if i:
            time.sleep(1.6 if "Google" in feed["name"] else 0.4)   # Google News 429s when hit in a burst
        items, err, n = pull_feed(feed)
        fetched[feed["name"]] = n
        if err:
            errors[feed["name"]] = err
            print(f"  ! music {feed['name']}: {err}", file=sys.stderr)
            continue
        print(f"  ✓ music {feed['name']}: {n} items")
        for it in items:
            if feed.get("src"):
                it["src"] = feed["src"]
            it["artist_only"] = bool(feed.get("artist_only"))
            it["nostalgia"] = bool(feed.get("nostalgia"))
        collected.extend(items)
    music_cache_save(collected, now)

    # keep: mentions a rotation artist, or is nostalgia, or comes from a music-only feed
    keep = []
    for it in collected:
        blob = (it.get("title") or "") + " " + (it.get("desc") or "")
        if JUNK_MUSIC.search(it.get("title") or ""):
            continue
        hits = match(blob)
        nost = bool(it.get("nostalgia") and NOSTALGIA_RX.search(blob)) or bool(NOSTALGIA_RX.search(it.get("title") or ""))
        if not hits and not (nost and MUSIC_WORDS.search(blob)):
            continue          # no rotation artist and no music-flavoured nostalgia hook: not for this column
        if not hits:
            nost = True
        it = dict(it)
        it["_hits"] = hits
        it["_nost"] = nost
        keep.append(it)

    clusters = cluster_items(keep, now, MUSIC_WINDOW_H, MUSIC_WINDOW_H)
    out = []
    for cl in clusters:
        blob = cl["title"] + " " + (cl.get("desc") or "")
        if topic_match(blob, "suppressTopics"):
            continue
        hits: list[str] = []
        nost = False
        for r in cl["raw"]:
            for k in r.get("_hits") or []:
                if k not in hits:
                    hits.append(k)
            nost = nost or bool(r.get("_nost"))
        if not hits and not nost:
            continue
        if not hits and throwback and not throwback.search(cl["title"]):
            continue          # nostalgia, but not for the years this station plays
        if music_avoid(blob):
            continue
        fit_pts, fit_why, drop = audience_fit(aud, cl["title"], cl.get("desc") or "", "music")
        if drop == "all":
            continue
        age = age_hours(cl.get("at"), now)
        pts = 0.0
        why = []
        tags = ["music"]
        if hits:
            wmax = max(arts[k]["w"] for k in hits)
            cur = max(arts[k]["plays"] for k in hits)
            pts += min(46.0, 14.0 + 7.0 * wmax)     # an artist in rotation: big boost (more plays / newer songs = more)
            tags.append("artist")
            why.append("in rotation: " + ", ".join(arts[k]["name"] for k in hits[:3]))
            if cur >= 2:
                pts += 6
        if nost:
            pts += 16
            tags.append("nostalgia")
            why.append("nostalgia")
        if BREAKING_RX.search(blob):
            pts += 14
            why.append("something happened")
        votes = cl.get("votes") or 1
        if votes >= 2:
            pts += 14 * (votes - 1)
            why.append(f"{votes} sources")
        if age <= 3:
            pts += 22
            why.append("fresh")
        elif age <= 8:
            pts += 16
        elif age <= 18:
            pts += 10
        elif age <= 30:
            pts += 4
        if PROMO.search(blob) or CRIME_GORE.search(blob):
            pts -= 30
        pts += fit_pts
        why += fit_why
        if aud and hits:
            named = [k for k in hits if re.search(r"(?<!\w)" + re.escape(k) + r"(?!\w)", cl["title"], re.I)]
            if not named:
                pts -= 30     # our artist is only somewhere in the summary
            pts += min(20.0, 0.6 * max([arts[k]["plays"] for k in named], default=0))      # the more we play them, the higher
            if any(k in contest for k in named):
                pts += 40
                why.append("Z93 ticket giveaway")
        # a single tag drives the pill; the full list rides along for filtering/learning
        tag = "ARTIST" if "artist" in tags else "NOSTALGIA"
        cl = dict(cl)
        cl["score"] = round(pts, 1)
        cl["why"] = " · ".join(why) or "music"
        cl["tag"] = tag
        cl["tags"] = tags
        cl["artists"] = [arts[k]["name"] for k in hits[:4]]
        cl["top"] = bool(hits and age <= 12 and ((MUSIC_TOP_RX.search(blob) and arts[hits[0]]["w"] >= 2) or votes >= 4))
        cl["hot"], _hw = trend_flags(cl, "music", now)
        cl["offpick"] = drop == "always" or (drop == "picks" and not cl["hot"])
        if cl["offpick"]:
            cl["hot"] = cl["top"] = False
        if cl["hot"]:
            cl["top"] = True
            cl["why"] += " · 🔥 " + _hw
        cl["boost"] = 300 if cl["hot"] else (60 if cl["top"] else (30 if hits else 14))
        out.append(cl)
    out.sort(key=lambda c: (-(c["boost"] + c["score"]), -(c["at"].timestamp() if c.get("at") else 0)))
    out, _merged = dedupe_music(out)
    if _merged:
        print(f"  music de-dup: {_merged} same-artist/same-story items collapsed")
    _n = 0
    for c in out:   # the "breaking" flag is a short list: the 8 strongest, never the whole feed
        if c.get("top") or c.get("hot"):
            _n += 1
            if _n > 6:
                c["top"] = False
                c["hot"] = False
    cap, seen_art, picks = int(mcfg.get("picksPerArtist") or 0), {}, []
    for c in out:
        lead = (c.get("artists") or [""])[0].lower()
        if len(picks) >= 12 or c["score"] < 25 or c.get("offpick") or (cap and lead and seen_art.get(lead, 0) >= cap):
            continue          # one act can't fill the list; the rest of its stories sit under More
        seen_art[lead] = seen_art.get(lead, 0) + 1
        picks.append(c)
    pid = {id(c) for c in picks}
    more = [c for c in out if id(c) not in pid][:40]
    more.sort(key=lambda c: bool(c.get("offpick")))
    mid = {id(c) for c in more}
    mpool = [c for c in out if id(c) not in pid and id(c) not in mid][:POOL_MAX]

    def music_out(cl):
        o = item_out(cl, "mus")
        o["tags"] = cl.get("tags") or ["music"]
        o["artists"] = cl.get("artists") or []
        o["top"] = bool(cl.get("top"))
        o["boost"] = cl.get("boost") or 0
        o["hot"] = bool(cl.get("hot"))
        return o

    return {"picks": [music_out(c) for c in picks], "more": [music_out(c) for c in more],
            "pool": [dict(music_out(c), soft=False, desc=trim_words(c.get("desc") or "", 60)) for c in mpool],
            "sources": [k for k, n in fetched.items() if n], "fetched": fetched, "errors": errors,
            "artistsTracked": len(arts), "tookSec": round(time.time() - t0, 1)}


# ---------------- sister stations: music news about the older artists on their own list ----------------
STATIONS = ["gv1075"]


def curate_station_music(now: datetime, station: str, items: list[dict]) -> dict:
    """{picks, more, artistsTracked} in the same shape as "music". items: everything this run already fetched, so it
    costs no extra requests. A story counts only when its headline names an artist on stations/<station>-artists.json."""
    import station_artists as sa
    arts = sa.load(station)
    if not arts:
        raise RuntimeError("no artist list")
    keep = [it for it in items if not JUNK_MUSIC.search(it.get("title") or "") and sa.match(it.get("title") or "", arts)]
    out = []
    for cl in cluster_items(keep, now, MUSIC_WINDOW_H, MUSIC_WINDOW_H):
        blob = cl["title"] + " " + (cl.get("desc") or "")
        names = sa.match(cl["title"], arts)
        if not names or topic_match(blob, "suppressTopics") or music_avoid(blob):
            continue
        age, votes = age_hours(cl.get("at"), now), cl.get("votes") or 1
        big = bool(MUSIC_TOP_RX.search(cl["title"]))
        pts = 30 + 14 * (votes - 1) + (22 if age <= 3 else 16 if age <= 8 else 10 if age <= 18 else 4 if age <= 30 else 0)
        pts += (14 if BREAKING_RX.search(cl["title"]) else 0) - (30 if PROMO.search(blob) or CRIME_GORE.search(blob) else 0)
        hot, hot_why = trend_flags(cl, "music", now)
        cl.update(score=round(pts, 1), tag="ARTIST", tags=["music", "artist"], artists=names[:4], hot=hot,
                  top=hot or (big and age <= 24), boost=300 if hot else 60 if big and age <= 24 else 30,
                  why=" · ".join(["you play " + ", ".join(names[:3])] + ([f"{votes} sources"] if votes > 1 else []) + ([hot_why] if hot else [])))
        out.append(cl)
    out.sort(key=lambda c: (-(c["boost"] + c["score"]), -(c["at"].timestamp() if c.get("at") else 0)))
    out, _ = dedupe_music(out)
    rows = [dict(item_out(c, "mus"), tags=c["tags"], artists=c["artists"], top=c["top"], boost=c["boost"]) for c in out]
    return {"picks": rows[:12], "more": rows[12:52], "artistsTracked": len(arts)}


def curate_station_news(now: datetime, aud: dict, local_cl: list[dict], nat_cl: list[dict]) -> dict:
    """{local, national} for a sister station: the same stories main() fetched, ranked for that station's listeners."""
    out = {}
    for scope, clusters, prefix in (("local", local_cl, "loc"), ("national", nat_cl, "nat")):
        picks, more, pool = pack(clusters, scope, now, 12, aud)
        out[scope] = {"picks": [item_out(c, prefix) for c in picks], "more": [item_out(c, prefix) for c in more],
                      "pool": [pool_out(c, prefix) for c in pool]}
    return out


# ---------------- curation config: pin / suppress / trending (v59) ----------------
CURATION: dict = {}


def load_curation() -> dict:
    try:
        return json.loads((SRC / "curation.json").read_text())
    except Exception:
        return {}


def topic_match(blob: str, key: str):
    """First topic in CURATION[key] ('pinTopics' / 'suppressTopics') whose regex hits blob, else None."""
    for t in (CURATION.get(key) or []):
        try:
            if re.search(t.get("match") or "(?!x)x", blob, re.I):
                return t
        except re.error:
            continue
    return None


def trend_flags(cl: dict, scope: str, now: datetime) -> tuple[bool, str]:
    """Cross-source clustering count: how many DIFFERENT outlets carried this story (same cluster = same story).
    Hot when >= minSources outlets inside windowHours, or >= spikeSources inside spikeHours, or a forced result."""
    cfg = CURATION.get("trending") or {}
    win = float(cfg.get("windowHours", 4)); mn = int(cfg.get("localMinSources", 3) if scope == "local" else cfg.get("musicMinSources", 5) if scope == "music" else cfg.get("minSources", 3))
    spike_h = float(cfg.get("spikeHours", 24)); spike_n = int(cfg.get("spikeSources", 6))
    generic = {"Google News Local", "Google News US", "Hot Sheet", ""}
    in_win, in_spike = set(), set()
    for r in cl.get("raw") or []:
        s = (r.get("src") or "").strip()
        if s in generic or s.startswith("Google"):
            continue
        a = age_hours(r.get("at"), now)
        if r.get("at") is None:
            continue
        if a <= win:
            in_win.add(s.lower())
        if a <= spike_h:
            in_spike.add(s.lower())
    if any(r.get("force_hot") for r in cl.get("raw") or []):
        return True, "big Detroit / Michigan result"
    if len(in_win) >= mn:
        return True, f"trending: {len(in_win)} outlets in {win:g}h"
    if len(in_spike) >= spike_n:
        return True, f"spike: {len(in_spike)} outlets in {spike_h:g}h"
    return False, ""


# ---------------- scoreboard rundowns (ESPN public scoreboard JSON, free, fail-soft) ----------------
SCORE_LEAGUES = [("football", "nfl"), ("football", "college-football"), ("baseball", "mlb"),
                 ("basketball", "nba"), ("hockey", "nhl"), ("basketball", "mens-college-basketball")]
PRO_DET = {"nfl", "mlb", "nba", "nhl"}
MICH_IDS = {"130", "127"}          # Michigan, Michigan State (ESPN team ids)
SCORES_OUT = SRC / "scores-context.json"


def _short(t: str, n: int) -> str:
    t = re.sub(r"\s+", " ", html.unescape(t or "")).strip()
    return t if len(t) <= n else t[: n - 1].rsplit(" ", 1)[0].rstrip(",;:—- ") + "…"


def _is_det(league: str, team: dict) -> bool:
    return (league in PRO_DET and (team.get("abbreviation") or "").upper() == "DET") or \
           (league in ("college-football", "mens-college-basketball") and str(team.get("id")) in MICH_IDS)


def _rank(comp: dict) -> int:
    try:
        r = int((comp.get("curatedRank") or {}).get("current") or 99)
        return r if 0 < r < 99 else 99
    except Exception:
        return 99


def _stats_line(c: dict, league: str) -> str:
    want = {"nfl": ["passingYards", "rushingYards", "receivingYards"], "college-football": ["passingYards", "rushingYards"],
            "mlb": ["pitchingStrikeouts", "homeRuns", "RBIs"], "nba": ["points", "rebounds"], "nhl": ["goals", "points"],
            "mens-college-basketball": ["points", "rebounds"]}.get(league, [])
    bits = []
    for comp in c.get("competitors") or []:
        for L in comp.get("leaders") or []:
            if L.get("name") in want and L.get("leaders"):
                x = L["leaders"][0]
                nm = ((x.get("athlete") or {}).get("shortName") or "").strip()
                if nm and x.get("displayValue"):
                    bits.append(f"{nm} {x['displayValue']}")
    return "; ".join(bits[:2])


def curate_scores(now: datetime) -> tuple[list[dict], list[dict]]:
    """Returns (games for scores-context.json, forced-hot news items for Detroit / Michigan results)."""
    games, items = [], []
    try:
        from zoneinfo import ZoneInfo
        et = now.astimezone(ZoneInfo("America/New_York"))
    except Exception:
        et = now.astimezone(TZ)
    days = [(et - timedelta(days=1)).strftime("%Y%m%d"), et.strftime("%Y%m%d")]
    t0 = time.time()
    for sport, league in SCORE_LEAGUES:
        for d in days:
            if time.time() - t0 > 40:
                break
            try:
                _, _, data = fetch(f"https://site.api.espn.com/apis/site/v2/sports/{sport}/{league}/scoreboard?dates={d}&limit=100", timeout=12, retries=0)
                doc = json.loads(data)
            except Exception as e:
                print(f"  ! scores {league} {d}: {type(e).__name__}: {e}", file=sys.stderr)
                continue
            for e in doc.get("events") or []:
                try:
                    c = (e.get("competitions") or [{}])[0]
                    st = ((c.get("status") or {}).get("type") or {})
                    state = st.get("state") or ""
                    at = parse_time(e.get("date"))
                    if state == "pre" or not at:
                        continue
                    if state == "post" and (now - at).total_seconds() > 40 * 3600:
                        continue
                    comps = c.get("competitors") or []
                    if len(comps) != 2:
                        continue
                    side = {x.get("homeAway"): x for x in comps}
                    if "home" not in side or "away" not in side:
                        continue
                    det = any(_is_det(league, x.get("team") or {}) for x in comps)
                    ranks = [_rank(x) for x in comps]
                    post = (e.get("season") or {}).get("type") == 3
                    if league == "nfl":
                        major = True
                    elif league == "college-football":
                        major = det or min(ranks) <= 25
                    elif league == "mlb":
                        major = det or post
                    elif league == "mens-college-basketball":
                        major = det or max(ranks) <= 15
                    else:
                        major = det
                    if not major:
                        continue
                    head = ((c.get("headlines") or [{}])[0]) or {}
                    recap, desc = head.get("shortLinkText") or "", head.get("description") or ""
                    stats = _stats_line(c, league)
                    def tm(x):
                        t = x.get("team") or {}
                        return {"id": str(t.get("id") or ""), "abbr": t.get("abbreviation") or "", "name": t.get("shortDisplayName") or t.get("displayName") or "",
                                "score": str(x.get("score") if not isinstance(x.get("score"), dict) else x["score"].get("displayValue", "")),
                                "winner": x.get("winner") is True, "rank": _rank(x) if _rank(x) < 99 else None,
                                "record": next((r.get("summary") for r in (x.get("records") or []) if r.get("type") == "total"), "")}
                    h, a = tm(side["home"]), tm(side["away"])
                    link = next((l.get("href") for l in (e.get("links") or []) if "summary" in (l.get("rel") or []) or "gamecast" in (l.get("rel") or [])), "")
                    g = {"id": str(e.get("id")), "league": league, "sport": sport, "atMs": int(at.timestamp() * 1000), "state": state,
                         "detail": st.get("shortDetail") or "", "home": h, "away": a, "detroit": det, "postseason": post,
                         "note": ((c.get("notes") or [{}])[0] or {}).get("headline", ""), "link": link,
                         "weight": (40 if det else 0) + (25 if post else 0) + (15 if league == "nfl" else 0) + (10 if min(ranks) <= 10 else 0)}
                    # one line of context (football: every big game; baseball: one short line unless it's THE story of the day)
                    if state == "post":
                        win = h if h["winner"] else (a if a["winner"] else None)
                        if recap:
                            line = _short(recap, 150)
                        elif win:
                            los = a if win is h else h
                            line = f"{win['name']} {win['score']}-{los['score']} over {los['name']}" + (f" ({win['record']})" if win.get("record") else "")
                            if stats: line += " · " + stats
                        else:
                            line = stats
                        g["line"] = line
                        g["more"] = _short((desc + (" " + stats if stats else "")).strip(), 320) if (desc or stats) else ""
                    else:
                        g["line"] = _short(stats or recap, 150)
                        g["more"] = ""
                    if not any(x["id"] == g["id"] for x in games):
                        games.append(g)
                except Exception as ex:
                    print(f"  ! scores event: {type(ex).__name__}: {ex}", file=sys.stderr)
    # baseball: only the day's single biggest game keeps the longer rundown
    bb = sorted([g for g in games if g["league"] == "mlb"], key=lambda g: -g["weight"])
    for i, g in enumerate(bb):
        if i == 0 and (g["detroit"] or g["postseason"]):
            g["biggest"] = True
            if g.get("more"):
                g["line"] = _short(g["line"] + " " + g["more"], 300)
        else:
            g["line"] = _short(g["line"], 100)
        g.pop("more", None)
    for g in games:
        g.pop("more", None)
    games.sort(key=lambda g: (not g["detroit"], -g["weight"], -g["atMs"]))
    # Detroit / Michigan finals from the last ~22h become forced-hot news items ("even if it's just a score")
    for g in games:
        if not (g["detroit"] and g["state"] == "post"):
            continue
        at = datetime.fromtimestamp(g["atMs"] / 1000, tz=timezone.utc) + timedelta(hours=3)
        if (now - at).total_seconds() > 30 * 3600 or at > now:
            at = min(at, now)
            if (now - at).total_seconds() > 30 * 3600:
                continue
        h_, a_ = g["home"], g["away"]
        win = h_ if h_["winner"] else (a_ if a_["winner"] else None)
        if win:
            los = a_ if win is h_ else h_
            verb = "beat" if g["league"] != "nfl" or True else "beat"
            title = f"{win['name']} {verb} {los['name']} {win['score']}-{los['score']}"
        else:
            title = f"{a_['name']} {a_['score']}, {h_['name']} {h_['score']} (final)"
        items.append({"title": title, "link": g.get("link") or "", "at": at, "src": "ESPN", "desc": g.get("line") or "", "force_hot": True,
                      "group": "SPORTS"})
    return games, items


def write_scores(games: list[dict], now: datetime) -> None:
    doc = {"version": 1, "updated": et_iso(now), "updatedMs": int(now.timestamp() * 1000), "games": games}
    try:  # hand-edited local / high school games (e.g. Kingsley Stags) ride along for the scoreboard
        lg = json.loads((SRC / "local-games.json").read_text())
        doc["local"] = [g for g in lg.get("games", []) if isinstance(g, dict)]
    except Exception:
        pass
    tmp = SCORES_OUT.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(doc, indent=1, ensure_ascii=False))
    tmp.replace(SCORES_OUT)


def main() -> int:
    global CURATION
    CURATION = load_curation()
    now = now_utc()
    fetched = {"local": {}, "national": {}}
    errors = {"local": {}, "national": {}}
    collected = []

    # cache first (previous checks today)
    cached = revive_cache(load_cache())
    collected.extend(cached)

    def run(feeds, bucket):
        nonlocal collected
        for i, feed in enumerate(feeds):
            if i:
                time.sleep(0.6)
            items, err, n = pull_feed(feed)
            fetched[bucket][feed["name"]] = n
            if err:
                errors[bucket][feed["name"]] = err
                print(f"  ! {feed['name']}: {err}", file=sys.stderr)
            else:
                print(f"  ✓ {feed['name']}: {n} items")
            collected.extend(items)

    print("Fetching local feeds…")
    run(LOCAL_FEEDS, "local")
    print("Fetching national feeds…")
    run(NATIONAL_FEEDS, "national")

    sheet_items = parse_sheet()
    if sheet_items:
        print(f"  ✓ Hot Sheet: {len(sheet_items)} buzz headlines")
        collected.extend(sheet_items)
        fetched["local"]["Hot Sheet"] = sum(1 for x in sheet_items if x.get("group") in {"LOCAL", "SPORTS"})
        fetched["national"]["Hot Sheet"] = sum(1 for x in sheet_items if x.get("group") == "NATIONAL")

    save_cache(collected, now)

    # split local vs national by source (and place names)
    local_src = {"UpNorthLive", "9&10", "Record-Eagle", "IPR", "MLive", "Google News Local"}
    local_items, nat_items = [], []
    for it in collected:
        src = it.get("src") or ""
        group = it.get("group")
        if src in local_src or group in {"LOCAL", "SPORTS"} or src == "Hot Sheet" and group != "NATIONAL":
            # sports from sheet goes local
            if group == "NATIONAL":
                nat_items.append(it)
            else:
                local_items.append(it)
        elif src == "Hot Sheet" and group == "NATIONAL":
            nat_items.append(it)
        elif src in LOCAL_OUTLETS or is_local_place(it.get("title") or "") and src not in {"ABC News", "NYT", "Fox News", "NPR", "CBS", "NBC", "BBC", "Google News US"}:
            local_items.append(it)
        else:
            nat_items.append(it)

    # scoreboard rundowns + forced-hot Detroit / Michigan results (ESPN public JSON; fail-soft)
    try:
        sc_games, sc_items = curate_scores(now)
        write_scores(sc_games, now)
        local_items.extend(sc_items)
        print(f"  scores: {len(sc_games)} major games, {len(sc_items)} Detroit/Michigan results forced hot")
    except Exception as e:
        print(f"  ! scores: {type(e).__name__}: {e}", file=sys.stderr)

    local_cl = cluster_items(local_items, now, WINDOW_H, SOFT_LOCAL_H)
    nat_cl = cluster_items(nat_items, now, WINDOW_H, WINDOW_H)
    aud = audience.load("z93") if audience else {}       # the shared lists follow Z93's listeners; local_cl / nat_cl stay unfiltered
    print(f"  audience: {len(aud.get('rules') or [])} rules" if aud else "  ! audience: no rules, lists are not filtered")
    loc_picks, loc_more, loc_pool = pack(local_cl, "local", now, 12, aud)
    nat_picks, nat_more, nat_pool = pack(nat_cl, "national", now, 12, aud)

    doc = {
        "version": 1,
        "updated": et_iso(now),
        "updatedMs": int(now.timestamp() * 1000),
        "windowHours": WINDOW_H,
        "local": {
            "picks": [item_out(c, "loc") for c in loc_picks],
            "more": [item_out(c, "loc") for c in loc_more],
            "pool": [pool_out(c, "loc") for c in loc_pool],
            "sources": [k for k, n in fetched["local"].items() if n],
            "fetched": fetched["local"],
            "errors": errors["local"],
        },
        "national": {
            "picks": [item_out(c, "nat") for c in nat_picks],
            "more": [item_out(c, "nat") for c in nat_more],
            "pool": [pool_out(c, "nat") for c in nat_pool],
            "sources": [k for k, n in fetched["national"].items() if n],
            "fetched": fetched["national"],
            "errors": errors["national"],
        },
    }
    print("Fetching music feeds…")
    try:
        doc["music"] = curate_music(now, aud)
        mu = doc["music"]
        print(f"  music: {len(mu['picks'])} picks, {len(mu['more'])} more  sources={mu['sources']}  errors={mu['errors'] or 'none'}")
    except Exception as e:  # music must never break the ticker: local/national are already built
        print(f"  ! music: {type(e).__name__}: {e}", file=sys.stderr)
        doc["music"] = {"picks": [], "more": [], "sources": [], "fetched": {}, "errors": {"music": f"{type(e).__name__}: {e}"}}
    doc["stations"] = {}
    for st in STATIONS:
        try:
            sm = curate_station_music(now, st, music_cache_load() + nat_items)
            doc["stations"].setdefault(st, {})["music"] = sm
            print(f"  music {st}: {len(sm['picks'])} picks, {len(sm['more'])} more")
        except Exception as e:  # the app filters the main music list itself when this is missing
            print(f"  ! music {st}: {type(e).__name__}: {e}", file=sys.stderr)
        try:
            st_aud = audience.load(st) if audience else {}
            if st_aud:
                doc["stations"].setdefault(st, {}).update(curate_station_news(now, st_aud, local_cl, nat_cl))
                print(f"  news {st}: {len(doc['stations'][st]['local']['picks'])} local, {len(doc['stations'][st]['national']['picks'])} national picks")
        except Exception as e:  # without its own lists the station reads the shared ones
            print(f"  ! news {st}: {type(e).__name__}: {e}", file=sys.stderr)
    try:
        print(f"  played-summary.json: {write_played_summary(now)} songs")
    except Exception as e:
        print(f"  ! played-summary: {type(e).__name__}: {e}", file=sys.stderr)
    try:
        raw_alt: dict = {}
        ast = build_alt(doc, now, aud=aud, raw=raw_alt)
        for st, sdoc in doc["stations"].items():
            if audience and "local" in sdoc:
                station_alt(sdoc, raw_alt, audience.load(st), now)
        print(f"  alt sources: {ast}")
    except Exception as e:
        print(f"  ! alt sources: {type(e).__name__}: {e}", file=sys.stderr)
    try:
        ds = enrich_descriptions(doc)
        print(f"  story text: {ds}")
    except Exception as e:  # longer text is a bonus, never a blocker
        print(f"  ! story text: {type(e).__name__}: {e}", file=sys.stderr)
    try:
        vd = verify_dates(doc, now)
        print(f"  page dates: {vd}")
    except Exception as e:
        print(f"  ! page dates: {type(e).__name__}: {e}", file=sys.stderr)
    try:
        for sdoc in doc["stations"].values():        # mostly the same links, so nearly all of them come from the cache
            verify_dates(sdoc, now)
    except Exception as e:
        print(f"  ! page dates, stations: {type(e).__name__}: {e}", file=sys.stderr)
    for sdoc in doc["stations"].values():
        apply_freshness(sdoc, now)
    fr = apply_freshness(doc, now)
    doc["freshness"] = {"oldDays": OLD_DAYS, "maxAgeDays": MAX_AGE_DAYS, "dropped": len(fr["dropped"]), "demoted": len(fr["demoted"]),
                        "old": fr["old"], "undated": fr["undated"], "droppedItems": fr["dropped"][:30], "demotedItems": fr["demoted"][:30]}
    print(f"  freshness: dropped {len(fr['dropped'])} older than {MAX_AGE_DAYS:g}d, demoted {len(fr['demoted'])} old/undated picks, "
          f"{fr['old']} flagged old, {fr['undated']} undated")
    tmp = OUT.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(doc, indent=1, ensure_ascii=False))
    tmp.replace(OUT)
    try:
        brk = build_breaking(doc, now)
        btmp = SRC / "breaking.json.tmp"
        btmp.write_text(json.dumps(brk, indent=1, ensure_ascii=False)); btmp.replace(SRC / "breaking.json")
        print(f"  breaking.json: {len(brk['items'])} items")
    except Exception as e:
        print(f"  ! breaking: {type(e).__name__}: {e}", file=sys.stderr)
    try:
        write_feed(doc, now)
    except Exception as e:  # the feed must never break the ticker
        print(f"  ! feed: {e}", file=sys.stderr)

    def show(label, picks):
        print(f"\nTop {label} picks:")
        for i, p in enumerate(picks[:12], 1):
            src = p["source"]
            extra = f" (+{p['votes']-1})" if p.get("votes", 1) > 1 else ""
            print(f"  {i:2}. {p['title'][:88]}")
            print(f"      {src}{extra} · {p.get('why','')} · {p.get('at') or ''}")

    print(f"\nWrote {OUT}")
    print(f"  local:    {len(loc_picks)} picks, {len(loc_more)} more"
          f"  sources={doc['local']['sources']}  errors={errors['local'] or 'none'}")
    print(f"  national: {len(nat_picks)} picks, {len(nat_more)} more"
          f"  sources={doc['national']['sources']}  errors={errors['national'] or 'none'}")
    print(f"  updated:  {et_label(now)}")
    show("local", doc["local"]["picks"])
    show("national", doc["national"]["picks"])
    return 0


if __name__ == "__main__":
    _t0 = time.time()
    _st = {"ok": False, "startedMs": int(_t0 * 1000)}
    try:
        _rc = main()
        _st.update(ok=(_rc in (0, None)), exit=_rc)
    except KeyboardInterrupt:
        _st.update(error="interrupted")
        _rc = 130
    except BaseException as e:   # leave a trace the next run (or a human) can read; ticker.json stays as the last good copy
        import traceback
        _st.update(error=f"{type(e).__name__}: {e}", trace=traceback.format_exc()[-1500:])
        _rc = 1
    _st["tookSec"] = round(time.time() - _t0, 1)
    try:
        (SRC / "curate-status.json").write_text(json.dumps(_st, indent=1))
    except Exception:
        pass
    sys.exit(_rc)
