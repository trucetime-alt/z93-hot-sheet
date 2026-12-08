# Splitting index.html (done Dec 7)

## What changed
| File | Size | What it holds |
|---|---|---|
| `index.html` | ~20 KB | markup only |
| `css/app.css` | 135 KB | the main `<style>` block, unchanged |
| `css/events.css`, `weekcal.css`, `phone.css`, `gvclock.css` | 1–4 KB | the four smaller `<style id=…>` blocks, same ids kept on the `<link>` tags, same order |
| `js/app.js` | 850 KB | the one `<script>`, unchanged, loaded from the same spot at the end of the page |
| `z93-hot-sheet.html` | 1 KB | forwards to `./`, keeping `?station=` and `#…`, so old links and bookmarks still work |
| `sw.js` | | caches the new files; CSS and JS are now network-first like HTML, so phones get updates; cache bumped to `v59u-split` |

Putting the pieces back inline gives the old `index.html` byte for byte. Headless Chromium, both
stations, desktop and phone width: no page errors, same text, and screenshots differ only in the
random snowfall. The installed app still opens offline, and the old address forwards with `?station=gv1075` kept.

## Why the JavaScript is still one file
The whole app is a single `(() => { 'use strict'; … })()`: about 9,000 lines whose functions all share
one private scope. Cutting it into several `<script>` files would mean taking that wrapper off and
making every name global, which can change behavior. The safe next step is to keep source pieces
(`js/src/01-stations.js`, `02-core.js`, …) and have `tools/publish_pages.sh` join them into
`js/app.js` before it publishes: same output, smaller files to edit.

## For the publisher
- Publish the `css/` and `js/` folders along with `index.html`.
- Stop writing the full app into `z93-hot-sheet.html`. If it still copies `index.html` there, nothing breaks
  (the copy loads the same css/js), but the 1 KB forwarding page is the intended version.
