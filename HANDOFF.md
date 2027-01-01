# Z93 Hot Sheet — Engineering & Operations Handoff

This repository (`trucetime-alt/z93-hot-sheet`) is the **single master** for the Z93 Morning Rush & Good Vibes 107.5 Hot Sheet web app, its daily publishing scripts, its Cloudflare Worker backend, and its Morning Rush prep templates.

- **Live Z93 app:** https://trucetime-alt.github.io/z93-hot-sheet/
- **Live Good Vibes 107.5 app:** https://trucetime-alt.github.io/z93-hot-sheet/?station=gv1075
- **Live Worker API:** https://hot-sheet-api.aaronjguertin.workers.dev

> **Who publishes (Dec 31, 2026):** The Grok bots were out from Dec 28, so Claude kept the site going: the data feeds from this repo's project, and the daily sheet and clips from AJ's other project. AJ is handing it back to Hot Sheet, the Grok bot. **Before her first publish, run `python3 tools/catch_up.py` from a fresh pull of `main`** (below), and only one publisher runs at a time.

---

## Repository Layout

| Path | Role | Master? |
|---|---|---|
| `index.html`, `css/`, `js/app.js`, `sw.js`, `manifest.webmanifest`, `icon.svg` | Split web app source | **GitHub `main`** |
| `z93-hot-sheet.html` | ~1 KB legacy redirect to `./` (keeps `?station=` and `#`). **Never edit directly.** | **GitHub `main`** |
| `tools/` | Publisher (`publish_pages.sh`), ticker routine (`hs-ticker-routine.sh`), and all data-builder Python/shell scripts | **GitHub `main`** |
| `worker/` | Cloudflare Worker backend (`worker_live.js` + `deploy_live.sh` are live; `worker.js` holds the undeployed promo inbox) | **GitHub `main`** |
| `prep/` | Morning Rush daily prep prompt, addenda, brief template, buzz rubric, radio-clean rules, source list, Off the Charts backlog | **GitHub `main`** |
| `.github/` | `Hot Sheet check` CI workflow (`check-site.yml` + `scripts/check-site.mjs`) | **GitHub `main`** |
| `docs/` | Architecture notes (`split-plan.md`) | **GitHub `main`** |
| `stations/` | Good Vibes 107.5 logo and icon assets | **GitHub `main`** |
| `*.json`, `clips/`, `fb/` | Generated daily sheets, ticker, feeds, audio clips, and FB graphics | Refreshed by publisher |

---

## 1. What Runs Each Day (All Times America/New_York / ET)

| Time (ET) | Days | Step | Runner / Service | What It Does |
|---|---|---|---|---|
| **Before ~4:45 AM** | Mon–Fri | Morning Rush daily prep | Prep host (`/workspace/morning-rush/` -> `/workspace/hot-sheet/`) | Builds `YYYY-MM-DD-hot-sheet.json`, `latest-hot-sheet.json`, `YYYY-MM-DD-hot-sheet-audio.json`, and radio-clean MP3s in `/workspace/morning-rush/clips/YYYY-MM-DD/` (`c00`–`c10`) following `prep/` rules & templates. |
| **4:40 AM** | Mon–Fri | Primary morning publish | Publisher box (`tools/publish_pages.sh --push`) | Pulls latest GitHub `main`, runs all data builders (fail-soft), copies daily JSONs + sanitized MP3s + FB graphics into `_site`, commits normally, pushes to `main`. |
| **5:00 AM** | Daily | Morning ticker refresh | Publisher box (`tools/hs-ticker-routine.sh`) | Runs `curate_ticker.py`, `z93_played.py`, calls `publish_pages.sh --push`, and polls live `ticker.json` until the new timestamp appears. |
| **6:40 AM** | Mon–Fri | Early-show refresh publish | Publisher box (`tools/publish_pages.sh --push`) | Picks up any early-show updates, late clips, or refreshed feeds. |
| **9:00 AM** | Daily | Mid-morning ticker refresh | Publisher box (`tools/hs-ticker-routine.sh`) | Same as 5:00 AM ticker routine. |
| **1:00 PM** | Daily | Afternoon ticker refresh | Publisher box (`tools/hs-ticker-routine.sh`) | Same as 5:00 AM ticker routine. |
| **On every push / PR** | Continuous | Site verification & deploy | GitHub Actions + GitHub Pages | GitHub Actions runs `.github/workflows/check-site.yml` (JSON parse, `sheets.json` check, JS syntax, `sw.js` precache check, headless Chromium load). GitHub Pages builds and deploys `main` (`/`) in ~3–10 minutes. |
| **Always on** | 24/7 | Live API backend | Cloudflare Worker (`hot-sheet-api`) | Serves `/bin` (device sync KV), `/feed` (RSS/news proxy), and `/otc` (Off the Charts KEEP/REMIX/TRASH votes). |

### Exact Order Inside `tools/publish_pages.sh`
Only one publish runs at a time. A second one waits up to 15 minutes for `/workspace/hs-tmp/publish.lock`, then exits with code 4.

1. **Pull first (when `--push` / `--setup`):** Fetches `origin/main` via a one-shot `GITHUB_TOKEN_HOTSHEET` credential helper and fast-forwards/merges cleanly. Aborts on conflict — never force-pushes or overwrites repo-owned app code.
2. **Verify split app:** Confirms `index.html`, `css/app.css`, and `js/app.js` exist in `_site` and mirrors them read-only to `/workspace/hot-sheet/`.
   - **Safety stop:** exits with code 3, changing nothing, if more than 10% (and more than 2) of the published sheets, clips or FB graphics are missing from the source folders. Set `ALLOW_SHRINK=1` only to shrink the site on purpose.
3. **Run data builders (all fail-soft):**
   1. `tools/national_days.py` -> `days.json`
   2. `tools/normalize_sheet.py` -> normalizes today's sheet & `latest-hot-sheet.json`. Its **repeat guard** cuts a story that is already in another section or already ran in the last 5 sheets with nothing new, and prints `POSSIBLE REPEAT, left in:` for look-alikes that need a person to decide. Events, clips, promo reads and saved bits are exempt. Checks: `python3 tools/test_repeats.py`.
   3. `tools/build_index.py` -> `archive-index.json`
   4. `tools/build_song_db.py` -> `song-db.json`
   5. `tools/build_preview.py` -> `tomorrow-preview.json`
   6. `tools/fetch_movies.py` -> `movies.json`
   7. `tools/prune_past.py` -> drops past dates from `events.json` and `guests.json`
   8. `tools/concert_watch.py` -> `concerts.json`
   9. `tools/tour_tracker.py` -> `tours.json`
   10. `tools/events_build.py` -> `events-feed.json`
4. **Refresh generated data only in `_site`** (`tools/sync_site.py`): Copies only the sheets, clips, FB graphics and data JSONs that changed, and removes the ones that no longer have a source. Preserves all repo-owned files (`index.html`, `css/`, `js/`, `sw.js`, `HANDOFF.md`, `.github/`, `worker/`, `docs/`, `tools/`, `prep/`, `stations/`, static icons/sounders).
   - `YYYY-MM-DD-hot-sheet-audio.json` is published only for a day with clips that have no MP3 in `clips/`. Prep still writes the file for every day.
5. **Sanitize clips & build `sheets.json`:** Resolves current + carryover MP3s (including held clips from `holds-YYYY-MM-DD.json`), cleans new or replaced clips via `tools/sanitize_clips.py` (what each clip was made from is remembered in `/workspace/hot-sheet/.publish-clips.json`; deleting it is safe and makes the next publish redo every clip), warns on repeat clips (ignoring `opener-supercut`), and writes `sheets.json`.
6. **Commit & push:** Exits with code 5, committing nothing, if a sheet or clip listed in `sheets.json` is missing from the commit. Normal `git commit` + `sync_with_remote` + `git push` to `main`. Never uses `--force` or `--force-with-lease`.

---

## 2. Content Sources

| Content | Output File(s) | Source / Generator |
|---|---|---|
| **Daily show stories & news** | `YYYY-MM-DD-hot-sheet.json`, `latest-hot-sheet.json` | Morning Rush prep (sources in `prep/source-list.md` & `prep/tc-city-pulse-pages.md`); live national/local RSS feeds also proxied at runtime via Worker `/feed`. |
| **Daily audio clips** | `clips/YYYY-MM-DD/*.mp3`, `YYYY-MM-DD-hot-sheet-audio.json` | Radio-clean MP3s cut during Morning Rush prep (rules in `prep/radio-clean-rules.md`), sanitized by `tools/sanitize_clips.py`. Daily opener is a multi-cut supercut with per-cut notes. Retention controlled by `AUDIO_DAYS` (default `30`). |
| **Facebook / post graphics** | `fb/YYYY-MM-DD/*.{png,jpg,webp}` | Copied from `/workspace/hot-sheet/fb/<date>/` and `/workspace/z93/fb/<date>/` (newer file wins). |
| **Headline ticker & recently played** | `ticker.json`, `played-summary.json` | `tools/curate_ticker.py` + `tools/z93_played.py` (run by `tools/hs-ticker-routine.sh`). |
| **Songs Z93 really played** | `songs.json`, `songs.csv` on the **`song-log` branch** (not `main`) | `tools/songlog.py`, run about every 25 minutes by `.github/workflows/song-log.yml`. Read it at https://raw.githubusercontent.com/trucetime-alt/z93-hot-sheet/song-log/songs.csv. A song here aired on Z93; that does not make other versions of it clean. |
| **Billboard charts** | `billboard.json` | Populated with verified **Hot 100** and **Pop Airplay** data (rank, movement, peak, weeks, source link, per-chart week date). |
| **Birthdays & national days** | `days.json`, `history-days-01.json`–`12.json` | `tools/national_days.py` (daily) and `tools/build_thisday.py` (monthly static history files). |
| **Weather & radar** | `latest-hot-sheet.json` (`weather`), `radar-base.svg`, `radar-overlay.svg` | `tools/add_weather.py`, `tools/make_radar_base.py`, plus live client-side weather fetches. |
| **Sports & local games** | `scores-context.json`, `local-games.json` | `tools/hs_bball_refresh.py` + `tools/hs_bball_overrides.json` + live client score feeds. |
| **Movies (box office)** | `movies.json` | `tools/fetch_movies.py` (The Numbers newest completed weekend chart; re-reads through Monday for actuals, then no-ops). |
| **Concerts & tours** | `concerts.json`, `tours.json` | `tools/concert_watch.py` (optional `TICKETMASTER_API_KEY`) and `tools/tour_tracker.py` (Ticketmaster artist pages, 20-hour cache). |
| **60-day Events timeline** | `events-feed.json` | `tools/events_build.py` (Northern Express calendar + RSS, `concerts.json`, Z93 giveaways/Secret Santa/guests). |
| **Off the Charts backlog** | `otc-backlog.json` + Worker `/otc` | `prep/off-the-charts-backlog.md` parsed by `tools/otc_backlog.py`; AJ's KEEP/REMIX/TRASH choices persist in Cloudflare KV via `GET/POST /otc`. |
| **Contests & sounders** | `giveaways.json`, `gavin-sounder.json`, `gavin-contest-sounder-v3.2.mp3`, `sugar-ray-contest-sounder.mp3` | Maintained in repo/data JSONs. Sugar Ray runs in the Gavin format; Jonas Brothers is archived; Gavin winners chip stays hidden with its data preserved. |
| **Archive, Song DB, Preview** | `archive-index.json`, `song-db.json`, `tomorrow-preview.json` | `tools/build_index.py`, `tools/build_song_db.py`, `tools/build_preview.py`. |

---

## 3. Manual Publish & Safe Rollback

### Taking Over After Someone Else Has Been Publishing
`publish_pages.sh` treats the working folders (`/workspace/hot-sheet`, `/workspace/morning-rush/clips`) as the source. If GitHub has newer sheets, clips or data than they do, a publish stops at the safety stop, or puts old files back. Pull `main` in `_site`, then:
```bash
cd /workspace/hot-sheet/_site
python3 tools/catch_up.py --dry-run     # lists what it would add and replace
python3 tools/catch_up.py               # adds what is missing, replaces only older files, keeps backups
```
Never get past the safety stop with `ALLOW_SHRINK=1` here: that deletes the sheets and clips made while you were away. It does not touch the live prep files in `/workspace/morning-rush/`; see "Maintainer Steps After a Merge" for those.

### Refresh the Billboard Chart
No publish step does this. After new charts come out on Tuesday, run `python3 tools/billboard.py /workspace/hot-sheet`, then publish. It keeps the old chart if a page can't be read.

### Run a Full Publish by Hand
1. **Check no publish is already running** (never double-publish):
   ```bash
   pgrep -af 'publish_pages.sh|git push' || echo "clear"
   ```
2. **Optional local dry-run** (rebuilds data and commits locally, no network push):
   ```bash
   TMPDIR=/workspace/hs-tmp bash /workspace/hot-sheet/tools/publish_pages.sh
   ```
3. **Full publish to GitHub `main`** (requires `GITHUB_TOKEN_HOTSHEET` in env):
   ```bash
   TMPDIR=/workspace/hs-tmp bash /workspace/hot-sheet/tools/publish_pages.sh --push
   ```
   *(Note: `TMPDIR` must be on `/workspace` — not `/tmp` — so `sanitize_clips.py` avoids cross-device link errors.)*
4. **Verify live after GitHub Pages finishes building (usually 3–10 min):**
   - Check `Hot Sheet check` status in GitHub Actions.
   - Smoke-test both stations with cache-busters:
     ```bash
     curl -sI "https://trucetime-alt.github.io/z93-hot-sheet/?x=$RANDOM" | head -n 5
     curl -sI "https://trucetime-alt.github.io/z93-hot-sheet/?station=gv1075&x=$RANDOM" | head -n 5
     ```
   - Or poll a specific JSON file until live MD5 matches local:
     ```bash
     /workspace/hot-sheet/tools/verify_live_data.sh ticker.json latest-hot-sheet.json
     ```

### Undo a Bad Publish (Safe Rollback)
Never use `git reset --hard` + `git push --force`. Always revert cleanly on `main`:
```bash
cd /workspace/hot-sheet/_site
git log -n 5 --oneline               # identify the bad commit SHA
git revert --no-edit <bad-sha>       # creates a clean inverse commit
git push origin main                 # wait 3-10 min for GitHub Pages to rebuild
```
For a bad app-code PR merged on GitHub, use GitHub's **Revert** button on the PR (or `git revert -m 1 <merge-sha>`).

### Deploy Cloudflare Worker Updates
Only deploy `worker/worker_live.js` via `worker/deploy_live.sh` (needs `CLOUDFLARE_API_TOKEN` in env). It preserves the existing `INBOX_ADMIN_KEY` secret via `keep_bindings`. **Never** deploy `worker/worker.js` (the held promo inbox) or run any legacy `deploy.sh`.

---

## 4. Accounts, Services & Keys Needed

> **No passwords, tokens, keys, or phone numbers belong in this repo or in `HANDOFF.md`.** All secrets are supplied via environment variables at runtime.

| Name | Type | What It's For | Owner |
|---|---|---|---|
| `trucetime-alt/z93-hot-sheet` | GitHub repo & Pages | Hosts app code, CI check, and live GitHub Pages site | Truce / AJ |
| `GITHUB_TOKEN_HOTSHEET` | Env secret (GitHub PAT) | Authenticates `publish_pages.sh --push` fetch/push to `main` | Truce / AJ |
| `hot-sheet-api.aaronjguertin.workers.dev` | Cloudflare Worker + KV (`BINS`) | Live backend for `/bin` sync, `/feed` RSS proxy, and `/otc` picks | Truce / AJ |
| `CLOUDFLARE_API_TOKEN` | Env secret (Cloudflare API) | Used by `worker/deploy_live.sh` to deploy `worker_live.js` | Truce / AJ |
| `HOTSHEET_STATION_PW` | Station password (env/host) | Unlocks station device pairing; encryption key is derived client-side (PBKDF2), nothing secret in repo | Truce / AJ |
| `HOTSHEET_SYNC_CODE` / `HOTSHEET_LIVE_SYNC_CODE` | Sync bin IDs (env/host) | Identifies the shared station sync bin | Truce / AJ |
| `INBOX_ADMIN_KEY` | Cloudflare Worker secret | Admin key for the held promo inbox (`tools/inbox.sh`); kept untouched by `deploy_live.sh` | Truce / AJ |
| `TICKETMASTER_API_KEY` | Env secret (optional) | Optional Ticketmaster Discovery API key read by `tools/concert_watch.py` | Truce / AJ |
| Google Drive (Morning Rush folder) | Cloud storage | Stable sheet file backup used by Morning Rush prep | Truce / AJ |

---

## 5. How Z93 and Good Vibes 107.5 Differ

Both stations run from the exact same `index.html` / `css/` / `js/app.js` bundle. Station selection is controlled by `HS_STATIONS` at the top of `js/app.js`:

- **Z93 (default):** `https://trucetime-alt.github.io/z93-hot-sheet/` (`?station=z93`)
- **Good Vibes 107.5:** `https://trucetime-alt.github.io/z93-hot-sheet/?station=gv1075` (aliases: `gv`, `goodvibes`, `good-vibes`, `gv107.5`). Persisted in `localStorage` under `hs:stationId` so home-screen icons remember the station.

| Dimension | Z93 (`z93`) | Good Vibes 107.5 (`gv1075`) |
|---|---|---|
| **Branding & Theme** | Z93 logo (`z93-logo.png`), default theme | Good Vibes logo (`stations/gv1075-logo.png`), `stations/gv1075-icon-*`, cyan/gold accents (`#22bfd0` / `#ffc233`), title `Good Vibes 107.5 Hot Sheet` |
| **Local Storage** | Root `localStorage` (`ns: false`) | Namespaced under `gv1075|` (`ns: true`) so check-offs, pins, and notes stay isolated from Z93 |
| **Hidden Sections** | None | `fb` (Z93 Facebook drafts), `mental` (Mental Health Minute), `mood` (Mood Boost), AJ's Own Bits; Verse Reverse hides on days it is empty (`hideEmpty`, both stations) |
| **Relabeled Sections** | Morning Rush hour-based labels | `buzz` -> `🔥 Local Buzz` ("Top local stories"), `vibe` -> `🧭 Show Opener` ("Show starters"); Z93 hour tags (`6 AM`, etc.) stripped |
| **Hidden Z93-Only Features** | All enabled | Hidden via `hide` flags + CSS: Off the Charts (`otc`), promos, station reads, sponsors, studio line, giveaways & contest sounders (Gavin/Sugar Ray), guests, week calendar, Z93 events, host switcher, show clock, countdowns, save-for-show, flags, Show Wrap, device role modal (`who`), device sync (`sync`), station editors |
| **Shared Across Both** | News/local buzz, audio clips, weather, movies, concerts/tours, events timeline, national days/birthdays, ticker | Same data; music news, artist watch, tours and concerts are filtered to Good Vibes' own artists (below) |
| **Billboard chart** | In the ☰ Sections menu | Hidden (`hide.billboard`) |

**Good Vibes artist watch:** at most two stories per lead artist (`storiesPerArtist` in `HS_STATIONS`, `js/app.js`). The app applies it when it reads `ticker.json`, so the file still holds every story.

**Good Vibes listeners:** ages 45 to 60, 40 to 65 at the edges, per the owner's page (midwesternbroadcasting.com/wccwfm). `stations/gv1075-audience.json` turns that into rules, in the format explained at the top of `tools/audience.py`.

- `tools/curate_ticker.py` ranks the stories it already fetched a second time for Good Vibes: `stations.gv1075.local`, `.national` and `.gossip` in `ticker.json`. Until a publish has built them, the app shows the shared lists.
- In the app the same rules (scope `sheet`) set the order of the show stories and clips on Good Vibes. Nothing is removed, and Z93's order never changes.
- The app compares its own copy of the matching rules with Python's through `tools/station_audience_cases.json`. Check an edit with `python3 tools/test_station_audience.py`.
- Good Vibes' own contests (Tune Master 7:40, Morning Trivia 8:30, Joke of the Week on Fridays) are in `GV_FEATURES` in `js/app.js`; compare them with wccw.fm/contests now and then.

**Good Vibes artist list:** `stations/gv1075-artists.json` holds the older artists the station plays, taken from its play log for Dec 16-22 2026 (onlineradiobox.com/us/wccwfm/playlist/). Edit that file by hand to add or drop an artist: `strict` is for names that are also ordinary words (1 needs a music word beside it, 2 needs a band-member word), and `tours: true` puts the artist on the tour-date lookup. `tools/station_artists.py` and `js/app.js` match headlines with the same rules; check both after a change with `python3 tools/test_station_artists.py`.

- `tools/concert_watch.py` tags matching shows, and `tools/tour_tracker.py` adds `stations.gv1075` to `tours.json`. It reads for at most 90 seconds a day, so the tour list fills in over several days.
- `tools/curate_ticker.py` adds `stations.gv1075.music` to `ticker.json`. If the ticker routine runs its own copy in `/workspace/hot-sheet/tools`, copy `curate_ticker.py` and `station_artists.py` there and `stations/gv1075-artists.json` to `/workspace/hot-sheet/stations/`. Until then the app picks matching stories out of the shared headlines itself.

### Which stories fit a station's listeners

`tools/audience.py` scores headlines with the rules in `stations/<id>-audience.json`, plus `stations/common-audience.json`, which every station shares. `tools/curate_ticker.py` uses Z93's file for the top-level `local`, `national`, `music` and "Get more" lists in `ticker.json`.

- **Edit the JSON to change what gets picked.** Each rule is one line: a pattern, points up or down, and an optional `drop` (`picks`: listed under More headlines, never a Show pick unless many outlets run it; `always`: never a Show pick; `all`: off the sheet). The fields are explained at the top of `tools/audience.py`. Then run `python3 tools/test_audience.py`.
- Detroit and Michigan scores skip the rules. A fresh local emergency still reaches the breaking banner even when its story is held out of the picks.
- Music ranks by how often Z93 played the artist in the last 60 days. `played.json` isn't in the repo, so without it the counts come from `played-summary.json`. Artists in a current ticket giveaway (`giveaways.json`) move up, and one artist gets at most 2 Show picks.
- `pack(clusters, scope, now, n, audience.load("<id>"))` picks from the same stories for another station without touching Z93's lists.
- With the rule files or `audience.py` missing, the lists come out unfiltered.

### Article Text (both stations)

`tools/article_text.py` runs last in `tools/curate_ticker.py`. For each headline in `ticker.json` it puts the article's own first paragraphs, word for word and up to about 85 words, in `desc`. Google News links can't be read by a script, so it looks those headlines up on Bing News and uses the outlet's own link instead. Stories it can't find keep an empty `desc`, go to the end of their list, and the app says only the headline came through. The machine that runs it must be able to open the news sites and `www.bing.com`; one that can't still works, with shorter text. The `story text:` line it prints lists the sites it couldn't open. Checks: `python3 tools/test_article_text.py`.

### Hot Topics (both stations)

When something is hot, the app adds a button for it at the top of the extras row and gathers every clip about it from the last 14 days. The button stays 2 more show days after the story cools. Recent interviews that aren't in a topic get their own **Interviews** button, grouped by person.

- **`js/hottopics.js`** decides what is hot, with no page code in it. A topic is hot when a recent clip has a hand-set `topic`, when enough outlets carry the story and we have audio on it, or when a name keeps turning up in our clips. The numbers are at the top of the file. At most 3 topics show.
- **Clip fields it reads** (all optional, in the sheet's `clips` array): `topic`, `people`, `speaker`, `kind: "interview"`, `recorded`.
- **`tools/hot_topics.mjs`** prints the same list for show prep, plus whose voice is missing. It needs `node`. `tools/test_hot_topics.mjs` checks the rules.
- Good Vibes leaves out music topics about artists it doesn't play.
- **How a clip finds its button:** by the full names in its title, `describer`, `leadIn`, `speaker` and `people`. Nothing has to say where it goes. A hand-set `topic` only names a button, and joins the automatic one about the same people.
- The app can only group audio that prep has cut; it can't fetch new audio itself. Prep's rules are the "HOT TOPICS AND INTERVIEW AUDIO" entry in `prep/routine-addenda.md`.

### Maintainer Steps After a Merge

The publisher pulls `main` itself, so the app and the builders it runs from `_site/tools` update on their own. The files the prep host and ticker routine read from other folders do not. PR 12's files are in place (its `stations` section showed up in `ticker.json` on Dec 23 2026). The other two are not confirmed yet.

| From | Copy to | Why |
|---|---|---|
| PR 6 and the faster publish | `tools/publish_pages.sh` -> `/workspace/hot-sheet/tools/` | The safety stop, the one-at-a-time lock and copying only what changed. An older copy is slow, can overlap another publish, and can delete published sheets and clips when a source folder is empty. |
| PR 12 | `tools/curate_ticker.py`, `tools/station_artists.py` -> `/workspace/hot-sheet/tools/`; `stations/gv1075-artists.json` -> `/workspace/hot-sheet/stations/` | Good Vibes' own music headlines. Done when `ticker.json` has a `stations` section. |
| Z93 audience filter | `tools/curate_ticker.py`, `tools/audience.py` -> `/workspace/hot-sheet/tools/`; `stations/z93-audience.json`, `stations/common-audience.json` -> `/workspace/hot-sheet/stations/` | Only if the ticker routine runs its own copy. Done when its log says `audience: 33 rules`. |
| Article text, Dec 30 2026 | `tools/curate_ticker.py`, `tools/article_text.py` -> `/workspace/hot-sheet/tools/` | The opening lines of each article. Copy both: the first one needs the second. |
| PR 13 | The "HOT TOPICS AND INTERVIEW AUDIO" entry -> the end of `/workspace/morning-rush/routine-addenda.md`; the two "HOT TOPICS" lines in `prep/routine-prompt.md` -> the live prep prompt | Interview audio and clip labels. Add these lines; don't overwrite the live files. |
| Station liner sheet, Dec 29 2026 | `station-reads.json` -> `/workspace/hot-sheet/` | The publisher copies its own `station-reads.json` over GitHub's, so an old copy there takes the New Year's Eve reads back off. |

---

## 6. Known Issues, Unfinished Work & Cloudflare Audio Status

1. **Cloudflare R2 Audio Migration — NOT STARTED (Audio Still on GitHub Pages):**
   - Right now, Cloudflare only runs the lightweight `hot-sheet-api` Worker (`/bin`, `/feed`, `/otc` in KV).
   - All daily audio (`clips/YYYY-MM-DD/*.mp3` ≈ 352 MB + `YYYY-MM-DD-hot-sheet-audio.json` base64 blobs ≈ 1.4 GB) is still committed directly into this GitHub repo.
   - Because of that, the working tree is **~1.78 GB** and `.git` history is **~2.75 GB** (~4.5 GB total on disk). Moving MP3/audio hosting to Cloudflare R2 (and stopping base64 audio commits to git) is the highest-impact future upgrade.
   - Do **not** shrink `AUDIO_DAYS` unilaterally unless deploys fail and AJ approves.
2. **GitHub Pages Build Lag (3–10 Minutes):**
   - Right after a push, GitHub Pages serves the previous build for several minutes. Automated checks that poll too early can report false "ticker failed" or clip 404 alerts that self-resolve once the build finishes.
3. **Mobile UI Overlap (Pending Fix):**
   - The "Last half hour: Show Wrap is up" banner currently overlaps the Billboard chart modal title on phones. Planned fix for the next UI update.
4. **Minor Benign Console 404s:**
   - Z93 occasionally logs a stray 404 for `.../z93-hot-sheet/x=<number>`.
   - Good Vibes may request an optional dated `YYYY-MM-DD-studioline.json` that does not exist (ignored by CI `OPTIONAL_404`).
5. **Held Builds — DO NOT SHIP:**
   - `v59s`, `hsbball`, `daysbirth`, `callie-bits`, `wxtemp`, `sectionjump`.
6. **Stale Remote Branches — DO NOT MERGE:**
   - Do not merge old `claude/project-thread-*` branches (including `claude/project-thread-6af6uo`).
7. **Promo Inbox (`worker/worker.js`) — HELD:**
   - Not deployed. Keep shipping `worker/worker_live.js` via `worker/deploy_live.sh`.

---

## 7. Host Rules & Preferences (Non-Negotiable)

- **Host Name:** The app always calls him **AJ** — never display "Truce" anywhere in the UI.
- **On-Air Hours:** Mon–Fri **6:00–10:00 AM ET**. Avoid risky code pushes mid-show unless AJ explicitly asks for an on-air fix.
- **Zero Listener PII & Zero Secrets:** Never commit listener phone numbers, emails, or names, and never commit tokens, passwords, or keys to the repo, screenshots, or logs.
- **Hidden IDs:** Do **not** rename the internal hidden IDs `callie` and `truce`.
- **AJ Update Popup:** Keep the exact wording: `"AJ's doing an update."` / `"Your shit's getting better."`
- **Audio Cards:** Every clip card must display a describer ("What it is") and a lead-in, every day.
- **Play Button Colors:** On audio cards and hot topic clips, **green** play = from today's sheet, **yellow** play = an older clip.
- **Audio Pad Colors:** Map clip kinds to known colors — opener/supercut = **yellow**, comedy = **pink**, news = **green**, trending = **cyan**, late-night = **purple**, guest/interview/station/sounder = **orange** ("GUEST"). Unknown kinds default to **cyan**, **never black**.
- **Daily Opener:** Multi-cut supercut with a note explaining each cut.
- **Off the Charts Placement:** Backlog lives in the **☰ Sections** menu — never as a separate top-bar button (AJ explicitly rejected a top-bar button).
- **Billboard Chart Placement:** Lives in the **☰ Sections** menu (no top-bar button), tabbed for **Hot 100** and **Pop Airplay**. Z93 only; Good Vibes doesn't use it.
- **AJ's Own Bits:** Only on AJ's own view. Never on Good Vibes or on another host's tabs.
- **Contests:**
  - Sugar Ray runs in the Gavin format (names, keyword qualifying, Monday draw).
  - Contest sounders live inside the contest panel and stay hidden on Good Vibes.
  - Gavin winners chip stays hidden with its underlying data preserved.
  - Jonas Brothers contest stays archived (less prominent).
  - Promo cards with station-read chips are skipped in the promo render.
- **Seasonal look:** `js/app.js` (+xmas) and `js/newyear.js`. Snow Dec 1–Jan 1, Christmas lights Dec 1–25, and Dec 26–Jan 1 a gold foil edge, a countdown to midnight and small fireworks behind the words. It changes by date on its own; the Snow & decorations switch turns all of it off for a device.
- **New Layout (default since Dec 28, 2026, both stations):** every device opens to it. `?layout=classic` picks the old one for that device and `?layout=new` goes back (also a row in Settings and tools). The choice is saved in `hs:layout2`; the older `hs:layout` is ignored. It lives in `js/newlayout.js` + `css/newlayout.css`, calls `js/app.js` for everything it reads or marks, and shares the same saved data. Keep the `window.__nl` hooks in `js/app.js`. Each section has its own color in the rundown (`data-c`, hues at the end of `css/newlayout.css`). Every message sent with an undo (`toast(text, undo, tag)`) also stays in the Undo bar above the rundown until the page reloads. The rundown starts with a Show opener row (same `opener` mark and draft as the classic opener card); sections with no clock slot and headlines have a Done button too (Dec 28).
- **Facebook drafts:** `fbDrafts` in `js/app.js` splits the `fb` section into one card per draft with Copy post and Copy first comment buttons. Keep a blank line between drafts, the label on the first line, and `FIRST COMMENT:`, `MEDIA:` and `HASHTAGS:` each at the start of its own line. Labels, art paths and `📝`/`🚫` notes are never copied.
- **Text on a heading's own line** ("DRIVE TEASE: Windy with snow") is part of the story. `parseBits` in `js/app.js` shows it, in both layouts, and gives each line of the sheet to one story only.
- **Teases (Up Next line):** put a `tease` on a section, or on any story in it (`items[]`, or `courtney.hollywood`, `songBattle` and `studioLine`). Up Next reads the section's own tease, else the first story that has one, else the section title and first line as before. Write one or two sentences AJ can read out loud: true, about the story that leads the segment, with the best part left out ("an historic snub for one of the greatest of all time", not "Belichick is not going to the Hall of Fame"). Good Vibes has no Up Next line, so it ignores them.
- **Legacy Redirect:** Never edit `z93-hot-sheet.html` directly; edit `index.html`, `css/`, and `js/app.js`.
- **Git Hygiene:** Always pull/rebase from `main` before pushing; never force-push `main`.

## Show clock and Carpool Showdown (Dec 30, 2026)

- **Off the clock:** Verse Reverse and Old vs New, at Truce's word. `CLOCK_OFF` in `js/app.js` and `tools/build_preview.py` hides them (and anything titled "(on hold)") whatever `station.json` says. To bring one back, take its name out of both. The daily sheet no longer needs a Verse Reverse section.
- **Carpool Showdown (7:00):** questions are in `stations/carpool.json`, one set per weekday from `start`. While `prize` is empty the bit shows nowhere. Put the prize in, in words that finish "Winner takes ...", and it goes on the clock.
- **Northern Michigan Lost and Found (Wednesday 8:30, from Jan 6, 2027):** listeners text in what they've seen for sale. 26 weekly asks in `stations/lostfound.json`; `"on": false` takes it off. Don't pull posts from Craigslist or Facebook, their terms ban it.
- **More Office and School bits (weekdays from Jan 4, 2027):** two office and two school bits a day, added under the sheet's own from `stations/officeschool.json`. Keep writing the sheet's Office & School as usual. If the sheet already has a story (same link, or a word in that bit's `skip` list), the extra one stays off that day. Each set runs once. Add new sets to the end of the list to keep going; `"on": false` takes them off.
- **Send a promo** is hidden (`#promoBtn` in `index.html`) because the live Worker has no `/inbox`. Show it again once that is deployed.
