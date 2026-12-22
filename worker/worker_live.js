// Z93 Hot Sheet backend: a small Cloudflare Worker the station owns.
// Replaces two free outside services the app leans on today:
//   1. Device sync  (was extendsclass.com JSON bins, 100 KB cap)  -> /bin, stored in Workers KV
//   2. News relays  (was api.rss2json.com / api.allorigins.win)   -> /feed?url=, allowlisted RSS only
// The /bin API matches extendsclass's, so the app only swaps its base URL. Existing sync codes keep
// working: the first time a device asks for a bin this Worker has never seen, it copies that bin
// from extendsclass with the device's own key, then serves it from KV from then on.

const BIN_MAX = 1024 * 1024;               // 1 MB per bin (KV allows 25 MB; the app trims to fit)
const FEED_TTL = 300;                       // seconds to cache an RSS feed at the edge
const LEGACY = 'https://extendsclass.com/api/json-storage/bin';
const FEED_HOSTS = [                        // only these can be fetched through /feed
  'news.google.com', 'abcnews.com', 'rss.nytimes.com', 'moxie.foxnews.com', 'www.etonline.com',
];

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || 'https://trucetime-alt.github.io').split(',').map(s => s.trim()).filter(Boolean);
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : (allowed[0] || '*'),
      'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Security-key, Private',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    };
    const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (allowed.length && origin && !allowed.includes(origin)) return json({ error: 'origin not allowed' }, 403);

    try {
      if (url.pathname === '/health') return json({ ok: true, at: new Date().toISOString() });
      if (url.pathname === '/feed' && req.method === 'GET') return await feed(url, cors, ctx);
      const om = url.pathname.match(/^\/otc(?:\/([a-z0-9-]{3,80}))?$/);
      if (om) return await otc(req, env, om[1], json, allowed, origin);
      const m = url.pathname.match(/^\/bin(?:\/([A-Za-z0-9]{4,64}))?$/);
      if (m) return await bin(req, env, m[1], json);
      return json({ error: 'not found' }, 404);
    } catch (e) {
      return json({ error: String(e && e.message || e) }, 502);
    }
  },
};

async function sha256(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function bin(req, env, id, json) {
  const key = req.headers.get('Security-key') || '';
  if (key.length < 16) return json({ error: 'missing Security-key' }, 401);
  const keyHash = await sha256(key);

  if (req.method === 'POST' && !id) {
    const body = await req.text();
    if (body.length > BIN_MAX) return json({ error: 'too large' }, 413);
    JSON.parse(body);                                   // reject non-JSON
    const newId = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
    await env.BINS.put(newId, body, { metadata: { k: keyHash, at: Date.now() } });
    return json({ status: 0, id: newId });
  }
  if (!id) return json({ error: 'bad request' }, 400);

  let rec = await env.BINS.getWithMetadata(id);
  if (rec.value === null) rec = await adoptLegacy(env, id, key, keyHash);
  if (rec.value === null && req.method === 'PUT') {
    // The Worker could not copy the old bin itself, so the app read it from extendsclass and is
    // writing it here: the first PUT claims this id for this key.
    const body = await req.text();
    if (body.length > BIN_MAX) return json({ error: 'too large' }, 413);
    JSON.parse(body);
    await env.BINS.put(id, body, { metadata: { k: keyHash, at: Date.now(), from: 'app-seed' } });
    return json({ status: 0, id });
  }
  if (rec.value === null) return json({ error: 'no such bin' }, 404);
  if (!rec.metadata || rec.metadata.k !== keyHash) return json({ error: 'wrong key' }, 401);

  if (req.method === 'GET') return json(JSON.parse(rec.value));
  if (req.method === 'PUT') {
    const body = await req.text();
    if (body.length > BIN_MAX) return json({ error: 'too large' }, 413);
    JSON.parse(body);
    await env.BINS.put(id, body, { metadata: { k: keyHash, at: Date.now() } });
    return json({ status: 0, id });
  }
  return json({ error: 'method not allowed' }, 405);
}

// One-time copy of an existing extendsclass bin, so every current sync code keeps working.
async function adoptLegacy(env, id, key, keyHash) {
  let r; try { r = await fetch(LEGACY + '/' + id, { headers: { 'Security-key': key } }); } catch { return { value: null }; }
  if (!r.ok) return { value: null };
  let txt = await r.text();
  const cut = txt.search(/<!doctype|<html/i); if (cut > 0) txt = txt.slice(0, cut).trim();   // same cleanup the app does
  try { JSON.parse(txt); } catch { return { value: null }; }
  await env.BINS.put(id, txt, { metadata: { k: keyHash, at: Date.now(), from: 'extendsclass' } });
  return { value: txt, metadata: { k: keyHash } };
}

async function feed(url, cors, ctx) {
  let target;
  try { target = new URL(url.searchParams.get('url') || ''); } catch { return new Response('bad url', { status: 400, headers: cors }); }
  if (target.protocol !== 'https:' || !FEED_HOSTS.includes(target.hostname)) return new Response('host not allowed', { status: 403, headers: cors });

  const cache = caches.default;
  const cacheKey = new Request('https://feed-cache.internal/' + encodeURIComponent(target.href));
  let hit = await cache.match(cacheKey);
  if (hit) return new Response(hit.body, { headers: { ...cors, 'Content-Type': 'application/xml; charset=utf-8', 'X-Cache': 'HIT' } });

  const r = await fetch(target.href, { headers: { 'User-Agent': 'HotSheetFeedRelay/1.0', 'Accept': 'application/rss+xml, application/xml, text/xml' }, cf: { cacheTtl: FEED_TTL } });
  if (!r.ok) return new Response('upstream ' + r.status, { status: 502, headers: cors });
  const body = await r.text();
  ctx.waitUntil(cache.put(cacheKey, new Response(body, { headers: { 'Cache-Control': 'public, max-age=' + FEED_TTL } })));
  return new Response(body, { headers: { ...cors, 'Content-Type': 'application/xml; charset=utf-8', 'X-Cache': 'MISS' } });
}

// ---- Off the Charts backlog triage: AJ's KEEP / REMIX / TRASH picks. ----
// GET /otc is open (song choices only, nothing private) so Hot Sheet prep can read it back with curl.
// Writes (POST /otc/<pick-id>) only come from the live app's origin.
const OTC_CHOICES = ['keep', 'remix', 'trash', 'undecided'];
const OTC_CAP = 200;
async function otc(req, env, id, json, allowed, origin) {
  if (req.method === 'GET' && !id) {
    const picks = []; let cursor;
    do {
      const r = await env.BINS.list({ prefix: 'otc:', cursor, limit: 1000 });
      for (const k of r.keys) { const m = k.metadata || {}; picks.push({ id: k.name.slice(4), artist: m.a || '', title: m.t || '', choice: m.c || 'undecided', updatedAt: m.at ? new Date(m.at).toISOString() : null }); }
      cursor = r.list_complete ? null : r.cursor;
    } while (cursor);
    picks.sort((a, b) => a.id < b.id ? -1 : 1);
    const counts = { keep: 0, remix: 0, trash: 0, undecided: 0 };
    for (const p of picks) if (counts[p.choice] != null) counts[p.choice]++;
    return json({ picks, counts, at: new Date().toISOString() });
  }
  if (req.method === 'POST' && id) {
    if (!allowed.length || !allowed.includes(origin)) return json({ error: 'origin not allowed' }, 403);
    const b = JSON.parse((await req.text()).slice(0, 2000));
    const choice = String(b.choice || '').toLowerCase();
    if (!OTC_CHOICES.includes(choice)) return json({ error: 'bad choice' }, 400);
    const at = Math.min(Number(b.at) || Date.now(), Date.now() + 60000);
    const old = await env.BINS.getWithMetadata('otc:' + id);
    if (old.value === null) {
      const n = await env.BINS.list({ prefix: 'otc:', limit: OTC_CAP });
      if (n.keys.length >= OTC_CAP) return json({ error: 'too many picks' }, 413);
    } else if (old.metadata && old.metadata.at > at) {
      return json({ ok: true, stale: true, id, choice: old.metadata.c, updatedAt: new Date(old.metadata.at).toISOString() });
    }
    await env.BINS.put('otc:' + id, choice, { metadata: { c: choice, at, a: clean(b.artist, 80), t: clean(b.title, 120) } });
    return json({ ok: true, id, choice, updatedAt: new Date(at).toISOString() });
  }
  return json({ error: 'method not allowed' }, 405);
}
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
