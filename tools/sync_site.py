#!/usr/bin/env python3
"""Bring the published daily files in _site up to date, touching only what changed.

  sync_site.py --src DIR --site DIR --clips DIR --audio-days N [--fb DIR ...]
  sync_site.py --verify --site DIR     check the staged commit is complete (exit 1 if not)

Sheets, clips and Facebook graphics that no longer have a source are removed; everything else is
copied only when its content differs, so an unchanged file is never rewritten, re-encoded or re-hashed by git.

YYYY-MM-DD-hot-sheet-audio.json repeats, as text, the MP3s already in clips/. It is published only for a
day with clips the app can't play from those MP3s (the same test as clipsPublished() in js/app.js).

Encoding a clip changes its bytes, so a clip can't be compared with its source. What each published clip was
made from is remembered in <src>/.publish-clips.json. Deleting that file is safe: the next run redoes every clip.
"""
import argparse, filecmp, json, os, re, shutil, subprocess, sys, tempfile

import strip_private

DATED = re.compile(r'^(\d{4}-\d{2}-\d{2})-hot-sheet(?:-(br|audio))?\.json$')
DAY = re.compile(r'^\d{4}-\d{2}-\d{2}$')
AUDIO = re.compile(r'[\w.-]+\.(?:mp3|m4a|wav|aac|ogg)\b', re.I)
IMAGES = ('.png', '.jpg', '.jpeg', '.webp')
TOOLS = os.path.dirname(os.path.abspath(__file__))


def warn(msg):
    print(f'WARNING: {msg}', file=sys.stderr)


def load(path, default=None):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def stamp(path):
    st = os.stat(path)
    return [st.st_size, st.st_mtime_ns]


def sheet_name(day, kind):
    return f'{day}-hot-sheet{"" if kind == "main" else "-" + kind}.json'


def copy_changed(src, dest):
    """Copy src over dest unless the content is already the same. True if dest was written."""
    if os.path.isfile(dest):
        if stamp(src) == stamp(dest):
            return False
        if os.path.getsize(src) == os.path.getsize(dest) and filecmp.cmp(src, dest, shallow=False):
            shutil.copystat(src, dest)      # same content: next time the quick check is enough
            return False
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    shutil.copy2(src, dest)
    return True


def files_under(root):
    return [os.path.relpath(os.path.join(r, f), root) for r, _dirs, fs in os.walk(root) for f in fs]


def remove_extra(root, wanted):
    """Delete files under root that are not in wanted, then empty folders. Returns how many files went."""
    gone = [f for f in files_under(root) if f not in wanted]
    for f in gone:
        os.unlink(os.path.join(root, f))
    for r, _dirs, _files in os.walk(root, topdown=False):
        if r != root and not os.listdir(r):
            os.rmdir(r)
    return len(gone)


def sync_fb(sources, dest):
    """Images in dated folders from every source; when two sources have the same file, the newer one wins."""
    wanted = {}
    for root in sources:
        for rel in files_under(root):
            if not rel.lower().endswith(IMAGES) or not DAY.match(rel.split(os.sep)[0]):
                continue
            path = os.path.join(root, rel)
            if rel not in wanted or os.path.getmtime(path) > os.path.getmtime(wanted[rel]):
                wanted[rel] = path
    written = sum(copy_changed(path, os.path.join(dest, rel)) for rel, path in wanted.items())
    return written, remove_extra(dest, wanted)


def listed_clips(sheet):
    out = []
    for key in ('clips', 'newsclips'):
        sec = sheet.get(key)
        if isinstance(sec, dict) and isinstance(sec.get('clips'), list):
            out += sec['clips']
    return out


def clip_tokens(sheet):
    out = []
    for key in ('clips', 'newsclips'):
        sec = sheet.get(key) or {}
        if isinstance(sec, dict) and isinstance(sec.get('clips'), list):
            for x in sec['clips']:
                if not isinstance(x, dict):
                    continue
                m = AUDIO.search(str(x.get('audio') or ''))
                cid = str(x.get('id') or '').strip()
                if m:
                    out.append(('file:' + m.group(0).lower(), m.group(0)))
                if cid:
                    out.append(('id:' + cid.lower(), cid))
        else:
            out += [('file:' + n.lower(), n) for n in sorted(set(AUDIO.findall(json.dumps(sec))))]
    return [t for t in out if 'opener-supercut' not in t[0]]


def held_clips(src):
    """Clips held for another day (holds-YYYY-MM-DD.json from fetch_holds.py): their audio is always kept."""
    held = {}
    for f in os.listdir(src):
        m = re.match(r'^holds-(\d{4}-\d{2}-\d{2})\.json$', f)
        for c in ((load(os.path.join(src, f)) or {}).get('clips') or []) if m else []:
            if c.get('held'):
                held.setdefault(m.group(1), set()).update(AUDIO.findall(str(c.get('audio') or '')))
    return held


def resolve_clip(root, day, name, clip_days):
    """The clip from its own day, else from the most recent earlier day that has it."""
    for d in [day] + [x for x in reversed(clip_days) if x < day]:
        if os.path.isfile(os.path.join(root, d, name)):
            return os.path.join(root, d, name), d
    return None, None


def publish_clip(source, dest, made):
    """Radio-clean source into dest unless dest is already made from it. Returns (written, record or None)."""
    src_stamp = stamp(source)
    if made and made.get('src') == [source, *src_stamp] and os.path.isfile(dest) and made.get('dest') == stamp(dest):
        return False, made
    fd, tmp = tempfile.mkstemp(suffix=os.path.splitext(dest)[1])
    os.close(fd)
    try:
        shutil.copyfile(source, tmp)
        os.chmod(tmp, 0o644)
        r = subprocess.run([sys.executable, os.path.join(TOOLS, 'sanitize_clips.py'), tmp], capture_output=True, text=True)
        clean = r.returncode == 0
        if not clean:
            warn(f'{os.path.basename(dest)} published as it is: {(r.stdout or r.stderr).strip()[:300]}')
        os.chmod(tmp, 0o644)
        written = not (os.path.isfile(dest) and filecmp.cmp(tmp, dest, shallow=False))
        if written:
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            shutil.move(tmp, dest)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)
    return written, ({'src': [source, *src_stamp], 'dest': stamp(dest)} if clean else None)   # a failed clean is tried again next time


def sync_sheets(src, site, clips, audio_days):
    dates = {}
    for f in sorted(os.listdir(src)):
        m = DATED.match(f)
        if m:
            dates.setdefault(m.group(1), set()).add(m.group(2) or 'main')
    audio_dates = set(sorted((d for d, kinds in dates.items() if 'audio' in kinds), reverse=True)[:audio_days])
    clip_days = sorted(d for d in os.listdir(clips) if DAY.match(d)) if os.path.isdir(clips) else []
    held = held_clips(src)
    state_path = os.path.join(src, '.publish-clips.json')
    made_before, made = load(state_path, {}) or {}, {}
    wanted_sheets, wanted_clips = {'latest-hot-sheet.json'}, set()
    index, first_seen, history = [], {}, {}
    n_sheets = n_clips = 0

    for d in sorted(dates):
        kinds = dates[d]
        sheets = {k: load(os.path.join(src, sheet_name(d, k))) for k in kinds}
        sheets = {k: s for k, s in sheets.items() if isinstance(s, dict)}
        entry = {'date': d, 'br': 'br' in kinds, 'audio': False, 'files': []}

        names = set(held.get(d, ()))
        if d in audio_dates or 'audio' not in kinds:
            for s in sheets.values():
                for key in ('clips', 'newsclips'):
                    names |= set(AUDIO.findall(json.dumps(s.get(key) or {})))
        for n in sorted(names):
            source, day = resolve_clip(clips, d, n, clip_days)
            if not source:
                warn(f'clip referenced in {d} sheet but no audio file anywhere: {n}')
                continue
            rel = f'{d}/{n}'
            written, record = publish_clip(source, os.path.join(site, 'clips', rel), made_before.get(rel))
            if record:
                made[rel] = record
            if written:
                n_clips += 1
                if day != d:
                    print(f'carryover: {n} from {day} -> clips/{d}/')
            wanted_clips.add(rel)
            entry['files'].append(n)

        listed = listed_clips(sheets.get('main') or {})
        playable = bool(listed) and all(
            isinstance(c, dict) and str(c.get('audio') or c.get('file') or '').split('/')[-1] in entry['files'] for c in listed)
        entry['audio'] = d in audio_dates and not playable
        for k in kinds:
            if k == 'audio' and not entry['audio']:
                continue
            wanted_sheets.add(sheet_name(d, k))
            n_sheets += copy_changed(os.path.join(src, sheet_name(d, k)), os.path.join(site, sheet_name(d, k)))
        entry['main'] = 'main' in kinds
        index.append(entry)

        repeats = {}
        for tok, label in [t for k in sorted(sheets) for t in clip_tokens(sheets[k])]:
            if first_seen.setdefault(tok, d) < d and label not in repeats:
                warn(f'repeat clip in {d} sheet: {label} (first seen {first_seen[tok]})')
                repeats[label] = first_seen[tok]
        history[d] = {'repeats': [{'name': n, 'first': f} for n, f in repeats.items()]}

    gone = [f for f in os.listdir(site) if DATED.match(f) and f not in wanted_sheets]
    for f in gone:
        os.unlink(os.path.join(site, f))
    n_gone = remove_extra(os.path.join(site, 'clips'), wanted_clips)

    weather = (load(os.path.join(src, 'latest-hot-sheet.json')) or {}).get('weather') or {}
    latest = str(weather.get('updated', ''))[:10] or None
    with open(os.path.join(site, 'sheets.json'), 'w') as f:
        json.dump({'latest': latest, 'dates': index, 'clipFirst': first_seen, 'clipHistory': history}, f, indent=1)
    with open(state_path + '.tmp', 'w') as f:
        json.dump(made, f)
    os.replace(state_path + '.tmp', state_path)
    print(f'sheets: {len(index)} days, {n_sheets} copied, {len(gone)} removed; '
          f'clips: {len(wanted_clips)}, {n_clips} updated, {n_gone} removed; latest: {latest}')


def verify(site):
    """Every sheet and clip that the staged sheets.json lists must be in the commit too."""
    git = lambda *a: subprocess.run(['git', '-C', site, *a], check=True, capture_output=True, text=True).stdout
    staged = set(git('ls-files', '-z').split('\0'))
    missing = []
    for e in json.loads(git('show', ':sheets.json'))['dates']:
        names = [sheet_name(e['date'], k) for k in ('main', 'br', 'audio') if e.get(k)]
        names += [f'clips/{e["date"]}/{n}' for n in e.get('files') or []]
        missing += [n for n in names if n not in staged]
    if missing:
        print(f'{len(missing)} files listed in sheets.json are missing from this publish, e.g. {missing[0]}', file=sys.stderr)
    return 1 if missing else 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--site', required=True)
    ap.add_argument('--src')
    ap.add_argument('--clips')
    ap.add_argument('--audio-days', type=int, default=30)
    ap.add_argument('--fb', action='append', default=[])
    ap.add_argument('--verify', action='store_true')
    a = ap.parse_args()
    if a.verify:
        return verify(a.site)
    if not a.src or not a.clips:
        ap.error('--src and --clips are required')
    written, gone = sync_fb(a.fb, os.path.join(a.site, 'fb'))
    print(f'fb graphics: {written} copied, {gone} removed')
    sync_sheets(a.src, a.site, a.clips, a.audio_days)
    strip_private.run([a.site], fix=True)      # AJ's own bits never go public, whatever the source folder holds
    return 0


if __name__ == '__main__':
    sys.exit(main())
