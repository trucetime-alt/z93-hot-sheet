#!/usr/bin/env python3
"""normalize_sheet.py: deterministic clean-up of a Z93 Hot Sheet day file (no AI, no network).

What it does, in order:
  1. Items in every section (not weather/fb/clips/newsclips): coerce top flags, dedupe
     (same URL, near-identical title, same audio file), rank (top, top_rank, local, freshness)
     into item.rank (the on-disk order is kept), and tag item.verify = Confirmed | Reported (an existing tag is kept).
     A dropped item's text is also taken out of section.content, because the app prints that.
     Then the repeat guard: a story already in another section today, or already run in the last
     few sheets with nothing new, is cut. Look-alikes it isn't sure about are only reported.
     What it did is kept in _normalized.repeats and _normalized.maybe_repeats.
  2. Per-section freshness: section.as_of (newest item time, else the file mtime the first
     time it runs) and section.stale_after (as_of + 12 h). The app flags stale from that.
  3. clips.clips[]: rebuilt from the day's clips folder + new-cuts.json + the existing list.
     Tight versions replace their originals. court-* files stay in clips.clips and are also copied to courtney.clips.
  4. -audio.json: every section key is re-copied from the sheet so it can never go stale
     (weather/fb in the audio file are left alone; clip-* data-URI entries are kept).

weather and fb are never changed (checked byte-for-byte before writing).
Idempotent: a second run with the same inputs writes the same bytes.

Usage:
  normalize_sheet.py SHEET.json [--out OUT.json] [--audio AUDIO.json] [--audio-out OUT.json]
                     [--clips-root /workspace/morning-rush/clips] [--now 2026-11-19T06:00-05:00]
                     [--check]   (report only, write nothing)   [--no-audio]
"""
from __future__ import annotations
import argparse, json, os, re, subprocess, sys, tempfile
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

ET = timezone(timedelta(hours=-5))
SKIP_SECS = {"weather", "fb", "clips", "newsclips", "courtney"}
PROTECT = ("weather", "fb")
STALE_H = 12
LOCAL_RE = re.compile(r"\b(traverse city|grand traverse|leelanau|antrim|benzie|kalkaska|wexford|charlevoix|emmet|"
                      r"cheboygan|otsego|gaylord|petoskey|cadillac|manistee|frankfort|kingsley|interlochen|elk rapids|"
                      r"glen arbor|suttons bay|northport|mancelona|grayling|roscommon|boyne|harbor springs|"
                      r"northern michigan|up north|tvc|tcaps|cherryland|munson|beitner|z93)\b", re.I)
CONFIRMED_HOSTS = ("apnews.com", "ap.org", ".gov", ".mi.us", ".k12.mi.us", "mhsaa.com", "z93hits.com",
                   "upnorthlive.com", "9and10news.com", "interlochenpublicradio.org", "wpbn.com", "wwtv.com",
                   "wzzm13.com", "woodtv.com", "wilx.com", "michiganradio.org", "nws.noaa.gov", "weather.gov")
SOCIAL_HOSTS = ("facebook.com", "fb.com", "x.com", "twitter.com", "instagram.com", "tiktok.com", "reddit.com",
                "threads.net", "youtube.com", "youtu.be", "bsky.app", "nextdoor.com")
TIME_KEYS = ("as_of", "published", "at", "updated", "time_iso")
AUDIO_RE = re.compile(r"[\w.-]+\.(?:mp3|m4a|wav|aac|ogg)\b", re.I)


def load(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def dump_bytes(doc):
    return (json.dumps(doc, ensure_ascii=False, indent=1) + "\n").encode("utf-8")


def write_atomic(path, data: bytes):
    d = os.path.dirname(os.path.abspath(path))
    fd, tmp = tempfile.mkstemp(dir=d, prefix=".norm-", suffix=".json")
    with os.fdopen(fd, "wb") as f:
        f.write(data)
    json.loads(data.decode("utf-8"))  # parse check before replacing
    os.replace(tmp, path)


def parse_t(v):
    if not v or not isinstance(v, str):
        return None
    s = v.strip().replace("Z", "+00:00")
    m = re.match(r"^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?([+-]\d{2}:?\d{2})?$", s)
    if not m:
        return None
    off = m.group(3) or "-05:00"
    if len(off) == 5:
        off = off[:3] + ":" + off[3:]
    try:
        return datetime.fromisoformat(f"{m.group(1)}T{m.group(2)}{off}")
    except ValueError:
        return None


def iso_et(dt):
    return dt.astimezone(ET).strftime("%Y-%m-%dT%H:%M-05:00")


def norm_title(t):
    t = re.sub(r"<[^>]+>", " ", str(t or "")).lower()
    t = re.sub(r"^\W*(top story|⭐)\W*", "", t)
    return re.sub(r"[^a-z0-9]+", " ", t).strip()


def near_same(a, b):
    if not a or not b:
        return False
    if a == b:
        return True
    A, B = set(a.split()), set(b.split())
    if min(len(A), len(B)) < 4:
        return False
    return len(A & B) / len(A | B) >= 0.85


def norm_url(u):
    u = str(u or "").strip()
    if not u.startswith("http"):
        return ""
    p = urlsplit(u)
    host = p.netloc.lower().removeprefix("www.").removeprefix("m.")
    path = p.path.rstrip("/").lower()
    if host == "youtube.com" and path == "/watch":   # the video id is in the query; without it every YouTube link looks the same
        v = re.search(r"(?:^|&)v=([\w-]+)", p.query)
        return f"youtu.be/{v.group(1)}" if v else ""
    if host == "youtu.be":
        return "youtu.be" + p.path.rstrip("/")
    return host + path


def truthy(v):
    if isinstance(v, str):
        return v.strip().lower() in ("true", "1", "yes", "y")
    return bool(v)


def item_time(it):
    for k in TIME_KEYS:
        t = parse_t(it.get(k))
        if t:
            return t
    return None


def item_audio(it):
    blob = " ".join(str(it.get(k) or "") for k in ("audio", "file", "body"))
    m = AUDIO_RE.search(blob)
    return m.group(0).lower() if m else ""


def is_local(it):
    if "local" in it:
        return truthy(it["local"])
    return bool(LOCAL_RE.search(" ".join(str(it.get(k) or "") for k in ("title", "recap", "description", "summary"))))


def verify_tag(it):
    for k in ("verify", "tag_verify"):
        if it.get(k) in ("Confirmed", "Reported"):
            return it[k]
    stype = str(it.get("source_type") or "").lower()
    if stype in ("official", "ap", "station", "wire"):
        return "Confirmed"
    if stype in ("social", "single"):
        return "Reported"
    urls = [it.get("article_url"), it.get("url"), it.get("link")]
    urls += re.findall(r"https?://[^\s<\"')]+", str(it.get("notes") or ""))
    hosts = {urlsplit(u).netloc.lower().removeprefix("www.") for u in urls if u and str(u).startswith("http")}
    if any(h.endswith(s) or h == s.lstrip(".") for h in hosts for s in CONFIRMED_HOSTS):
        return "Confirmed"
    if hosts and all(any(h.endswith(s) for s in SOCIAL_HOSTS) for h in hosts):
        return "Reported"
    srcs = it.get("sources")
    if isinstance(srcs, list) and len(set(map(str, srcs))) >= 2:
        return "Confirmed"
    text = " ".join(str(it.get(k) or "") for k in ("description", "body", "summary"))
    if re.search(r"\b(per|according to)\b[^.]{0,60}\b(police|sheriff|state police|officials?|department|county|city of|NWS|National Weather Service|AP)\b", text, re.I):
        return "Confirmed"
    return "Reported"


def fix_items(sec, notes, key):
    items = sec.get("items")
    if not isinstance(items, list) or not items:
        return
    for it in items:
        if not isinstance(it, dict):
            continue
        if "top" in it:
            it["top"] = truthy(it["top"])
        if "top_rank" in it:
            try:
                it["top_rank"] = int(it["top_rank"])
            except (TypeError, ValueError):
                del it["top_rank"]
    order = {id(it): i for i, it in enumerate(items)}

    def key_fn(it):
        if not isinstance(it, dict):
            return (9, 9999, 1, 0, order[id(it)])
        tr = it.get("top_rank")
        t = item_time(it)
        return (0 if it.get("top") else 1, tr if isinstance(tr, int) else 9999,
                0 if is_local(it) else 1, -(t.timestamp() if t else 0), order[id(it)])

    ranked = sorted(items, key=key_fn)   # best first: used for dedupe winners and item.rank
    keep, seen_u, seen_t, seen_a = [], set(), [], set()
    for it in ranked:
        if not isinstance(it, dict):
            keep.append(it)
            continue
        u, t, a = norm_url(it.get("article_url") or it.get("url")), norm_title(it.get("title")), item_audio(it)
        if key == "events":
            u = ""   # one article often lists several different events
        dup = (u and u in seen_u) or (a and a in seen_a) or any(near_same(t, x) for x in seen_t)
        if dup:
            notes.append(f"{key}: dropped duplicate item {it.get('id') or t[:40]!r}")
            cut_text(sec, it)
            continue
        if u: seen_u.add(u)
        if t: seen_t.append(t)
        if a: seen_a.add(a)
        keep.append(it)
    for i, it in enumerate(keep, 1):
        if isinstance(it, dict):
            it["rank"] = i
            it["verify"] = verify_tag(it)
    # keep the sheet's own order on disk (story slots and remix state key off it); the app sorts by rank
    kept = {id(it) for it in keep}
    sec["items"] = [it for it in items if id(it) in kept]


# ---------------- repeat guard ----------------
# Who keeps a story when two sections have it. Events, clips, promo reads and saved bits are left out on purpose:
# they repeat by design (a dated listing, a sound bite of a story, a scheduled read, a bit that stays until used).
GUARD_SECS = ("buzz", "lifestyle", "officeschool", "mood", "mental", "flash", "cross")
LOOK_BACK = 5          # earlier sheets to compare with (one show week)
SHEET_FILE = re.compile(r"^(\d{4}-\d{2}-\d{2})-hot-sheet\.json$")


def cut_text(sec, it):
    """Take one item's body out of section.content. False if it isn't there word for word."""
    content, body = sec.get("content"), it.get("body")
    if not isinstance(content, str) or not isinstance(body, str) or not body.strip():
        return False
    at = content.rfind(body)   # the later copy, if the same text is printed twice
    if at < 0:
        return False
    br = r"(?:\s*<br\s*/?>\s*)+"
    left = re.sub(br + r"$", "", content[:at])
    right = re.sub(r"^" + br, "", content[at + len(body):])
    sec["content"] = left + ("<br><br>" if left and right else "") + right
    return True


def body_words(it):
    return set(norm_title(it.get("body") or it.get("description")).split())


def repeat_level(a, b, same_day=False):
    """'same' = safe to cut, 'maybe' = tell a person, '' = different stories.
    On a later day the bar is higher, because a returning story may carry an update."""
    A, B = body_words(a), body_words(b)
    small = min(len(A), len(B))
    overlap = len(A & B) / small if small >= 15 else 0
    title = near_same(norm_title(a.get("title")), norm_title(b.get("title")))
    ua = norm_url(a.get("article_url") or a.get("url"))
    link = bool(ua) and ua == norm_url(b.get("article_url") or b.get("url"))
    if (title and (link or overlap >= 0.7)) or overlap >= (0.7 if same_day else 0.9):
        return "same"
    return "maybe" if title or overlap >= 0.7 else ""


def guard_rows(sheet):
    for key in GUARD_SECS:
        sec = sheet.get(key)
        if not isinstance(sec, dict):
            continue
        for lst in ("items", "localBench"):
            for it in list(sec.get(lst) or []):
                if isinstance(it, dict):
                    yield key, sec, lst, it


def earlier_sheets(path):
    """[(date, sheet)] for the few sheets before this one, newest first."""
    folder = os.path.dirname(os.path.abspath(path))
    m = re.match(r"^(\d{4}-\d{2}-\d{2})-", os.path.basename(path))
    try:
        day = m.group(1) if m else str((load(path).get("weather") or {}).get("updated") or "")[:10]
        days = sorted((x.group(1) for x in map(SHEET_FILE.match, os.listdir(folder)) if x), reverse=True)
    except (OSError, ValueError, AttributeError):
        return []
    out = []
    for d in [d for d in days if day and d < day][:LOOK_BACK]:
        try:
            out.append((d, load(os.path.join(folder, f"{d}-hot-sheet.json"))))
        except (OSError, ValueError):
            continue
    return out


def guard_repeats(sheet, earlier, notes):
    cuts, maybes, kept = [], [], []
    old = [(f"{d} {k}", it, False) for d, doc in earlier if isinstance(doc, dict) for k, _s, _l, it in guard_rows(doc)]
    for key, sec, lst, it in guard_rows(sheet):
        name = str(it.get("title") or it.get("id") or "")[:90]
        hits = [(w, lv) for w, o, today in kept + old for lv in [repeat_level(it, o, today)] if lv]
        same = next((w for w, lv in hits if lv == "same"), None)
        # never leave a section empty, and never cut a card whose text can't be taken off the page with it
        if same and (lst == "localBench" or (len(sec["items"]) > 1 and cut_text(sec, it))):
            sec[lst] = [x for x in sec[lst] if x is not it]
            cuts.append({"title": name, "section": key, "already": same})
            notes.append(f"repeat cut: {key}: {name!r} (already in {same})")
            continue
        if hits:
            maybes.append({"title": name, "section": key, "already": same or hits[0][0]})
            notes.append(f"POSSIBLE REPEAT, left in: {key}: {name!r} (see {same or hits[0][0]})")
        kept.append((key, it, True))
    for key in {c["section"] for c in cuts}:   # close the gaps so a second run writes the same file
        items = [i for i in sheet[key].get("items") or [] if isinstance(i, dict)]
        for n, it in enumerate(sorted(items, key=lambda i: i.get("rank") or 0), 1):
            it["rank"] = n
    return cuts, maybes


def section_sig(sec):
    import hashlib
    core = {k: v for k, v in sec.items() if k not in ("as_of", "as_of_src", "as_of_sig", "stale_after")}
    if isinstance(core.get("items"), list):
        core["items"] = [{k: v for k, v in it.items() if k not in ("rank", "verify")} if isinstance(it, dict) else it
                         for it in core["items"]]
    return hashlib.sha1(json.dumps(core, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:12]


def stamp_section(sec, file_mtime):
    times = [t for t in (item_time(it) for it in sec.get("items") or [] if isinstance(it, dict)) if t]
    sig = section_sig(sec)
    if times:
        as_of, src = max(times), "items"
    elif parse_t(sec.get("as_of")) and sec.get("as_of_sig") == sig:
        as_of, src = parse_t(sec["as_of"]), sec.get("as_of_src") or "file"
    else:
        as_of, src = file_mtime, "file"
    sec["as_of"] = iso_et(as_of)
    sec["as_of_src"] = src
    sec["as_of_sig"] = sig
    sec["stale_after"] = iso_et(as_of + timedelta(hours=STALE_H))


# ---------------- clips ----------------
def mmss(sec):
    sec = int(round(float(sec)))
    return f"{sec // 60}:{sec % 60:02d}"


def probe(path):
    try:
        out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                             capture_output=True, text=True, timeout=15).stdout.strip()
        return round(float(out), 1) if out else None
    except Exception:
        return None


def clip_kind(slot, title):
    t = f"{slot} {title}".upper()
    if re.search(r"SUPERCUT|OPENER", t): return "opener"
    if re.search(r"LATE-?\s?NIGHT|KIMMEL|FALLON|COLBERT|SNL", t): return "late-night"
    if re.search(r"STAND-?\s?UP|COMEDY|DRY BAR", t): return "comedy"
    if re.search(r"NEWS|ANCHOR|CNN|ABC|FOX|NBC|CBS", t): return "news"
    if re.search(r"GUEST|INTERVIEW", t): return "guest"
    return "trending"


NAME_KEYS = ("performer", "comedian", "artist", "who", "speaker", "credit")


def _secs_from_value(v):
    if v is None or v == "":
        return None
    if isinstance(v, (int, float)) and v > 0:
        return int(round(float(v)))
    s = str(v).strip()
    m = re.match(r"^(\d+):(\d{2})$", s)
    if m:
        return int(m.group(1)) * 60 + int(m.group(2))
    try:
        f = float(s)
        if f > 0:
            return int(round(f))
    except ValueError:
        pass
    return None


def coerce_secs(item, path=None):
    """Fill integer secs (and duration / duration_sec) when missing."""
    if not isinstance(item, dict):
        return item
    sec = _secs_from_value(item.get("secs"))
    if not sec:
        for key in ("duration_sec", "duration"):
            sec = _secs_from_value(item.get(key))
            if sec:
                break
    if not sec:
        mt = re.search(r"\((?:TIGHT\s+)?(\d+):(\d{2})\)", str(item.get("title") or ""))
        if mt:
            sec = int(mt.group(1)) * 60 + int(mt.group(2))
    if not sec and path and os.path.isfile(path):
        d = probe(path)
        if d:
            sec = int(round(d))
            if not item.get("duration_sec"):
                item["duration_sec"] = float(d)
    if sec:
        item["secs"] = sec
        if not item.get("duration"):
            item["duration"] = mmss(sec)
        if item.get("duration_sec") in (None, ""):
            raw = item.get("duration")
            item["duration_sec"] = float(raw) if isinstance(raw, (int, float)) and raw > 0 else float(sec)
    return item


def _clip_audio_path(item, day):
    fn = os.path.basename(str(item.get("file") or item.get("audio") or item.get("path") or ""))
    if day and fn and os.path.isfile(os.path.join(day, fn)):
        return os.path.join(day, fn)
    for key in ("audio", "path"):
        a = str(item.get(key) or "")
        if a and os.path.isfile(a):
            return a
    return None


def fill_all_clip_secs(sheet, date, clips_root, notes):
    day = os.path.join(clips_root, date) if date and clips_root else ""
    lists = []
    if isinstance(sheet.get("clips"), dict) and isinstance(sheet["clips"].get("clips"), list):
        lists.append(sheet["clips"]["clips"])
    if isinstance(sheet.get("newsclips"), dict) and isinstance(sheet["newsclips"].get("clips"), list):
        lists.append(sheet["newsclips"]["clips"])
    court = sheet.get("courtney")
    if isinstance(court, dict) and isinstance(court.get("clips"), list):
        lists.append(court["clips"])
    n = filled = 0
    for lst in lists:
        for c in lst:
            if not isinstance(c, dict):
                continue
            n += 1
            had = c.get("secs")
            coerce_secs(c, _clip_audio_path(c, day))
            if c.get("secs") and not had:
                filled += 1
    notes.append(f"clips secs: {sum(1 for lst in lists for c in lst if isinstance(c, dict) and c.get('secs'))}/{n} have secs ({filled} filled)")


def build_clips(sheet, date, clips_root, notes):
    day = os.path.join(clips_root, date)
    if not os.path.isdir(day):
        notes.append(f"clips: no folder {day}; clips[] left as is")
        return
    files = sorted(f for f in os.listdir(day) if AUDIO_RE.fullmatch(f))
    nc = {}
    try:
        nc = load(os.path.join(day, "new-cuts.json"))
    except Exception:
        pass
    meta = {}
    for c in nc.get("new_clips") or []:
        meta[os.path.basename(c.get("file") or "")] = c
    replaces = {}
    for t in nc.get("tight_versions") or []:
        fn = os.path.basename(t.get("file") or "")
        if fn and t.get("replaces"):
            replaces[t["replaces"]] = fn
            meta.setdefault(fn, {}).update({k: t[k] for k in ("duration_sec", "in_words", "out_words") if k in t})
    for f in files:  # *-tight.mp3 convention even without the manifest
        if f.endswith("-tight.mp3"):
            orig = f[:-len("-tight.mp3")] + ".mp3"
            if orig in files:
                replaces.setdefault(orig, f)
    tight_of = {v: k for k, v in replaces.items()}
    sec = sheet.setdefault("clips", {"id": "clips", "title": "Trending Audio", "category": "Clips", "type": "text", "content": ""})
    old = [c for c in (sec.get("clips") or []) if isinstance(c, dict)]
    by_file = {}
    for c in old:
        fn = os.path.basename(str(c.get("file") or c.get("audio") or ""))
        if fn:
            by_file[fn] = c
    # 2026-12-14 card fix: clips that live only in newsclips.clips[] (or courtney) still carry their
    # title/body/describer/leadIn/setup. Use them when clips.clips[] has no entry for the file.
    for _sec in ("newsclips", "courtney"):
        _s = sheet.get(_sec)
        if isinstance(_s, dict):
            for c in _s.get("clips") or []:
                if isinstance(c, dict):
                    fn = os.path.basename(str(c.get("file") or c.get("audio") or ""))
                    if fn and fn not in by_file and c.get("title"):
                        by_file[fn] = c
    court, out = [], []
    for f in files:
        if f in replaces and replaces[f] in files:
            continue  # original replaced by its tight version
        if f.startswith("court-"):
            court.append(f)
            # v59p-fullaudio: also keep court-* in the shared trending list (no continue)
        base = by_file.get(f) or (by_file.get(tight_of[f]) if f in tight_of else None)
        m = meta.get(f, {})
        mnum = re.match(r"^(c\d+)", f)
        cid = (base or {}).get("id") or (f"{date}-{mnum.group(1)}" if mnum else f"{date}-{os.path.splitext(f)[0]}")
        title = (base or {}).get("title") or m.get("title") or os.path.splitext(f)[0].replace("-", " ").upper()
        slot = (base or {}).get("slot") or ("SHOW OPENER SUPERCUT" if "supercut" in f else "TRENDING AUDIO")
        body = (base or {}).get("body")
        if not body:
            bits = [f"{title} · {slot}"]
            if m.get("set_up"): bits.append("SET UP: " + m["set_up"])
            if m.get("in_words"): bits.append(f'IN: "{m["in_words"]}" OUT: "{m.get("out_words", "")}"')
            if m.get("source_url"): bits.append("Source: " + m["source_url"])
            if m.get("flags"): bits.append(("READY · " if m.get("status") == "READY" else "") + "FLAG: " + m["flags"])
            body = "<br>".join(bits)
        dur = m.get("duration_sec") or (base or {}).get("duration_sec")
        if not dur:
            mt = re.search(r"\((?:TIGHT\s+)?(\d+):(\d{2})\)", str(title))
            dur = int(mt.group(1)) * 60 + int(mt.group(2)) if mt else probe(os.path.join(day, f))
        item = dict(base or {})
        item.update({"id": cid, "slot": slot, "title": title, "body": body,
                     "audio": os.path.join(day, f), "file": f,
                     "ready": bool((base or {}).get("ready", m.get("status", "READY") == "READY"))})
        if dur:
            item["duration_sec"] = float(dur)
            item["duration"] = mmss(dur)
            item["secs"] = int(round(float(dur)))
        for k in NAME_KEYS:
            if m.get(k) and not item.get(k):
                item[k] = m[k]
        if m.get("set_up") and "intro_sec" not in item:
            item["intro_sec"] = round(len(m["set_up"].split()) / 2.7)  # ~160 wpm talk-up
        item["kind"] = item.get("kind") or clip_kind(slot, title)
        if f in tight_of:
            item["tight"] = True
            item["replaces"] = tight_of[f]
        out.append(item)
    sec["clips"] = out
    if court:
        cj = sheet.get("courtney")
        if isinstance(cj, dict):
            have = {os.path.basename(str(c.get("file") or "")) for c in cj.get("clips") or [] if isinstance(c, dict)}
            for f in court:
                if f not in have:
                    d = probe(os.path.join(day, f))
                    rec = {"file": f, "path": os.path.join(day, f), "title": os.path.splitext(f)[0][6:].replace("-", " ").title(),
                           "duration": mmss(d) if d else ""}
                    if d:
                        rec["duration_sec"] = float(d)
                        rec["secs"] = int(round(d))
                    cj.setdefault("clips", []).append(rec)
    notes.append(f"clips: {len(out)} in clips[] ({sum(1 for c in out if c.get('tight'))} tight), {len(court)} courtney")


def rebuild_audio(sheet, audio, notes):
    changed = 0
    for k, v in sheet.items():
        if k in PROTECT and k in audio:
            continue
        if isinstance(v, dict) and audio.get(k) != v:
            audio[k] = v
            changed += 1
    have = {k for k in audio if k.startswith("clip-")}
    missing = [c.get("id") for c in (sheet.get("clips") or {}).get("clips") or []
               if isinstance(c, dict) and ("clip-" + str(c.get("id"))) not in have]
    notes.append(f"audio: {changed} section keys refreshed; clips without a data-URI entry: {missing or 'none'}")
    return audio


def normalize(sheet, path, clips_root, notes):
    m = re.search(r"(\d{4}-\d{2}-\d{2})", os.path.basename(path))
    date = m.group(1) if m else str(((sheet.get("weather") or {}).get("updated") or ""))[:10]
    try:
        mtime = datetime.fromtimestamp(os.path.getmtime(path), tz=timezone.utc)
    except OSError:
        mtime = datetime.now(timezone.utc)
    for k, v in sheet.items():
        if k in SKIP_SECS or not isinstance(v, dict):
            continue
        if not ("content" in v or "title" in v):
            continue
        fix_items(v, notes, k)
    old = (sheet.get("_normalized") or {}).get("repeats") or []   # a second run finds nothing left to cut; keep the record
    cuts, maybes = guard_repeats(sheet, earlier_sheets(path), notes)
    for k, v in sheet.items():
        if k in SKIP_SECS or not isinstance(v, dict) or not ("content" in v or "title" in v):
            continue
        stamp_section(v, mtime)
    if date:
        build_clips(sheet, date, clips_root, notes)
    fill_all_clip_secs(sheet, date, clips_root, notes)
    if isinstance(sheet.get("clips"), dict):
        stamp_section(sheet["clips"], mtime)
    sheet["_normalized"] = {"version": 1, "stale_hours": STALE_H, "repeats": old + cuts, "maybe_repeats": maybes}
    return sheet


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("sheet")
    ap.add_argument("--out")
    ap.add_argument("--audio")
    ap.add_argument("--audio-out")
    ap.add_argument("--clips-root", default="/workspace/morning-rush/clips")
    ap.add_argument("--now")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--no-audio", action="store_true", help="skip the -audio.json rebuild (e.g. for latest-hot-sheet.json)")
    a = ap.parse_args(argv)
    sheet = load(a.sheet)
    before = {k: json.dumps(sheet.get(k), sort_keys=True) for k in PROTECT}
    notes = []
    normalize(sheet, a.sheet, a.clips_root, notes)
    for k in PROTECT:
        if json.dumps(sheet.get(k), sort_keys=True) != before[k]:
            print(f"ABORT: {k} changed; nothing written", file=sys.stderr)
            return 2
    now = parse_t(a.now) if a.now else datetime.now(timezone.utc)
    stale = [k for k, v in sheet.items() if isinstance(v, dict) and parse_t(v.get("stale_after")) and parse_t(v["stale_after"]) <= now]
    notes.append(f"stale (12h+) at {iso_et(now)}: {stale or 'none'}")
    thin = []
    for k, v in sheet.items():
        if k in SKIP_SECS or k in PROTECT or not isinstance(v, dict):
            continue
        for it in v.get("items") or []:
            if isinstance(it, dict) and not any(it.get(f) for f in ("body", "summary", "description")):
                thin.append(f"{k}:{str(it.get('title', ''))[:40]}")
    if thin:
        print(f"WARNING: {len(thin)} card(s) have no body/summary/description (app shows recap only): " + "; ".join(thin[:12]), file=sys.stderr)
    out = a.out or a.sheet
    data = dump_bytes(sheet)
    if not a.check:
        try:
            same = open(out, "rb").read() == data
        except OSError:
            same = False
        if not same:
            write_atomic(out, data)
        notes.append(f"sheet -> {out} ({'unchanged' if same else 'written'})")
    audio_in = None if a.no_audio else a.audio
    if audio_in is None and not a.no_audio:
        cand = re.sub(r"-hot-sheet\.json$", "-hot-sheet-audio.json", a.sheet)
        audio_in = cand if cand != a.sheet and os.path.isfile(cand) else None
    if audio_in:
        audio = rebuild_audio(sheet, load(audio_in), notes)
        aout = a.audio_out or audio_in
        adata = (json.dumps(audio, ensure_ascii=False) + "\n").encode("utf-8")
        if not a.check:
            try:
                same = open(aout, "rb").read() == adata
            except OSError:
                same = False
            if not same:
                write_atomic(aout, adata)
            notes.append(f"audio -> {aout} ({'unchanged' if same else 'written'})")
    print("\n".join(notes))
    return 0


if __name__ == "__main__":
    sys.exit(main())
