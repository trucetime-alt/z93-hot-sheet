# !!! THU NOV 26 2026 (THANKSGIVING): NO SHOW. (Truce 2026-11-25 9:57 PM ET via Breaker.) If today is Thu Nov 26 2026, STOP NOW: no Hot Sheet, no audio cuts, no FB art, no Ticker ping, no Drive upload, no message to Truce. End silently.
# FRI NOV 27 2026: normal show prep resumes. Also resume the paused "Off the Charts Thursday pick" routine (id off-the-charts-thursday-pick), paused only for Thanksgiving.

# Morning Rush routine addenda
Read this FIRST every run. These lines OVERRIDE the counts and limits in the routine prompt. One-off asks carry a date; standing ones say STANDING. Mark a dated line [DONE YYYY-MM-DD] once it's on a sheet.

## STANDING: MORE ON TAP (Truce, Nov 17 7:59-8:01 PM: "more office and school bits tomorrow" / "need more stories on tap" / "widen the search.. need new gta news too right?" / "more fb post options as well.")
Starting Wed Nov 18, every weekday. Same quality bar as always: news peg required, no repeats from this week, radio-clean, article link + 3-5 sentence description + 2 jokes per item, never invent facts. Never pad with weak items; if a lane runs thin, say how many landed.
- DAILY BUZZ: 5 fresh LOCAL stories (was 3), still max one road/construction story. National stays 0-2.
- LOCAL BENCH: 4 backup local stories (was 2), ids YYYY-MM-DD-bench-01..04.
- WIDER LOCAL SEARCH: beyond 9&10, UpNorthLive/WPBN, Record-Eagle, MLive and Overheard (tip only), also check Interlochen Public Radio, the Traverse Ticker, Leelanau Enterprise, Glen Arbor Sun, Northern Express, Petoskey News-Review, Cadillac News, Manistee News Advocate, Benzie County Record Patriot, TC/Grand Traverse County and area school district announcements, Cherry Capital Airport, Traverse City Tourism events, and local business openings/closings news.
- OFFICE & SCHOOL BITS: 4 (2 office/workplace, 2 school life), one items entry each.
- GTA 6 WATCH: check at least 6 sources: Rockstar Newswire, Rockstar on X, Take-Two investor news, IGN, GameSpot, Kotaku, The Verge, Eurogamer, PC Gamer, Insider Gaming, Push Square, Dexerto, plus Google Trends/X trending for what players are buzzing about (tip only; label rumors). Give 2-5 bullets when there's news. Around launch (Wed Nov 18 night / Thu Nov 19), also cover the unlock time, preload/download size, price, midnight-launch events (especially any in Northern Michigan stores), early reviews or review embargo, and server/launch-day issues, all sourced.
- Z93 FACEBOOK DRAFTS: 6 drafts (was 3): two options for each slot (early show off a Buzz story, mid show local event/community, late show 90s-to-now nostalgia), labeled 1A/1B, 2A/2B, 3A/3B so AJ can pick. FB ART for all six (fb1a-, fb1b-, fb2a-, fb2b-, fb3a-, fb3b-<slug>.png), each draft with its MEDIA line. Send all six PNGs in delivery.

## Dated
- (folded into STANDING above) 2026-11-18: more office & school bits.

- LOCAL SPORTS (Truce 2026-11-19): Daily Buzz MUST include local high school sports news/scores (mostly HS athletics), with build-up the day before big games (e.g., Kingsley Stags state playoff run). Lead Buzz with it when there is a game this week.
- STAGS RUN (Truce via Ticker 2026-11-19): keep Kingsley in Buzz. Fri Nov 20: build-up for the D6 semifinal vs. Almont (Sat Nov 21, 1 PM, Clare). Mon Nov 23: the Saturday result. If they win, build-up for the Ford Field D6 final, Fri Nov 27, 4 PM. Also follow Gaylord St. Mary (8-player D2 final, Sat 2 PM, Superior Dome) and Roscommon volleyball (D3 semi, Fri noon, Kellogg Arena).
- CLIP CRAFT (Truce 2026-11-19 7:56 AM): MORE new cuts every day. Streamline (cut fluff/setup, start at the hook) but NEVER cut a bit off or clip a word: let the punchline land and hang for the applause/laugh, then fade. Verify ends by re-transcribing.
- TOP STORIES FORMAT (Truce 2026-11-19): every top story card = summary + the take (joke or angle) + THE CATCH/TWIST + key points (WHO / WHAT / WHERE / WHY). Choose the top ones and write them fully.

## LEAN PLAN (Truce approved Thu Nov 19 8:20 PM ET via Breaker) — overrides counts above from Fri Nov 20
- ONE 4 AM pass. No mid-show rebuilds or re-cuts.
- No separate Google Doc copy; the app sheet JSON is the deliverable.
- FB art: 3 images (1A, 2A, 3A). 1B/2B/3B stay text drafts unless Truce asks.
- Clips: KEEP ~10+ new clips a day (c00 opener + 9 or more) so Truce has choices (Truce 8:21 PM ET Nov 19 reversed the cut to 6). Savings come from batching via cut.py, not fewer clips. Craft rules unchanged (start at hook, hang for laugh, no clipped words). Log rough per-batch cost (agent steps/Shell calls, wall time) in /workspace/ops/status/hot-sheet.md.
- If /workspace/morning-rush/clips/cut.py is marked PROVEN in /workspace/morning-rush/clips/README.md, use it for batch cuts (one Shell call per batch). Otherwise cut the old way. Never risk the show.
- One publish ping to Ticker (priority). Everything after is non-priority FYI or the status file.
- News feed: TICKER OWNS IT (tools/curate_ticker.py, RSS, no AI steps). If /workspace/hot-sheet/feed/YYYY-MM-DD.json exists (~4:20 AM ET), read it for local/national news and spend search only on what RSS misses: sports scores, HS athletics, GTA. If it doesn't exist yet, do my own full scan as before.
- Use low effort wherever it's enough.
- cut.py is PROVEN (2-clip test, Nov 19 8:29 PM). Use it for Fri's batch, but spot-check the first full 10+ run; if it errors, fall back to the manual recipe immediately. cut.py does NOT judge radio-clean: vet each bit's transcript (use --peek) for swearing before listing it.

## COURTNEY SECTION (Truce 8:29 PM ET Nov 19 via Breaker) — starts Mon Nov 23, same 4 AM pass, no extra routine
Her clock: /workspace/hot-sheet/courtney/courtney-clock.md (Song Battle 10:08/11:20, winner noon; Keeping Up With Courtney Hollywood News 11:03; All Request Hour 11:30; Jimmy John's Lunchbox 12:30; studio-line question 1:30).
Add a top-level "courtney" key to the day's sheet JSON (Ticker wires her tab; never alter weather/clips keys):
- songBattle: 2 matchup options, each {a:{title,artist}, b:{title,artist}, angle} — CHR-friendly, current/recurrent vs. throwback or theme-of-day, radio-clean, no repeats from last 14 days (log in week-used.md).
- hollywood: 3-4 items, each {headline, summary (2-3 sentences), as_of (ET timestamp of the source), article_url, article_title, jokes[2]} — celeb/entertainment, radio-clean, no politics/heavy crime/sex. Reuse Ticker's feed file if present.
- studioLine: 2-3 fun 1:30 PM call-in questions, each {question, followup}.
- clips (optional): 1-2 Hollywood News clips via cut.py if cheap (same batch run), saved clips/YYYY-MM-DD/court-NN-*.mp3, listed under courtney.clips with file + title + duration.
Keep it lean: about 3-4 extra search calls total.
- Courtney (Ticker 8:49 PM Nov 19): as_of must be ISO with offset (e.g. 2026-11-23T04:10-05:00). Give every hollywood and studioLine item an id (court-hw-01, court-sl-01...).
- Song queue (coming in Ticker's round 1): if /workspace/hot-sheet/song-queue.json exists with songs, add a short background + chart peak for each (real sources only) per Ticker's format, then clear the queue.

## FRI NOV 20 ONLY — "STAG IT UP" (Truce 9:31 PM ET Nov 19, his own words: "it's a big day for the Kingsley Stags for our Friday show, so we need to stag it up on the hot sheet")
Game: Kingsley (12-0) vs. Almont (12-0), MHSAA D6 semifinal, Sat Nov 21, 1 PM, Brookwood Athletic Complex, Clare; tickets GoFan. Re-verify every fact (time, site, ticket price, records, stats, players, coach quotes) from fresh sources this morning (Record-Eagle, 9&10, UpNorthLive, MLive, MHSAA, Tri-City Times, school/booster pages). Invent nothing.
- OPENER SUPERCUT (c00): theme = Stags game-week hype. 20-45 s montage of classic football pump-up movie bites (e.g. Remember the Titans, Rudy, Friday Night Lights, Any Given Sunday "inches" — radio-clean bits only), ending to hand off into AJ's "Showtime."
- CLIPS: of the 10+, aim for 3-4 football/underdog/hype bites (movie speeches, legendary radio calls, late-night football bits) plus any real Stags local TV/press clip that exists (9&10, UpNorthLive, Record-Eagle video). Rest normal variety.
- BUZZ #1 (top story, full top-story format): the semifinal preview — the matchup, the 2023 final rematch angle (Kingsley beat Almont 38-24), road to Clare, key players, how to get there/tickets, how to watch/listen. Add a second Stags item if real news exists (send-off, pep rally, school spirit day, sign/caravan, community support, coach/player quotes).
- STAGS EXTRAS card: 5-8 rapid on-air talking points (stats, streaks, players to watch, fun facts), 3 radio-clean Stags jokes/one-liners, 2 caller prompts ("Call in with your Stags prediction / shout-out"), and a suggested score-prediction bit.
- OFFICE & SCHOOL: make at least one of the school bits Stags/game-week themed (spirit week, wear blue, etc.) if it's real.
- FB DRAFTS: 1A = Stags game-day hype graphic (real team photo/logo where available, full-frame, big headline, small official Z93 badge). Drafts only — nothing posted.
- Also keep the other local sports in Buzz/bench: Gaylord St. Mary 8-player D2 final (Sat 2 PM, Superior Dome), Roscommon volleyball D3 semi (Fri noon, Kellogg Arena).

## CURATION RULES (Truce on a call with Ticker, 9:36 PM ET Nov 19; relayed) — from Fri Nov 20
BOOST: GTA; schools; parenting; trends; movie news (esp. Friday releases — feed Courtney's Hollywood News too); entertainment gossip/rumors (for Cali's Tea Party); celebrity sightings; trending A-list celeb news (weight higher); hot takes of the day; funny roundups; family/mom-leaning stories; breaking news on artists in Z93 current rotation (put at TOP); '90s-to-now nostalgia.
AVOID: sex, politics, religion, war, international news. F1 only if the story is about how big F1 is getting.
Local news + local HS sports rules above still stand (Stags first on Fri Nov 20).

## SCORES RUNDOWN (Truce on a call with Ticker, 9:39 PM ET Nov 19; relayed) — from Fri Nov 20
- Under major game scores add a quick rundown: football = one line of context or key stats; baseball = one line unless it's the day's biggest story. Focus on Detroit teams (Lions, Pistons, Red Wings, Tigers; plus Michigan/MSU when big).
- Don't change the scoreboard look (Ticker's layout); add the rundown text per game (e.g. a "rundown" field on each score item, or a sports card if no score key exists — check the sheet JSON shape, never alter Ticker's weather/clips keys).
- Anything really hot or trending goes to the TOP automatically, even if it's just a score. Never miss a big one.
- FRI NOV 20 add-on (Truce on a call with Ticker, 9:40 PM ET): Stags = HUGE top story. Include the regional win recap (beat Sanford-Meridian 34-28 on Perry Smith's TD — re-verify opponent, score, key plays) leading into the semifinal build-up (verify date/time/site: Sat Nov 21, 1 PM, Brookwood Athletic Complex, Clare). Frankfort IRONMAN: do NOT rehash (already posted and doing well on its own) — leave it out, or a one-line passing mention at most. No Ironman FB draft.

## CARD DEPTH (Truce on a call with Ticker, 9:55 PM ET Nov 19; relayed) — from Fri Nov 20
- Every local, US/national and gossip story card: 3-5 sentence summary (~60-120 words) covering who, what, where, when, the key detail or quote, and why listeners care. No one-liners. (App's text cutoff is being removed.)
- Courtney Song Battle items: add optional battleTitle — a fresh, original 2-6 word title on how the two songs relate (same year, decade gap, same artist, mood, wordplay). Never reuse Truce's example phrases (e.g. "clash of the clowns") or earlier titles.

## OPENER SUPERCUT POLISH (Truce on a call with Ticker, 10:06 PM ET Nov 19; relayed) — from Fri Nov 20
- Loudness-normalize EACH bite (loudnorm I=-16) before joining; final pass loudnorm on the whole.
- Join with short crossfades (acrossfade d=0.03-0.08), never hard chops.
- Trim breaths/dead air inside and between bites (silenceremove or word-timestamp trims), but never clip a word at either end of a bite — verify by re-transcribing the joined file.
- Optional thin music bed or riser under it, ducked well below the voices (about -18 to -22 dB under), royalty-free only (YouTube Audio Library/staged tracks; log which).
- End on a clean hit/button so it lands right into AJ's "Showtime" intro (no trailing fade-to-nothing).
- If Truce sends example cuts he likes (via Ticker), match their pacing.

## JOKE FODDER (Truce on a call with Ticker, 10:07 PM ET Nov 19; relayed) — from Fri Nov 20
- PRIMARY: last night's late-night monologue opening jokes (Fallon, Kimmel, Colbert, Meyers, etc.) — pull from the top of the shows (official YouTube monologue uploads; --peek transcript to pick). Use them as clips via cut.py and as joke fodder on cards.
- SECONDARY: celebrity interview moments from those shows.
- Avoid list still applies (no politics, sex, religion, war, international) — this filters a lot of monologue material, so favor pop culture, celebrity, weather, holiday and everyday-life bits. If a monologue has nothing clean, say so; don't force it.
- When material is good, clip 2-3 different short monologue jokes per night (same or different hosts) as separate clips, not just one. Same clean rules.
- (Truce on a call with Ticker, 10:09 PM ET Nov 19; relayed) NO NEW LATE NIGHT (reruns, weekends, breaks — often the Fri and Mon sheets): use a funny PAST bit instead (e.g. a top Conan monologue clip), still never repeating anything in week-used/14-day history.
- TIE CLIPS TO THE DAY: search late-night/stand-up bits about the national day, holiday, weather or the news (e.g. National Hair Day → hair bits). It must make sense and be relatable.
- STAND-UP works — keep using it, but keep it MOVING: trim dead air, long pauses and long laugh tails inside the bit. Reconciled with "hang for the laugh": let each punchline land with a SHORT laugh (~0.5-1.0 s) before the next line or the fade; never clip a word. When cut.py can't trim pauses inside a bit, do a second ffmpeg pass (silenceremove on gaps > ~0.6 s, or splice on word timestamps with 30 ms crossfades) and re-verify.

## CALLIE (Truce on a call with Ticker, ~10:18 PM ET Nov 19; relayed) — lean prep this way now; exact field names coming from Ticker
Callie's segments: "Callie woke up with a song in her head" (1-2 song picks with a fun hook/why-now), Callie's Tea Party (celeb gossip — 3-4 radio-clean items, full card depth), trending audio, events, MORE Facebook drafts for her (drafts only, never posted; e.g. 2-3 extra, art per lean plan limits unless told), liners and lifestyle trends, trending local buzz, and office/school bits (keep these well stocked — more than before, e.g. 6 instead of 4).
LOCKED by Ticker 10:19 PM Nov 19 (live tonight) — top-level "callie" key exactly: {songInHead[], teaParty[], trendingAudio[], events[], fbDrafts[], liners[], lifestyle[], localBuzz[], officeSchool[]} with ids like callie-tp-01. Don't break existing keys.
- NO BIRTHDAY JOKES (Truce on a call with Ticker, ~10:19 PM ET Nov 19; relayed). Nowhere — cards, one-liners, clips, celeb items.
- Gossip/local/national cards: 60-120 words each, with joke angles.

## OPENER STYLE REFERENCE (Truce sent 2 pro-service openers, Fri Nov 20 5:35 AM ET)
Files: /workspace/morning-rush/opener-refs/ref1-shall-we-begin.mp3, ref2-whats-the-button.mp3. Match them:
- Length 20-24 s. 11-13 bites, each 0.5-4.5 s (most 1-2 s). Gaps 0.2-0.4 s max; no dead air anywhere except a tiny breath before the final hit.
- Arc: a cold-open line that sets the scene, a run of quick funny reactions, then a BUILD (repetition or a countdown, e.g. "What's the button?" x4, or "Ready? One, two, three") and a launch line ("It's time for the show!", "You're on the air live!", "Let's do it.") that hands straight to AJ's "Showtime."
- Theme the bites around the day's theme AND going live/starting up, so the last 3-4 bites are ignition/countdown/"let's go" lines.
- Continuous music/sweeper bed under the whole thing (refs have real low end, no silences). Use a royalty-free driving bed around -16 to -18 dB under voices, plus a riser into the final hit.
- Loudness: master to about -14 LUFS integrated, LRA about 3-4 LU (punchy, compressed). Fri Nov 20 c00 was quieter and had no bed: fix that.

## FB HASHTAGS (Truce, Fri Nov 20 6:02 AM ET: "I think those really help")
Every Z93 FB draft (A and B, sheet md and JSON) ends with a hashtag line: 3-5 relevant, searchable tags (team/event/artist name, town e.g. #TraverseCity, topic tag), always ending #Z93. No tag-stuffing. GTA tags are GTA 6 only (#GTA6 #GTAVI), never GTA 5. Missing hashtags = draft not done.

## CARD BODY CHECK (Fri Nov 20: Buzz showed cut off in the app)
Before handoff, every card in every section of the sheet JSON (buzz items, vibe, mood, lifestyle, officeschool, gta6, bit-*, mental, flash, cross, offcharts, events) MUST have a full `body` (title<br>• bullet<br>➜ TAKE<br>➜ BAIT<br>😂 JOKES, same as localBench) plus `description` and `summary`. Run a check script; 0 cards missing body or the sheet isn't done. Nov 20 shipped with recap only, so the app truncated stories.

## JOKES + ON-AIR BUZZ (Truce via Ticker, Fri Nov 20 7:01 AM ET)
- JOKES: every story item gets its OWN `jokes` array of 2-3 unique jokes; no joke reused on any other card or section. Sports scores, quick hits, events, weather, national-days and Mental Health items get `jokes: []` (explicit), never borrowed jokes. Do not rely on section-level `jokes` as a fallback (the app used to fall back to buzz.jokes and repeat the Stags jokes). Run a dupe check before handoff: 0 repeats.
- BUZZ COPY = WRITTEN FOR AIR: short conversational read AJ can say out loud (not pasted article text), plus who/what/when/where/why and the source listed.
- /workspace/hot-sheet/onair.json: fill it every morning for the top ~10 local ticker stories in Ticker's feed (/workspace/hot-sheet/feed/YYYY-MM-DD.json). Shape: {"date":"YYYY-MM-DD","note":"...","items":{"<ticker id e.g. loc-53c0b4f63a>":{"read","who","what","when","where","why","src"}}}. Keys MUST be the feed's own ticker ids. Overwrite the whole file with today's date (no stale items). Key source (Ticker 2026-11-21): use the ids in /workspace/hot-sheet/ticker.json (local.picks and local.more, field id like loc-53c0b4f63a); they are sha1 of the normalized title (curate_ticker.py sid()) and stay stable across curator runs, so don't wait on feed/YYYY-MM-DD.json. Only if ticker.json is also missing, note it in the status line and skip onair.json rather than inventing ids.

STANDING (Truce 2026-11-21 6:28 PM ET): AUDIO CLIPPING PLAYBOOK. Every cut, including the supercut opener, follows /workspace/ops/learned/audio-clipping-playbook.md, and it overrides the routine's old "30 ms fades, -1 dBTP" line. Use 80/120 ms fades and 50-100 ms padding, never chop a word, hold the laugh or applause tail, highpass 90, light afftdn only if needed, and acrossfade joins. Radio clips are -16 LUFS with TP -1.5; reels and the opener are -14 (pending Truce's confirmation). Run cut.py with the persistent venv: /workspace/tools/clips-venv/bin/python /workspace/morning-rush/clips/cut.py LIST.txt --date YYYY-MM-DD (never /tmp/clips-venv). For one-offs use /workspace/tools/clip.py cut|concat. Log refinements in the playbook's Refinements log.

STANDING (Truce 2026-11-21 8:40 PM): PERSONAL BITS. Read /workspace/morning-rush/personal-bits/queue.md every pass. Put each UNUSED bit at the top of the sheet as a short "AJ's personal bit" reminder card (his story, the take, a phone-topic hook), then mark it USED with the date. Truce adds these from his talk-to-text journal; read them phonetically.

STANDING (Truce 2026-11-23 5:14 AM, voice): CLIP MIX. [SUPERSEDED 2026-11-25 10:47 AM: no animal slot; animal clips only if truly breaking/viral.] Max ONE Dodo/pets/animal clip a day. Most clips must tie to the day's news stories. If a story has no audio of its own, PIGGYBACK: find a recognizable sound that evokes it (a movie line, TV moment, famous bit, song hook) so AJ can play it off the story. Label these "PIGGYBACK for <story>" on the card.


STANDING (Truce 2026-11-23 5:31 AM): OPENER LENGTH IS LOOSE. The show-opener supercut can run up to about 30 s (20-24 s is not a hard target) as long as it's smooth and clean. Clean joins beat a short runtime.

STANDING (Truce 2026-11-23 5:39 AM): PROMO READS. Each pass, read /workspace/morning-rush/promos/*.md and put each active promo read as a "PROMO READ" card near the top of the sheet (after AJ's personal bit) until its run date passes. Current: Sat Nov 28 downtown double dance party (North Bar + The Pub). Never invent price/time.

STANDING (Truce 2026-11-23 5:48 AM): COMEDY CLIP LENGTH. SNL Weekend Update, late-night monologue and stand-up clips can run up to ~60 s as complete bits; don't trim them to 20 s. Put same-source desk jokes (e.g., several Weekend Update jokes) together in ONE combined clip so AJ plays a single file.

STANDING (Truce 2026-11-23 5:51 AM via Ticker): MONDAY BOX OFFICE. Every Monday, the MAIN sheet (whole show, top-level section after National Buzz; also echoed in Courtney's section) gets a "WEEKEND BOX OFFICE" block: top 5 with weekend grosses, the #1 opener, and any records or notable flops, from a verified source (Box Office Mojo, The Numbers, Deadline, Boxoffice Pro) with as_of stamp and link, plus 2 jokes. Box office is big for Courtney on Mondays. CLARIFIED 5:52 AM: do BOTH every Monday: the main-sheet block for the whole show, plus a deeper dedicated Courtney movies/box office block (openers, records, reviews, what's opening Friday).

STANDING (Truce 2026-11-23 6:25 AM via Ticker): CLIP META. Every item in clips.clips[], newsclips.clips[] and courtney.clips[] carries secs (integer seconds, from ffprobe), duration ("m:ss") and duration_sec (float). Every kind "comedy" clip also carries performer = the comedian's actual name (not Dry Bar/SNL/Weekend Update/show names; for Weekend Update use the anchor(s), e.g. "Colin Jost, Michael Che"). If you can't verify the name, leave performer "" (app flags "Comedian: ?"); never guess. Spec: /workspace/hot-sheet/staging-clipmeta/CLIP-META-SPEC.md.

## CARD OWNER TAGS (Truce 2026-11-23 8:30 AM ET via Ticker) — from Tue Nov 24 sheet on
Bits stay on their own host's show. Any sheet card that belongs to ONE host gets "owner": "truce" | "courtney" | "callie".
- truce: AJ's Personal Bit (bit-roof), AJ-only BIT cards (This Day, Stags Extras, etc. when they're his), the show opener.
- courtney: everything in the courtney block that's hers (Song Battle, Hollywood News, studio-line questions, courtney.box_office, courtney.clips).
- callie: Cali's Tea Party items when built as her own cards.
- Shared cards (Buzz, scoreboard, main box_office, shared clips) get NO owner, so they show for everyone. When unsure, leave owner off.

## DANCE PARTY PROMO (Truce 2026-11-23 10:54 PM ET) — on the sheet from Tue Nov 24
Add a PROMO READ card, owner "truce", from /workspace/morning-rush/promos/dance-party.md: 2-3 rotating official liners plus the weekly promo hook, and on Fri/Sat a "this Saturday" push. Use only the deck's official copy, with no invented times, prices or prizes.

## SUPERCUT IS DRY (Truce 2026-11-24 5:20 AM ET) — from Wed Nov 25 on
NO music bed under the show opener supercut, ever. Truce plays his own bed under it (The xx "Intro" most days, "Sail" on Mondays, "Peace" on Fridays). Bites only, joined with short crossfades, still mastered about -14 LUFS. If a bite has unavoidable music in its source, keep it short and flag it.
Also standing: Truce's notes apply going forward only; don't redo today's work unless he says "redo."

## COMEDY CLIPS RUN ABOUT A MINUTE (Truce 2026-11-24 5:23 AM ET) — LOCKED, from Wed Nov 25 on
Every comedy clip (late-night, stand-up, comedy songs) aims for about a minute, but it's FLEXIBLE (Truce 5:24 AM: "don't robot me on this"). 45 s is fine, and whatever flows natural wins. Just don't settle for ~20 s clips. Don't stop at the first punchline when the bit keeps going. Example: the Nov 24 Pat Godwin travel song was cut at 21 s and should have run longer, while the Fallon gravy-boat cut at 59 s was "perfect." Still end on a finished punchline with the laugh tail. Go shorter only if the bit truly ends early or gets unclean, and flag why.

## DANCE PARTY READ = ONCE-PER-SHIFT SLOT (Truce 2026-11-24 5:31 AM ET via Ticker) — every weekday sheet
The Dance Party promo is a once-per-shift read beside Teacher of the Month, so the PROMO READ card (owner "truce") goes on every sheet. Build the read ONLY from the deck's official liners and promo ads (/workspace/morning-rush/promos/dance-party.md); rotate liners day to day. Don't add cover price, one-cover-for-both, DJ names or set themes unless Truce confirms them (the Nov 24 read added these unverified).

## OFFICIAL STATION HOT SHEET (Truce shared 2026-11-24 5:42 AM ET) — governs PROMO READ cards
Source: /workspace/morning-rush/promos/station-hot-sheet-2026-11-23.txt (Z93's own liner sheet dated 11/23/26; paraphrasing/customizing OK unless noted). When Truce sends a newer one, it replaces this.
Every weekday sheet carries the MINIMUM ONCE PER SHIFT reads as PROMO READ cards (owner "truce"), each with its kill date, and drops any read past its kill date:
- 90s, 2K & Today Dance Party (kill 12/31). Use the station read: "Join AJ for the 90s, 2K and Today Dance Party at The Pub and North Bar every Saturday night..." Deck liners are optional extras.
- Secret Santa nominations at z93hits.com, $1,000+ in merchant-partner prizes (kill 12/10).
- Z93 Teacher of the Month nominations at z93hits.com; winner on the 3rd Thursday (kill TBD).
- Kurtz Car Stereo 93-minute commercial-free playlist at 10:20, 2:20 and 6:20 weekdays (kill 12/31).
Website, social and Morning Rush liners are "when time permits" and optional. Courtney's and Cali's liners are theirs, so don't put them on AJ's sheet. Never invent details beyond this copy.

## STABLE DRIVE FILE MUST UPDATE (STANDING, Ticker 2026-11-24 11:06 PM)
latest-hot-sheet.json on Drive (1hxWB39JefMWJwUCkKqROI8Krbe_-7DGN) went stale after Nov 18 4:09 AM ET while the dated uploads kept working. DRIVE COPY step (1) is REQUIRED every run: call user-Google-drive update_file_content with fileId 1hxWB39JefMWJwUCkKqROI8Krbe_-7DGN and content "$file:/workspace/hot-sheet/latest-hot-sheet.json" (1) right after the weather/wind/hourly object is final and (2) again after any late clip cuts land. Do not skip it, and do not swap it for a new upload. After each call, confirm the file's modifiedTime is from today (get its metadata). If the call is blocked or fails, retry once. If it still fails, put "STABLE DRIVE FILE NOT UPDATED: <error>" at the top of the handoff and in the status line in /workspace/ops/status/hot-sheet.md, so the parent tells Truce and Ticker.

## WED 2026-11-25 ONLY: PLENTY OF AUDIO (Truce 11/24 11:16 PM via Breaker: "I want plenty of audios")
There's no show Thursday, so lean generous. Hit the full ten-clip target if clean picks exist. Separate Thanksgiving extras (ids tg00-tgNN) are being cut to /workspace/morning-rush/clips/2026-11-25/ with /workspace/hot-sheet/2026-11-25-thanksgiving-extras-audio.json. Don't duplicate those sources, and leave their files alone. List them in the handoff as extras.

## LATE-NIGHT SLOT = OPENING MONOLOGUE JOKES (STANDING, Truce 2026-11-25 5:31 AM ET)
The "Look at Late Night" / FIRST HALF HOUR: LATE-NIGHT slot is the best jokes cut from different late-night hosts' recent opening monologues (Fallon, Kimmel, Colbert, Meyers, etc., official YouTube), a few jokes stitched into a ~1 min clip (a couple can run ~1 min each). Radio-clean, no politics. Interview bits (e.g. guest stories) stay on the sheet as extras; they don't replace the monologue cut.

## 2026-11-25 — Power of Now (freshness first) — Truce via Breaker
Full rule: /workspace/ops/learned/2026-11-25-power-of-now.md
- Format: real, breaking and viral news first, TikTok/trending, plenty of audio. NO animal slot (corrected 10:47 AM: no everyday Dodo-type animal stories; animal only if truly breaking/viral).
- Timestamp every item (published/updated ET + checked time); recheck close to air; drop stale.
- Keep plenty of extra audio cuts. Keep the avoid list.

## 2026-11-26 National days (Truce 10:07 AM via Breaker) — standing from Fri Nov 27
Every sheet: ALL verified national days/observances for the date + short look-ahead (next few days), each paired with bit material (commercials, TV/movie moments, classic lines, audio cuts). Verify each on National Day Calendar or Days of the Year; skip unverified. Avoid list applies. Full rule: /workspace/ops/learned/2026-11-26-national-days.md

- 2026-11-30 12:40 PM ET: Put the DASHBOARD "Rest of the Story" bit from /workspace/morning-rush/bits/dashboard-rest-of-story.md on the next sheet (Tue 12/1) verbatim as a Truce-performed segment, then log it in week-used.md. [DONE 2026-12-01]

- 2026-11-30 5:25 PM ET: Tue 12/1 sheet also gets the "Dashing through the snow" tag from the same file, placed right after the dashboard bit. [DONE 2026-12-01]

- 2026-11-30 5:16 PM ET: List Truce's own "soap and slay" riff (bottom of dashboard-rest-of-story.md) right after the Jingle Bells tag on Tue 12/1, verbatim as his line, no rewrite. [DONE 2026-12-01]

STANDING (Ticker 2026-12-01 6:15 AM): The daily *-hot-sheet-audio.json must stay under ~90 MB (GitHub rejects files over 100 MB). For extra or late clips, don't embed the audio in the JSON. Reference the MP3 in clips/<date>/ by clip id instead, or ask Ticker first. Give clip titles as "Source: People + topic" (e.g. "BBC: Rihanna tells the story of the shooting at her home") and stamp explicit clip ids (YYYY-MM-DD-cNN) on the matching story cards.

STANDING (Ticker 2026-12-01 7:14 AM): The Daily Buzz card renders from buzz.content, a <br><br>-separated text block, not buzz.items. When you add or replace a Buzz story, update BOTH buzz.content (body in rank order) and buzz.items, or it won't show in the app.

STANDING (Truce 2026-12-03 8:11-9:16 PM ET): SUPERCUT OPENER RULES. These override the routine's SUPERCUT OPENER section. Before cutting c00, read /workspace/ops/craft/MORNING-RUSH-OPENER-STANDARD.md and /workspace/ops/learned/2026-12-03-opener-piggyback.md and follow both.
- One theme, PIGGYBACKED: each bite adds a NEW descriptive phrase on the same idea (for cookies: "warm and soft", "so chewy", smells so good, mom's or grandma's, chocolate chips, secret recipe), building to one craving and ending on the strongest button.
- Variety: every bite comes from a DIFFERENT source, max one bite per show or film, mixing movies, TV and commercials.
- Nostalgic (80s/90s/2000s) and CLEAR: a stranger hearing it once in the car can name the topic.
- Dry clean dialogue only: no score fighting the voice, no TTS, no bed.
- Transcribe-QA it before it ships.
- Misses to avoid: 12/3 "Warm Hugs" (six unrelated bites, unclear topic) and 12/4 Cookie v1 (four of five bites from Friends and Seinfeld).

STANDING (Truce 2026-12-03): SAVED BITS. Also read /workspace/morning-rush/saved-bits/queue.md every pass. Every OPEN bit goes in AJ's Bits at the top of the sheet until AJ confirms he used it.

- [DONE 2026-12-04] 2026-12-04 ONLY (approved by AJ 12/3 11:16 PM ET): c00 opener is LOCKED. Use the existing /workspace/morning-rush/clips/2026-12-04/c00-opener-supercut.mp3 (from opener-2026-12-04-v3.wav, Cookie Day piggyback, 8 bites). Do NOT cut a new opener or overwrite it.

STANDING (AJ 2026-12-03 11:16 PM ET): SOUND EXPLAINERS. Every sound/clip on the sheet (c00 opener, cuts, sounders, drops) gets at least a one-line plain explainer: what it is, where it is from, and why it fits today (e.g. "Pillsbury Doughboy TV ad, 90s: cookies line for National Cookie Day"). No bare file names.

STANDING (AJ 2026-12-04 5:14 AM ET): MORE AUDIO. Aim for the full 10 clips plus extras (news and fun) every day. Only show the FINAL opener on the sheet/app, never older versions.

STANDING (AJ 2026-12-04): GAVIN DEGRAW CONTEST READS. On the Tue 12/8 through Fri 12/11 sheets, print that day's three on-air reads (8 AM, 11 AM, 4 PM) near the top, with the other promo reads. On the Mon 12/14 sheet, print the winners read (five name slots). [DONE 2026-12-14] Full text, keyword grid, and notes: /workspace/morning-rush/contests/gavin-degraw-2026-12.md. Dates are assumed pending the studio press release; do not invent eligibility or rules. Drafts only; nothing posts.

- STANDING (AJ, 2026-12-07 5:29-5:31 AM): at least 2 REAL stand-up comedy clips every day (SNL monologues and sketches do NOT count as stand-up; if stand-up is thin, dig wider, but never substitute SNL). One bit or segment = ONE merged clip (e.g. an SNL Weekend Update guest bit, a monologue): never split it into several cards. No duplicates: before writing the audio JSON, check every pack already on the app for the day (virals, SNL, etc.) and never list the same bite twice.

STANDING (AJ 2026-12-14, REVISED AJ 2026-12-15 5:28 AM ET): SUGAR RAY KEYWORD READS, GAVIN-STYLE. Two winners, a pair of reserved tickets each, drawn Mon 12/21. The old pair 1 / pair 2 setup is RETIRED; never print 'pair 1', 'pair 2', 'a pair of reserved tickets' (singular prize) or 'the winner'. On the Wed 12/16, Thu 12/17 and Fri 12/18 sheets, print that day's three reads (8 AM, 11 AM, 4 PM) at the top of PROMO READS, copied word for word from /workspace/morning-rush/standing/2026-12-sugar-ray-pair2.md (the ONLY source; ignore promos/sugar-ray-pair2.md). Fri also gets the 9 AM on-sale BOARD line. On the Mon 12/21 sheet, print the two-name winners read with blank name slots. JSON card key 'promo-sugarray', same schema as promo-gavin, and the sheet md must match the JSON. Do not invent eligibility or rules. Drafts only. [DONE 2026-12-21; do not carry the promo-sugarray card past Mon 12/21]

STANDING (AJ 2026-12-14 5:51 AM ET, effective Tue 12/15): MULTI-CUT OPENER ONLY. The c00 show opener must always be a MULTI-CUT build: several bites mashed together on one nostalgic idea, per /workspace/ops/craft/MORNING-RUSH-OPENER-STANDARD.md. Never ship a single cut as c00. On the sheet, give EACH cut in the opener its own short note: what it is, where it is from, and why it is in there. (The Monday 12/14 show used a single Six Million Dollar Man cut with no explanation, and that missed this.)

- STANDING (AJ 2026-12-14 7:19 AM ET): every audio clip on the Morning Rush sheet/app (trending audio and news audio, opener included) gets BOTH a DESCRIBER (1-2 plain sentences: what the clip is, who is talking, source and date, why it is in the news) and a LEAD-IN (one or two conversational lines AJ reads right before play, short sentences, one fact per sentence, no spoiling the punchline, ending on a handoff like "Listen to this."). Put them in the clip record fields the app renders: setup = "DESCRIBER: ... LEAD-IN: ..." (the card shows the setup line), plus leadIn and describer for a future native lead-in field. Also add a DESCRIBER line and a LEAD-IN line under each clip on the sheet md and the Doc.

STANDING (2026-12-14): Before shipping, and again around 5:15 AM ET, check for new station/contest emails (Gmail, /workspace/morning-rush/station-emails/, and contest or promo notes relayed by Breaker or Ticker). Any new promo or contest goes on the sheet before AJ opens it. Respect embargo times. AJ: "DONT LET THESE THINGS FALL THROUGH THE CRACKS."

TUE 12/15 — Breaker's TC city pulse is at /workspace/morning-rush/tc-city-pulse-2026-12-15.md. Put it on the sheet: NWS Gaylord says snow showers are possible after 7 AM (50%, 1–2 inches), with a high near 35, so give a slick-roads heads-up in the later hours. As of 3:44 AM there are no school closings; recheck once the snow starts. Road work: GT Road Commission has intermittent lane closures at Keystone & Birmley and at Hammond & Three Mile. The TC crisis help center is optional and must be confirmed before air. The lost gray-and-white kitty in Slabtown is an optional feel-good. DON'T AIR yesterday's South Airport crash, leaf pickup (it ended 12/14) or last night's City Commission session (no outcome posted). [DONE 2026-12-15]
STANDING — if a /workspace/morning-rush/tc-city-pulse-YYYY-MM-DD.md file exists for today, read it and use its local items and its do-not-air list.

STANDING (AJ 2026-12-15 7:57 AM ET): MENTAL HEALTH MINUTE must feel fresh and poignant, not another breathing/stretch/laugh tip. Rotate real themes (grief at the holidays, loneliness, reaching out, gratitude to someone specific, saying no, comparison on social media, etc.) with a concrete move and a plain-English why. Bar: "THE EMPTY CHAIR" (12/15, approved "yeah its good"). Keep the Name/Normalize/Move/Why/Soft close shape, 45-70 s.

STANDING (AJ 2026-12-18 5:30 AM ET): CLIP LENGTH & COMPLETE PHRASES — Comedy clips and most Morning Rush audio clips MUST sit around 1 minute (~50-65 seconds, NOT ~30 seconds). Never cut a comedian or clip off mid-setup or before the joke/punchline/phrase finishes. Every clip must let the full setup, punchline, and laugh/beat land completely before fading out; verify the opening and closing lines with Whisper re-transcription before shipping.

STANDING (AJ 2026-12-21): ONE STORY, ONE PLACE. Before writing the JSON, check every story against the rest of today's sheet and the last 5 sheets. A story goes in one section only; if two sections want it, keep it in Daily Buzz and find another story for the other one. A returning story must lead with what is new. After normalize_sheet.py runs, read its log: "repeat cut" means it removed a story, so check the count is still met; "POSSIBLE REPEAT, left in" means you must replace it, rewrite it around what is new, or keep it on purpose. Scheduled reads, sponsor reads, saved bits, event listings and a clip that goes with a story may still repeat.

STANDING (AJ 2026-12-21): WINNER READS ARE JUST THE NAMES. On a contest's winner day, do not add a promo card, a pick-and-announce reminder or a separate events.json entry. The app shows one winners item with the names picked in the contest panel.


STANDING (AJ 2026-12-22): HOT TOPICS AND INTERVIEW AUDIO. When a story is hot, AJ wants every sound file about it on one button for a couple of days, and he wants the real interview audio, not just the write-up. The app builds the button by itself (js/hottopics.js). Prep's job is to cut the audio and label it.
1. BEFORE picking clips, run `node /workspace/hot-sheet/_site/tools/hot_topics.mjs /workspace/hot-sheet/_site`. It lists what is hot, the clips we already have, and "NEEDS AUDIO" for anyone in the story we have no sound from. Look for that audio first. It counts toward the day's clips, normally as news or trending audio.
2. INTERVIEWS. If a sheet story rests on something a person said in an interview, a podcast, a press conference or a TV sit-down, find the official upload and cut the answer itself. One answer per clip, complete phrases, about 50-65 s. Two or three answers from one good interview are fine as separate clips. If there is no usable audio, say so in the clip notes.
3. LABEL every clip in the "clips" array: "kind" ("interview" for these), "speaker" (the person we hear, full name), "people" (array of everyone the clip is about), "credit" (show and outlet), and "recorded" (YYYY-MM-DD the interview was given or uploaded, when known). Describer and lead-in as always.
4. "topic" is optional. The app sorts a clip by the names in its title, describer, lead-in, "speaker" and "people", so correct full names are what put it behind the right button. Set "topic" only to name a button yourself, such as a big local story with no famous name in it (example: "topic": "Cherry Festival"). Use the exact same spelling on every clip and every day. A clip with a topic also joins the automatic button about the same people.
5. A new clip on a hot topic is not a repeat, but the same audio is. Never re-list or re-cut an old clip. The app brings back the earlier ones by itself, with a yellow play button so AJ knows they are older.
6. WRITTEN STATEMENTS AND BOOKS. A post, a statement or a book quote is a quote for AJ to read, with credit. Never make or use an AI or imitated voice of a real person. For a memoir, use only the publisher's official audiobook sample, name who is reading (it is often an actor, not the author), and mark it "ASK AJ FIRST" in the clip notes.
