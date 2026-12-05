# Plan: split index.html into smaller files

## Blocker found first: the publisher writes index.html

Every commit on `main` comes from "Z93 Hot Sheet publisher", and app changes (for example the
`v59t-gavin` build on Dec 4) arrive through it, written into **both** `index.html` and
`z93-hot-sheet.html`. So the real source of the app is wherever the publisher runs, not this repo.
If the split (or any app fix) lands only in git, the next publish overwrites it.

The split has to happen in the publisher's source, or the publisher has to start treating
this repo as the source. That decision needs whoever runs the publisher.

## Target layout (no behavior change)

```
index.html          ~25 KB   markup only, plus <link>/<script defer> tags
css/app.css         ~110 KB  everything in the one <style> block, unchanged order
js/stations.js               HS_STATIONS, HS_ST, hsHides, HS_API (must load first)
js/core.js                   LS wrappers, h(), $, toast, fetchJson, time helpers
js/weather.js                NWS / open-meteo / radar
js/news.js                   national headlines, gossip, ticker, countdown news
js/sync.js                   device sync
js/clips.js                  audio cards, StudioQ, soundbar
js/editors.js                sponsors, countdowns, station reads, giveaways, guests, week cal
js/app.js                    tabs, renderView, startup calls
```

The app is one 600 KB script whose functions call each other freely and share top-level
`let`/`const` variables. To keep behavior identical the pieces stay plain classic scripts (not
modules) loaded in the same order, so they still share one global scope. Pieces are cut at
the existing `/* ===== section ===== */` banners, never inside a function.

## Steps

1. Wait until the UI branch merges, so its edits are not fought over.
2. Cut with a script, not by hand, and check that concatenating the pieces gives back the
   original script byte for byte.
3. Add the new files to `sw.js` `SHELL` and bump `CACHE`, so installed phones get the new files and still work offline.
4. Load the page in a headless browser for both stations (`?station=z93`, `?station=gv1075`), compare screenshots
   and console errors against `main`.
5. Change the publisher to publish the folder, not one file.

## The duplicate z93-hot-sheet.html

Both files are identical, and share links copy whatever path the person opened (`location.pathname`),
so links with `z93-hot-sheet.html` may be circulating. GitHub Pages gives no visit stats to check.
The installed app opens `./` (manifest `start_url`), and saved settings live per site, not per file,
so nothing is lost by switching.

Plan: replace `z93-hot-sheet.html` with a 1 KB page that forwards to `./` keeping `?station=` and
`#…`, and stop the publisher writing the full copy. Old bookmarks and links keep working.
