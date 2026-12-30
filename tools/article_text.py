#!/usr/bin/env python3
"""Puts the opening lines of the real article under each headline in ticker.json, word for word.

fill(doc) runs last in curate_ticker.py, after every list is picked, for both stations:
  1. A story with the outlet's own link: read the page and keep its first paragraphs (up to WORDS words).
  2. A story that only came from Google News (its links can't be read by a script): look the headline up on
     Bing News. The same headline there gives the outlet's own link and its opening line; then do step 1.
     If only another outlet's article on the same story turns up, use that one and name it in "textFrom".
  3. Nothing found: a real blurb from the feed stays. A list of other outlets' headlines is not article text,
     so it is taken out, and the app says to open the article.
Fail-soft and time-boxed. Only text that was found is remembered, so a site that was down is tried again.
Checks: python3 tools/test_article_text.py
"""
from __future__ import annotations

import html
import json
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from threading import Semaphore

WORDS = 85           # about five or six lines on the studio PC, a dozen on a phone
ENOUGH = 45          # fewer words than this: look for more
BUDGET_S = 70
MAX_AGE_DAYS = 14    # the same headline, but older than this: a different story
OTHER_AGE_DAYS = 5   # another outlet's article has to be about this week's news
CACHE_KEEP = 800
BING = Semaphore(2)
UA = "Mozilla/5.0 (compatible; Z93HotSheet/1.0; +https://trucetime-alt.github.io/z93-hot-sheet/)"

# station and site boilerplate that is not the story
JUNK = re.compile(
    r"offers news, sports, weather|cookie|subscribe|sign[- ]?up|newsletter|copyright|all rights reserved|advertis|"
    r"follow us|download (?:our|the) app|audio player|javascript|your browser|affiliate|commission|"
    r"privacy policy|terms of (?:use|service)|this material may not be|contributed to this report|"
    r"\bclick here\b|\bread more\b|add us as a|log in|on google\b|getty images|npr does not|not an npr employee|ai compiled|^photo(?:s| by)?\b|^updated on|^\W*by [A-Z]", re.I)
DATELINE_ONLY = re.compile(r"^\W*[A-Z .,]{3,40}\W*$")


def words(t: str) -> int:
    return len((t or "").split())


def norm(t: str) -> list[str]:
    t = re.sub(r"['\u2018\u2019]", "", html.unescape(t or "").lower())
    return re.findall(r"[a-z0-9]+", t)


def same_headline(a: str, b: str) -> bool:
    """The same article under the same headline, allowing for a small edit. Not merely the same subject."""
    A, B = norm(a), norm(b)
    if min(len(A), len(B)) < 4:
        return A == B and bool(A)
    if {w for w in A if w.isdigit()} != {w for w in B if w.isdigit()}:
        return False
    sa, sb = set(A), set(B)
    return len(sa & sb) / len(sa | sb) >= 0.75


SMALL = set("the a an of to in on at for and with is are was his her their from by as it its after who that this how what why new says say said".split())


def same_story(a: str, b: str) -> bool:
    """Another outlet's headline about the same thing: most of the telling words match and no number disagrees."""
    A, B = set(norm(a)) - SMALL, set(norm(b)) - SMALL
    na, nb = ({w for w in x if w.isdigit() and not re.fullmatch(r"20\d\d", w)} for x in (A, B))
    if na and nb and not (na & nb):
        return False
    both = {w for w in A & B if not w.isdigit() and len(w) > 1}
    return len(both) >= 5 and len(A & B) / min(len(A), len(B)) >= 0.6


def is_google(link: str) -> bool:
    return "news.google.com" in urllib.parse.urlparse(link or "").netloc


def without_headline_list(desc: str, outlets: set[str]) -> str:
    """Google's blurb is other outlets' headlines run together: 'Headline Outlet Headline Outlet'. Take that out and
    keep only a real sentence that follows it. Ordinary text comes back as it was."""
    d = (desc or "").strip()
    end = -1
    for o in outlets:
        if len(o) < 3:
            continue
        for m in re.finditer(re.escape(o), d):
            before, after = d[:m.start()].rstrip(), d[m.end():].strip()
            last = before.split()[-1].lower() if before else ""
            if not before or last in {"told", "to", "the", "by", "with", "for", "from", "a", "an", "and", "of", "on", "in", "at", "as", "via", "per"}:
                continue
            if before[-1] in ",;:(\u2014-" or (before[-1] in ".!?" and after):
                continue                                   # "..., CNN reported" and "CNN said ..." are sentences
            if not after or after[0].isupper() or after[0] in "\u2018\u201c'\"0123456789":
                end = max(end, m.end())
    if end < 0:
        return d
    rest = d[end:].strip()
    return rest if words(rest) >= 12 and rest[-1:] in ".!?\"\u201d" else ""


def clean(t: str) -> str:
    t = re.sub(r"(?is)<(script|style|noscript|svg|figure|button)\b.*?</\1>", " ", t or "")
    t = re.sub(r"<[^>]+>", "", re.sub(r"(?i)<br\s*/?>", " ", t))
    t = html.unescape(t)
    t = re.sub("\u00e2\u0080[\u0090-\u00bf]", lambda m: m.group().encode("latin1").decode("utf8"), t)   # curly quotes sent garbled
    return re.sub(r"\s+", " ", t).strip()


def _story(p: str) -> bool:
    return words(p) >= 8 and p[-1:] in ".!?\"'\u201d\u2019)" and not JUNK.search(p) and not DATELINE_ONLY.match(p)


def _json_body(page: str) -> str:
    for m in re.finditer(r'(?is)<script[^>]+application/ld\+json[^>]*>(.*?)</script>', page):
        try:
            todo = [json.loads(m.group(1), strict=False)]
        except Exception:
            continue
        while todo:
            x = todo.pop()
            if isinstance(x, list):
                todo += x
            elif isinstance(x, dict):
                if isinstance(x.get("articleBody"), str) and words(x["articleBody"]) >= 20:
                    return x["articleBody"]
                todo += [v for v in x.values() if isinstance(v, (dict, list))]
    return ""


def opening(page: str) -> str:
    """The article's own first paragraphs, whole sentences, up to WORDS words. '' when the page has none."""
    body = re.sub(r"(?is)<(aside|nav|footer|header|form|figure)\b.*?</\1>", " ", page)
    arts = re.findall(r"(?is)<article\b.*?</article>", body)
    best: list[str] = []
    for part in ([max(arts, key=len)] if arts else []) + [body]:
        ps = [clean(x) for x in re.findall(r"(?is)<p\b[^>]*>(.*?)</p>", part)]
        ps = [x for i, x in enumerate(ps) if _story(x) and x not in ps[:i]]
        if words(" ".join(ps)) >= ENOUGH:
            best = ps
            break
        if words(" ".join(ps)) > words(" ".join(best)):
            best = ps
    if words(" ".join(best)) < ENOUGH:
        jb = [x for x in (clean(y) for y in re.split(r"\n+|</p>", _json_body(page))) if _story(x)]
        if words(" ".join(jb)) > words(" ".join(best)):
            best = jb
    return cut(" ".join(best))


def cut(t: str) -> str:
    from curate_ticker import looks_like_code, sentences_of
    if looks_like_code(t):
        return ""
    out, n = [], 0
    for s in sentences_of(t):
        w = words(s)
        if out and n + w > WORDS:
            break
        out.append(s)
        n += w
    return " ".join(out)


def unclip(t: str) -> str:
    """Bing cuts its blurb off with '...': end on the last whole sentence, or show that it goes on."""
    m = re.match(r"(?s)(.*?)\s*(?:\.\.\.|\u2026)$", t)
    if not m:
        return t
    from curate_ticker import sentences_of
    whole = [s for s in sentences_of(m.group(1)) if s[-1:] in ".!?\"\u201d"]
    return " ".join(whole) if words(" ".join(whole)) >= 20 else m.group(1) + "\u2026"


def get(url: str, timeout: float = 8) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read(3_000_000)


def lookup(title: str, now: datetime) -> dict | None:
    """Bing News: the same headline, or failing that the same story at another outlet, with its link and opening line."""
    q = re.sub(r"[^\w\s'$.-]", " ", title)
    url = "https://www.bing.com/news/search?format=rss&q=" + urllib.parse.quote(q)
    for again in (1, 0):
        try:
            with BING:                                     # hit in a burst, it answers with a broken page
                root = ET.fromstring(get(url))
            break
        except ET.ParseError:
            if not again:
                raise
            time.sleep(1.5)
    hits = []
    for it in root.iter("item"):
        t = it.findtext("title") or ""
        same = same_headline(title, re.sub(r"\s+[-|]\s+[^-|]{2,40}$", "", t)) or same_headline(title, t)
        if not same and not same_story(title, t):
            continue
        link = it.findtext("link") or ""
        link = urllib.parse.parse_qs(urllib.parse.urlparse(link).query).get("url", [link])[0]
        try:
            if abs((now - parsedate_to_datetime(it.findtext("pubDate") or "")).total_seconds()) > (MAX_AGE_DAYS if same else OTHER_AGE_DAYS) * 86400:
                continue
        except Exception:
            continue
        host = urllib.parse.urlparse(link).netloc
        if not link.startswith("http") or host.endswith("bing.com"):
            continue
        name = next((c.text or "" for c in it if c.tag.endswith("}Source")), "").removesuffix(" on MSN").strip()
        hits.append({"from": "" if same else name or host.removeprefix("www."), "link": link, "t": unclip(clean(it.findtext("description") or ""))})
    hits.sort(key=lambda h: (bool(h["from"]), "msn.com" in h["link"]))   # the same article first, and the outlet itself before a copy of it
    return hits[0] if hits else None


def lists_of(doc: dict):
    for root in [doc] + [s for s in (doc.get("stations") or {}).values() if isinstance(s, dict)]:
        for scope in ("local", "national", "music", "gossip"):
            sec = root.get(scope)
            if isinstance(sec, dict):
                for k in ("picks", "more"):
                    if isinstance(sec.get(k), list):
                        yield sec[k]


def fill(doc: dict, cache_path=None, budget_s: float = BUDGET_S, now: datetime | None = None) -> dict:
    now = now or datetime.now(timezone.utc)
    end = time.time() + budget_s
    try:
        cache = json.loads(cache_path.read_text())
    except Exception:
        cache = {}
    items = [it for L in lists_of(doc) for it in L if it.get("title")]
    outlets = {s for it in items for s in [it.get("source")] + list(it.get("sources") or []) if s}
    outlets |= {"The New York Times", "CBS News", "ABC News", "NBC News", "AP News", "CNN", "Fox News", "Reuters", "USA Today", "The Washington Post", "Yahoo", "BBC"}
    groups: dict[str, list[dict]] = {}
    for it in items:
        it["desc"] = without_headline_list(it.get("desc") or "", outlets)
        if JUNK.search((it.get("desc") or "")[:80]):
            it["desc"] = ""
        groups.setdefault(it.get("link") or it["title"], []).append(it)
    stats = {"stories": len(groups), "remembered": 0, "found_link": 0, "from_article": 0, "headline_only": 0, "errors": {}}

    def oops(where, e):
        k = f"{where}: {type(e).__name__} {str(e)[:40]}"
        stats["errors"][k] = stats["errors"].get(k, 0) + 1

    def one(key: str) -> dict:
        r = {"link": "", "t": ""}
        link, title = key, groups[key][0]["title"]
        if time.time() > end:
            return r
        if is_google(link) or not link.startswith("http"):
            try:
                hit = lookup(title, now)
            except Exception as e:
                oops("bing", e)
                return r
            if not hit:
                return r
            r = dict(hit)
            link = hit["link"]
        host = urllib.parse.urlparse(link).netloc
        if time.time() < end and "msn.com" not in host and "/video/" not in link:
            try:
                t = opening(get(link).decode("utf-8", "replace"))
                if words(t) > max(20, words(r["t"])):
                    r["t"], r["page"] = t, True
            except Exception as e:
                oops(host, e)
        if link == key and words(r["t"]) < 20 and words(groups[key][0].get("desc") or "") < 20 and time.time() < end:
            try:                                           # the page wouldn't open: its opening line from Bing
                hit = lookup(title, now) or {}
                if hit.get("t"):
                    r["t"], r["from"] = hit["t"], hit.get("from", "")
            except Exception as e:
                oops("bing", e)
        return r

    todo = []
    for k in groups:
        if (cache.get(k) or {}).get("t"):
            stats["remembered"] += 1
        else:
            todo.append(k)
    ex = ThreadPoolExecutor(max_workers=6)
    jobs = {ex.submit(one, k): k for k in todo}
    done, _late = wait(jobs, timeout=budget_s + 10)
    ex.shutdown(wait=False, cancel_futures=True)
    for j in done:
        try:
            r = j.result()
        except Exception as e:
            oops("story", e)
            continue
        if r["t"] or r["link"]:
            cache[jobs[j]] = {**r, "at": now.isoformat()}
    for k, its in groups.items():
        r = cache.get(k) or {}
        stats["found_link"] += 1 if r.get("link") else 0
        stats["from_article"] += 1 if r.get("page") else 0
        for it in its:
            if r.get("link"):
                it["link"] = r["link"]
            if r.get("t") and (r.get("page") or words(r["t"]) > words(it.get("desc") or "")):
                it["desc"] = r["t"]
                if r.get("from"):
                    it["textFrom"] = r["from"]
        stats["headline_only"] += 0 if its[0].get("desc") else 1
    for L in lists_of(doc):                                # stories with something to read come first, pinned ones stay up
        L.sort(key=lambda it: not it.get("desc") and not it.get("pin"))
    if cache_path:
        try:
            keep = sorted(cache.items(), key=lambda kv: kv[1].get("at") or "")[-CACHE_KEEP:]
            cache_path.write_text(json.dumps(dict(keep), ensure_ascii=False))
        except Exception:
            pass
    return stats


if __name__ == "__main__":     # try it on a ticker.json: article_text.py IN OUT
    import sys
    from pathlib import Path
    d = json.loads(Path(sys.argv[1]).read_text())
    print(json.dumps(fill(d), indent=1))
    Path(sys.argv[2]).write_text(json.dumps(d, indent=1, ensure_ascii=False))
