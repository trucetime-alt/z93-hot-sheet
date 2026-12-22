# Hot Sheet backend (Cloudflare Worker)

A small backend the station owns, replacing two free outside services:

| Today | Problem | With this Worker |
|---|---|---|
| Device sync through extendsclass.com JSON bins | 100 KB cap, so old check-offs get trimmed; no uptime promise; outside party holds the data | `/bin` stored in Cloudflare KV under the station's account, 1 MB per bin |
| Countdown news through api.rss2json.com, then api.allorigins.win | Free relays that rate-limit and go down without notice | `/feed?url=` relays only the news sites on an allowlist, cached 5 minutes |

`/bin` speaks the same API as extendsclass, so the app only changes its base URL.
**Existing sync codes keep working.** The first time a device asks for a bin the Worker has never seen,
the Worker copies it from extendsclass using that device's own key, then serves it from KV.

## Cost

Cloudflare's free plan covers 100,000 Worker requests a day, and KV allows 1,000 writes a day.
Each sync that changes something is one write, so a few hosts on a busy morning should fit, but if
the "Sync down" warning starts showing late in the day, the $5/month Workers Paid plan lifts writes
to 1 million a month. Current numbers: https://developers.cloudflare.com/kv/platform/pricing/

## Deploy (needs a Cloudflare account the station controls)

```sh
cd worker
npx wrangler login
npx wrangler kv namespace create BINS        # paste the id into wrangler.toml
npx wrangler deploy                          # prints https://hot-sheet-api.<account>.workers.dev
curl https://hot-sheet-api.<account>.workers.dev/health
```

## Turn it on

1. **Try it on one device:** open the Hot Sheet, open the browser console, run
   `localStorage.setItem('hs:apiBase','https://hot-sheet-api.<account>.workers.dev')`, reload.
   Sync and countdown news now go through the Worker. Remove the key to go back.
2. **Everyone:** set the same URL as the default of `HS_API` in the app (search for `v59u-ownbackend`).
   After a week with no problems, the extendsclass and relay fallbacks can be deleted.

## What the app now shows when something fails

- Sync dot says **Sync down** (online, but the service did not answer) instead of always saying **Offline**,
  and the sync panel says when the last good sync was.
- If the shared copy was full and older check-offs were dropped, a toast says so and the sync panel keeps a note for a day.
- National headlines name the outlets that did not load; the News tab says when no source answered.
- Countdown news says it could not load instead of showing an empty list.
- When every news source fails, the app waits 2 minutes before trying again. Before, the News tab retried in a tight loop and sat on "Updating…".

## Off the Charts picks (v59y-otc)

`GET /otc` returns AJ's KEEP / REMIX / TRASH choices as JSON (`{picks:[{id,artist,title,choice,updatedAt}],counts}`, open read, song choices only).
`POST /otc/<pick-id>` (body `{choice,at,artist,title}`) only from the live app's origin. Stored in KV as `otc:<id>`; KV listing can lag up to about a minute.
The code that is actually deployed is `worker_live.js` (deploy with `deploy_live.sh`). `worker.js` still holds the not-yet-deployed promo inbox.
