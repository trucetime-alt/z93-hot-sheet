#!/usr/bin/env bash
# Publish the Z93 Hot Sheet daily data + audio clips to GitHub Pages (trucetime-alt/z93-hot-sheet).
#
# GitHub `main` is the SINGLE MASTER for all app code (index.html, css/, js/app.js, sw.js),
# repo docs (HANDOFF.md, docs/), workflows (.github/), worker/, tools/, and prep/.
# This script NEVER overwrites app code from /workspace/hot-sheet/ and NEVER force-pushes main.
#
#   tools/publish_pages.sh            refresh daily data + commit locally (no network)
#   tools/publish_pages.sh --push     pull main -> refresh daily data -> commit -> push to main (needs GITHUB_TOKEN_HOTSHEET)
#   tools/publish_pages.sh --setup    like --push, and first creates the repo / turns on Pages if missing
#
# The token is only read from the environment at git fetch/push time; it is never printed or written to disk.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1

SRC=/workspace/hot-sheet
CLIPS=/workspace/morning-rush/clips
SITE="$SRC/_site"
REPO=trucetime-alt/z93-hot-sheet
REMOTE_URL="https://github.com/$REPO.git"
AUDIO_DAYS="${AUDIO_DAYS:-30}"     # keep audio (-audio.json + MP3s) for the newest N sheet dates
MODE="${1:-}"

# sanitize_clips.py needs TMPDIR on the same disk as _site (cross-device link error on /tmp).
case "${TMPDIR:-/tmp}" in /workspace/*) ;; *) export TMPDIR=/workspace/hs-tmp ;; esac
mkdir -p "$TMPDIR"

# Token supplied by a one-shot credential helper reading the env; nothing is stored in .git/config.
git_auth() {
  git -c credential.helper= \
      -c 'credential.helper=!f() { echo username=x-access-token; echo "password=${GITHUB_TOKEN_HOTSHEET}"; }; f' \
      "$@"
}

# Bring in any commits pushed to GitHub main (e.g. merged PRs from Claude, Grok Build, or AJ)
# before rebuilding data or pushing. Aborts cleanly on conflict — never force-pushes or clobbers.
sync_with_remote() {
  if ! git_auth fetch -q "$REMOTE_URL" main; then
    echo "ERROR: could not fetch remote main from GitHub; aborting." >&2
    return 1
  fi
  if git merge-base --is-ancestor FETCH_HEAD HEAD; then
    return 0
  fi
  echo "remote main has new commits ($(git rev-parse --short FETCH_HEAD)); syncing"
  if ! git diff --quiet || ! git diff --cached --quiet; then
    echo "ERROR: uncommitted changes in _site; not merging. Resolve by hand." >&2
    return 1
  fi
  if git merge --ff-only FETCH_HEAD >/dev/null 2>&1; then
    echo "fast-forwarded to remote main: $(git log -1 --format=%h' '%s)"
    return 0
  fi
  if ! git merge --no-edit --no-stat FETCH_HEAD >/dev/null 2>&1; then
    if [ -f .git/MERGE_HEAD ]; then git merge --abort || true; fi
    echo "ERROR: merge with remote main conflicted; merge aborted. Nothing pushed. Resolve by hand." >&2
    return 1
  fi
  echo "merged remote main: $(git log -1 --format=%h' '%s)"
}

# --- Step 1: Pull latest GitHub main FIRST when pushing (so GitHub is always the master) ---
mkdir -p "$SITE"
cd "$SITE"
[ -d .git ] || { git init -q -b main; }
git config user.name  >/dev/null || git config user.name  "Z93 Hot Sheet publisher"
git config user.email >/dev/null || git config user.email "hot-sheet@users.noreply.github.com"

if [ "$MODE" = "--push" ] || [ "$MODE" = "--setup" ]; then
  : "${GITHUB_TOKEN_HOTSHEET:?GITHUB_TOKEN_HOTSHEET is not set}"
  export GH_TOKEN="$GITHUB_TOKEN_HOTSHEET"
  if [ "$MODE" = "--setup" ]; then
    gh repo view "$REPO" >/dev/null 2>&1 || gh repo create "$REPO" --public \
      --description "Z93 Morning Rush Hot Sheet app (GitHub Pages)" >/dev/null
  fi
  sync_with_remote || exit 1
fi

# Verify repo-owned split app files exist in _site (pulled from GitHub main)
if [ ! -s "$SITE/index.html" ] || ! grep -q '<script src="js/app.js"></script>' "$SITE/index.html" || [ ! -s "$SITE/js/app.js" ] || [ ! -s "$SITE/css/app.css" ]; then
  echo "ERROR: $SITE is missing the split app (index.html, css/app.css, js/app.js). Pull from GitHub main first; nothing published." >&2
  exit 1
fi

# --- Safety stop: never publish from a machine whose source folders are empty or incomplete ---
# Step 3 deletes the published sheets, clips and FB graphics and copies them back from $SRC, $CLIPS and /workspace/z93/fb.
# If those folders can't supply what is already published, stop here, before anything is changed.
# To shrink the site on purpose: ALLOW_SHRINK=1 tools/publish_pages.sh ...
if [ "${ALLOW_SHRINK:-0}" != 1 ]; then
  python3 - "$SRC" "$SITE" "$CLIPS" "$AUDIO_DAYS" "/workspace/z93/fb" <<'GUARD' || { echo "ERROR: safety stop; nothing changed, nothing published." >&2; exit 3; }
import os, re, sys
src, site, clips, keep, fb2 = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5]
def files(root):
    return [os.path.relpath(os.path.join(r, f), root) for r, _d, fs in os.walk(root) for f in fs]
pat = re.compile(r'^(\d{4}-\d{2}-\d{2})-hot-sheet(-br|-audio)?\.json$')
pub = [(m.group(1), m.group(2) or '', f) for f in os.listdir(site) for m in [pat.match(f)] if m]
kept = set(sorted({d for d, k, _ in pub if k == '-audio'}, reverse=True)[:keep])   # audio older than AUDIO_DAYS is meant to drop off
have_clips = {os.path.basename(f) for f in files(clips)}
have_fb = set(files(os.path.join(src, 'fb'))) | set(files(fb2))
groups = {
    'daily sheets': [(f, os.path.isfile(os.path.join(src, f))) for _d, k, f in pub if k != '-audio'],
    'audio sheets': [(f, os.path.isfile(os.path.join(src, f))) for d, k, f in pub if k == '-audio' and d in kept],
    'audio clips': [(f, os.path.basename(f) in have_clips) for f in files(os.path.join(site, 'clips')) if f.split(os.sep)[0] in kept],
    'FB graphics': [(f, f in have_fb) for f in files(os.path.join(site, 'fb')) if f.lower().endswith(('.png', '.jpg', '.jpeg', '.webp'))],
}
stop = False
for name, rows in groups.items():
    missing = sorted(f for f, ok in rows if not ok)
    if missing:
        print(f'WARNING: {len(missing)} of {len(rows)} published {name} are not in the source folders, e.g. {missing[0]}', file=sys.stderr)
    if len(missing) > 2 and len(missing) > len(rows) * 0.1:
        stop = True
if stop:
    print('Publishing now would delete them from the live site. Fill the source folders first.', file=sys.stderr)
sys.exit(1 if stop else 0)
GUARD
fi

# Keep /workspace/hot-sheet/ as a read-only mirror of GitHub's app code (never the other way around)
cp "$SITE/index.html" "$SRC/index.html"
mkdir -p "$SRC/css" "$SRC/js"
cp "$SITE"/css/*.css "$SRC/css/"
cp "$SITE/js/app.js" "$SRC/js/app.js"
[ -f "$SITE/sw.js" ] && cp "$SITE/sw.js" "$SRC/sw.js"

# Resolve tools directory (prefer repo's own tools/ so GitHub edits take effect automatically)
TOOLS="$SITE/tools"
[ -d "$TOOLS" ] && [ -f "$TOOLS/normalize_sheet.py" ] || TOOLS="$SRC/tools"

# --- Step 2: Refresh generated daily data JSONs in $SRC (all steps fail-soft) ---
timeout 180 python3 "$TOOLS/national_days.py" >/dev/null || echo "WARN: national_days.py failed; keeping existing days.json" >&2
TODAY=$(TZ=America/New_York date +%F)
DAY="$SRC/$TODAY-hot-sheet.json"
SAME=0
if [ -f "$DAY" ]; then
  cmp -s "$DAY" "$SRC/latest-hot-sheet.json" && SAME=1
  timeout 120 python3 "$TOOLS/normalize_sheet.py" "$DAY" --clips-root "$CLIPS" || echo "WARN: normalize failed; sheet left as is" >&2
  if [ "$SAME" = 1 ]; then cp "$DAY" "$SRC/latest-hot-sheet.json"; fi
fi
[ "$SAME" = 1 ] || timeout 60 python3 "$TOOLS/normalize_sheet.py" "$SRC/latest-hot-sheet.json" --no-audio --clips-root "$CLIPS" || echo "WARN: normalize latest failed" >&2
timeout 60 python3 "$TOOLS/build_index.py"   --src "$SRC" --clips-root "$CLIPS" --out "$SRC/archive-index.json" || echo "WARN: archive index failed" >&2
timeout 60 python3 "$TOOLS/build_song_db.py" --src "$SRC" --queue "$SRC/song-queue.json" --out "$SRC/song-db.json" || echo "WARN: song db failed" >&2
timeout 60 python3 "$TOOLS/build_preview.py" --date "$TODAY" --src "$SRC" --next "$SRC" --out "$SRC/tomorrow-preview.json" || echo "WARN: preview failed" >&2
timeout 60 python3 "$TOOLS/fetch_movies.py" --out "$SRC/movies.json" || echo "WARN: fetch_movies failed; keeping existing movies.json" >&2
timeout 30 python3 "$TOOLS/prune_past.py" --src "$SRC" || echo "WARN: prune_past failed; events/guests left as is" >&2
timeout 240 python3 "$TOOLS/concert_watch.py" || echo "WARN: concert_watch failed; keeping existing concerts.json" >&2
timeout 300 python3 "$TOOLS/tour_tracker.py" || echo "WARN: tour_tracker failed; keeping existing tours.json" >&2
timeout 150 python3 "$TOOLS/events_build.py" --src "$SRC" || echo "WARN: events_build failed; keeping existing events-feed.json" >&2

# --- Step 3: Refresh ONLY generated data, fb graphics, and audio clips in _site ---
# Repo-owned files (.git, .github, .gitignore, HANDOFF.md, README.md, CLAUDE.md, index.html,
# z93-hot-sheet.html, sw.js, manifest.webmanifest, icon.svg, css/, js/, worker/, docs/, tools/,
# prep/, stations/, static icons/sounders) are PRESERVED untouched from GitHub main.
rm -rf "$SITE/clips" "$SITE/fb"
find "$SITE" -maxdepth 1 -type f -regextype posix-extended -regex '.*/[0-9]{4}-[0-9]{2}-[0-9]{2}-hot-sheet(-(br|audio))?\.json$' -delete
rm -f "$SITE/sheets.json"

touch "$SITE/.nojekyll"
[ -f "$SRC/latest-hot-sheet.json" ] && cp "$SRC/latest-hot-sheet.json" "$SITE/"
[ -f "$SRC/days.json" ] && cp "$SRC/days.json" "$SITE/"
[ -f "$SRC/otc-backlog.json" ] && cp "$SRC/otc-backlog.json" "$SITE/"
[ -f "$SRC/billboard.json" ] && cp "$SRC/billboard.json" "$SITE/"

DATA_JSONS=(
  curation.json breaking.json played-summary.json manual-plays.json events.json
  scores-context.json onair.json local-games.json concerts.json tours.json
  station.json song-db.json archive-index.json tomorrow-preview.json sponsors.json
  countdowns.json station-reads.json giveaways.json gavin-sounder.json guests.json
  ticker.json pools.json songs.json schedules.json movies.json events-feed.json
  history-days-01.json history-days-02.json history-days-03.json history-days-04.json
  history-days-05.json history-days-06.json history-days-07.json history-days-08.json
  history-days-09.json history-days-10.json history-days-11.json history-days-12.json
  2026-11-30-studioline.json studioline.json studioq-library.json
)
for f in "${DATA_JSONS[@]}"; do
  [ -f "$SRC/$f" ] && cp "$SRC/$f" "$SITE/"
done

# Copy static assets / sounders only if missing from the repo (so GitHub stays master)
STATIC_ASSETS=(
  gavin-contest-sounder-v3.2.mp3 sugar-ray-contest-sounder.mp3
  z93-logo.png radar-base.svg radar-overlay.svg
  apple-touch-icon.png icon-192.png icon-512.png icon-maskable-192.png icon-maskable-512.png favicon-32.png
)
for f in "${STATIC_ASSETS[@]}"; do
  [ ! -f "$SITE/$f" ] && [ -f "$SRC/$f" ] && cp "$SRC/$f" "$SITE/"
done

# Facebook post graphics (PNG/JPG/WebP only). Copy date folders from
# $SRC/fb/<date>/ and /workspace/z93/fb/<date>/ into the site's fb/ folder.
python3 - "$SRC/fb" "/workspace/z93/fb" "$SITE/fb" <<'FBPY'
import os, shutil, sys
sources, dest = sys.argv[1:-1], sys.argv[-1]
for src in sources:
    if not os.path.isdir(src):
        continue
    for root, _dirs, files in os.walk(src):
        for name in files:
            if not name.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
                continue
            rel = os.path.relpath(os.path.join(root, name), src)
            top = rel.split(os.sep)[0]
            if not (len(top)==10 and top[4]=='-' and top[7]=='-' and top[:4].isdigit()):
                continue
            out = os.path.join(dest, rel)
            src_path = os.path.join(root, name)
            if os.path.isfile(out) and os.path.getmtime(out) >= os.path.getmtime(src_path):
                continue
            os.makedirs(os.path.dirname(out), exist_ok=True)
            shutil.copy2(src_path, out)
FBPY

python3 - "$SRC" "$SITE" "$CLIPS" "$AUDIO_DAYS" "$TOOLS" <<'PY'
import json, os, re, shutil, sys, subprocess
src, site, clips, keep, tools = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5]
pat = re.compile(r'^(\d{4}-\d{2}-\d{2})-hot-sheet(?:-(br|audio))?\.json$')
def list_clip_days(root):
    if not os.path.isdir(root): return []
    return sorted(n for n in os.listdir(root) if re.match(r'^\d{4}-\d{2}-\d{2}$', n) and os.path.isdir(os.path.join(root, n)))
def resolve_clip(root, day, name, all_days):
    direct=os.path.join(root, day, name)
    if os.path.isfile(direct): return direct, day
    for d in reversed([x for x in all_days if x<day]):
        cand=os.path.join(root, d, name)
        if os.path.isfile(cand): return cand, d
    return None, None
dates = {}
for f in sorted(os.listdir(src)):
    m = pat.match(f)
    if m: dates.setdefault(m.group(1), set()).add(m.group(2) or 'main')
audio_dates = sorted([d for d, v in dates.items() if 'audio' in v], reverse=True)[:keep]
mp3re = re.compile(r'[\w.-]+\.(?:mp3|m4a|wav|aac|ogg)\b', re.I)
# clips held for tomorrow (holds-YYYY-MM-DD.json from tools/fetch_holds.py): always keep their audio
held = {}
for f in os.listdir(src):
    hm = re.match(r'^holds-(\d{4}-\d{2}-\d{2})\.json$', f)
    if not hm: continue
    try: hdoc = json.load(open(os.path.join(src, f)))
    except Exception: continue
    for c in hdoc.get('clips') or []:
        if c.get('held'): held.setdefault(hm.group(1), set()).update(mp3re.findall(str(c.get('audio') or '')))
index = []
for d in sorted(dates):
    v = dates[d]; entry = {'date': d, 'br': 'br' in v, 'audio': False, 'files': []}
    for kind in ('main', 'br', 'audio'):
        if kind not in v: continue
        name = f'{d}-hot-sheet{"" if kind=="main" else "-"+kind}.json'
        if kind == 'audio' and d not in audio_dates: continue
        shutil.copyfile(os.path.join(src, name), os.path.join(site, name))
        if kind == 'audio': entry['audio'] = True
    names = set(held.get(d, ()))
    if d in audio_dates or 'audio' not in v:
        for kind in v:
            name = f'{d}-hot-sheet{"" if kind=="main" else "-"+kind}.json'
            try: sheet = json.load(open(os.path.join(src, name)))
            except Exception: continue
            for key in ('clips', 'newsclips'):
                names |= set(mp3re.findall(json.dumps(sheet.get(key) or {})))
    all_clip_days = list_clip_days(clips)
    if names:
        for n in sorted(names):
            src_path, src_day = resolve_clip(clips, d, n, all_clip_days)
            if not src_path:
                print(f'WARNING: clip referenced in {d} sheet but no audio file anywhere: {n}', file=sys.stderr)
                continue
            os.makedirs(os.path.join(site, 'clips', d), exist_ok=True)
            dest = os.path.join(site, 'clips', d, n)
            shutil.copyfile(src_path, dest)
            if src_day != d:
                print(f'carryover: {n} from {src_day} -> clips/{d}/')
            sanit = os.path.join(tools, 'sanitize_clips.py')
            if os.path.isfile(sanit):
                subprocess.run(['python3', sanit, dest], check=False)
            entry['files'].append(n)
    entry['main'] = 'main' in v
    index.append(entry)
latest = None
try:
    w = json.load(open(os.path.join(src, 'latest-hot-sheet.json'))).get('weather', {})
    latest = str(w.get('updated', ''))[:10] or None
except Exception: pass
def clip_tokens(sheet):
    out = []
    for key in ('clips', 'newsclips'):
        sec = sheet.get(key) or {}
        if isinstance(sec, dict) and isinstance(sec.get('clips'), list):
            for x in sec['clips']:
                if not isinstance(x, dict):
                    continue
                cid = str(x.get('id') or '').strip()
                audio = str(x.get('audio') or '')
                m = mp3re.search(audio)
                fn = (m.group(0) if m else '').split('/')[-1]
                if fn:
                    out.append(('file:' + fn.lower(), fn))
                if cid:
                    out.append(('id:' + cid.lower(), cid))
        else:
            for n in set(mp3re.findall(json.dumps(sec))):
                fn = n.split('/')[-1]
                out.append(('file:' + fn.lower(), fn))
    return out
clip_first = {}
clip_history = {}
for d in sorted(dates):
    toks = []
    for kind in dates[d]:
        name = f'{d}-hot-sheet{"" if kind=="main" else "-"+kind}.json'
        path = os.path.join(src, name)
        if not os.path.isfile(path):
            continue
        try:
            sheet = json.load(open(path))
        except Exception:
            continue
        toks.extend(clip_tokens(sheet))
    toks = [t for t in toks if 'opener-supercut' not in t[0]]
    repeats, warned = [], set()
    for tok, label in toks:
        if tok in clip_first and clip_first[tok] < d:
            if label not in warned:
                print(f'WARNING: repeat clip in {d} sheet: {label} (first seen {clip_first[tok]})', file=sys.stderr)
                warned.add(label)
                repeats.append({'name': label, 'first': clip_first[tok]})
        else:
            clip_first.setdefault(tok, d)
    clip_history[d] = {'repeats': repeats}
json.dump({'latest': latest, 'dates': index, 'clipFirst': clip_first, 'clipHistory': clip_history}, open(os.path.join(site, 'sheets.json'), 'w'), indent=1)
print(f"dates: {len(index)}  with audio: {len(audio_dates)}  latest: {latest}  clipFirst: {len(clip_first)}")
PY

SIZE_MB=$(du -sm --exclude=.git "$SITE" | cut -f1)
GIT_MB=$(du -sm "$SITE/.git" | cut -f1)
echo "site: ${SIZE_MB} MB  (git history: ${GIT_MB} MB)"
[ "$((SIZE_MB + GIT_MB))" -gt 500 ] && echo "WARNING: repo is over 500 MB. Lower AUDIO_DAYS or squash history." >&2

# --- Step 4: Commit normal commit and push to main (never force-push) ---
git add -A
if git diff --cached --quiet; then
  echo "no changes to commit"
else
  git commit -q -m "Hot Sheet update $(date '+%Y-%m-%d %H:%M %Z')"
  echo "committed: $(git log -1 --format=%h' '%s)"
fi

[ "$MODE" = "--push" ] || [ "$MODE" = "--setup" ] || { echo "local build only (use --push to publish)"; exit 0; }

PUSH_OK=0
for attempt in 1 2; do
  sync_with_remote || exit 1
  if git_auth push -q "$REMOTE_URL" main; then PUSH_OK=1; break; fi
  echo "WARN: push attempt $attempt failed; re-checking remote main" >&2
done
[ "$PUSH_OK" = 1 ] || { echo "ERROR: push failed. Nothing was force-pushed." >&2; exit 1; }
echo "pushed to $REPO main"

if [ "$MODE" = "--setup" ]; then
  gh api "repos/$REPO/pages" >/dev/null 2>&1 || gh api -X POST "repos/$REPO/pages" \
    -f 'source[branch]=main' -f 'source[path]=/' >/dev/null
  echo "Pages: https://trucetime-alt.github.io/z93-hot-sheet/"
fi
