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
mkdir -p /workspace/hs-tmp
case "${TMPDIR:-/tmp}" in /workspace/*) ;; *) export TMPDIR=/workspace/hs-tmp ;; esac
mkdir -p "$TMPDIR"

# One publish at a time. Two at once share _site, and one can commit while the other is halfway through its files.
# Released when this script exits, however it exits.
exec 8>/workspace/hs-tmp/publish.lock
if ! flock -n 8; then
  echo "another publish is running; waiting for it to finish"
  flock -w 900 8 || { echo "ERROR: another publish is still running after 15 minutes; nothing published." >&2; exit 4; }
fi

# git can leave a cleanup job running after it returns; don't let that job hold the publish lock.
git() { command git "$@" 8>&-; }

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
# Step 3 removes published sheets, clips and FB graphics that are no longer in $SRC, $CLIPS or /workspace/z93/fb.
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
clip_files = files(os.path.join(site, 'clips'))
kept = set(sorted({f.split(os.sep)[0] for f in clip_files}, reverse=True)[:keep])   # audio older than AUDIO_DAYS is meant to drop off
have_clips = {os.path.basename(f) for f in files(clips)}
have_fb = set(files(os.path.join(src, 'fb'))) | set(files(fb2))
groups = {
    'daily sheets': [(f, os.path.isfile(os.path.join(src, f))) for _d, k, f in pub if k != '-audio'],
    'audio sheets': [(f, os.path.isfile(os.path.join(src, f))) for d, k, f in pub if k == '-audio' and d in kept],
    'audio clips': [(f, os.path.basename(f) in have_clips) for f in clip_files if f.split(os.sep)[0] in kept],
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
[ -f "$TOOLS/sync_site.py" ] || { echo "ERROR: $TOOLS/sync_site.py is missing. Pull from GitHub main first; nothing published." >&2; exit 1; }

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

# Dated sheets, audio clips, Facebook graphics and sheets.json: only what changed is copied or re-encoded.
python3 "$TOOLS/sync_site.py" --src "$SRC" --site "$SITE" --clips "$CLIPS" --audio-days "$AUDIO_DAYS" \
  --fb "$SRC/fb" --fb /workspace/z93/fb

SIZE_MB=$(du -sm --exclude=.git "$SITE" | cut -f1)
GIT_MB=$(du -sm "$SITE/.git" | cut -f1)
echo "site: ${SIZE_MB} MB  (git history: ${GIT_MB} MB)"
[ "$((SIZE_MB + GIT_MB))" -gt 500 ] && echo "WARNING: repo is over 500 MB. Lower AUDIO_DAYS or squash history." >&2

# --- Step 4: Commit normal commit and push to main (never force-push) ---
git add -A
if ! python3 "$TOOLS/sync_site.py" --verify --site "$SITE"; then
  git reset -q
  echo "ERROR: this publish is incomplete; nothing committed, nothing published." >&2
  exit 5
fi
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
