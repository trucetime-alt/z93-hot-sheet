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
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : (allowed[0] || '*'),
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Security-key, Private, X-Admin-Key',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    };
    const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (allowed.length && origin && !allowed.includes(origin)) return json({ error: 'origin not allowed' }, 403);

    try {
      if (url.pathname === '/health') return json({ ok: true, at: new Date().toISOString() });
      if (url.pathname === '/feed' && req.method === 'GET') return await feed(url, cors, ctx);
      const im = url.pathname.match(/^\/inbox(?:\/([A-Za-z0-9-]{8,64}))?$/);
      if (im) return await inbox(req, env, im[1], json, cors, allowed, origin);
      const m = url.pathname.match(/^\/bin(?:\/([A-Za-z0-9]{4,64}))?$/);
      if (m) return await bin(req, env, m[1], json);
      return json({ error: 'not found' }, 404);
    } catch (e) {
      return json({ error: String(e && e.message || e) }, 502);
    }
  },
};

// ---- Promo inbox: staff upload a file for review; nothing is shown in the app until the station adds it. ----
const INBOX_MAX = 10 * 1024 * 1024;         // 10 MB per file
const INBOX_RATE = 8;                        // uploads per IP per hour
const INBOX_CAP = 300;                       // stop taking uploads if this many are waiting
const INBOX_TTL = 60 * 60 * 24 * 180;        // unreviewed files expire after 180 days
const STATIONS = ['z93', 'gv1075'];

function sniff(b) {                          // decide the type from the bytes, never from what the browser claims
  const u = new Uint8Array(b);
  const at = (i, arr) => arr.every((v, k) => u[i + k] === v);
  if (at(0, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) return ['image/png', 'png'];
  if (at(0, [0xFF, 0xD8, 0xFF])) return ['image/jpeg', 'jpg'];
  if (at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) return ['image/webp', 'webp'];
  if (at(0, [0x25, 0x50, 0x44, 0x46, 0x2D])) return ['application/pdf', 'pdf'];
  if (u.length && !u.includes(0)) { try { new TextDecoder('utf-8', { fatal: true }).decode(u); return ['text/plain; charset=utf-8', 'txt']; } catch (e) {} }
  return null;
}
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

async function isAdmin(req, env) {
  const k = req.headers.get('X-Admin-Key') || '';
  if (!env.INBOX_ADMIN_KEY || k.length < 16) return false;
  return (await sha256(k)) === (await sha256(env.INBOX_ADMIN_KEY));
}

async function inbox(req, env, id, json, cors, allowed, origin) {
  if (req.method === 'POST' && !id) {
    if (allowed.length && !allowed.includes(origin)) return json({ error: 'origin not allowed' }, 403);
    const len = Number(req.headers.get('Content-Length') || 0);
    if (len > INBOX_MAX + 64 * 1024) return json({ error: 'File is too big (10 MB max).' }, 413);
    if (!/^multipart\/form-data/i.test(req.headers.get('Content-Type') || '')) return json({ error: 'bad request' }, 400);
    const ip = req.headers.get('CF-Connecting-IP') || 'x';
    const rk = 'rl:' + (await sha256(ip)).slice(0, 24) + ':' + Math.floor(Date.now() / 3600000);
    const used = Number(await env.BINS.get(rk) || 0);
    if (used >= INBOX_RATE) return json({ error: 'Too many uploads from this device. Try again in an hour.' }, 429);
    const waiting = await env.BINS.list({ prefix: 'inbox:', limit: INBOX_CAP });
    if (waiting.keys.length >= INBOX_CAP) return json({ error: 'The inbox is full right now. Please tell the station.' }, 503);
    const fd = await req.formData();
    const f = fd.get('file');
    if (!f || typeof f === 'string') return json({ error: 'Pick a file first.' }, 400);
    if (f.size > INBOX_MAX) return json({ error: 'File is too big (10 MB max).' }, 413);
    if (f.size < 1) return json({ error: 'That file is empty.' }, 400);
    const bytes = await f.arrayBuffer();
    const t = sniff(bytes);
    const fx = (String(f.name || '').match(/\.([A-Za-z0-9]{1,5})$/) || [])[1];
    const okExt = { png: ['png'], jpg: ['jpg', 'jpeg'], webp: ['webp'], pdf: ['pdf'], txt: ['txt'] };
    if (!t || (fx && !okExt[t[1]].includes(fx.toLowerCase()))) return json({ error: 'Only JPG, PNG, WEBP, PDF or TXT files.' }, 415);
    const station = String(fd.get('station') || '');
    if (!STATIONS.includes(station)) return json({ error: 'bad station' }, 400);
    const name = clean(fd.get('name'), 60);
    if (!name) return json({ error: 'Add your name.' }, 400);
    const base = clean(f.name, 80).replace(/[\\/:*?"|]/g, '_') || ('upload.' + t[1]);
    const nid = Date.now().toString(36) + '-' + crypto.randomUUID().replace(/-/g, '').slice(0, 10);
    await env.BINS.put('inbox:' + nid, bytes, {
      expirationTtl: INBOX_TTL,
      metadata: { at: Date.now(), name, station, note: clean(fd.get('note'), 300), file: base, type: t[0], ext: t[1], size: bytes.byteLength },
    });
    await env.BINS.put(rk, String(used + 1), { expirationTtl: 3700 });
    return json({ ok: true, id: nid });
  }

  if (!(await isAdmin(req, env))) return json({ error: 'unauthorized' }, 401);

  if (req.method === 'GET' && !id) {
    const items = []; let cursor;
    do {
      const r = await env.BINS.list({ prefix: 'inbox:', cursor, limit: 1000 });
      for (const k of r.keys) items.push({ id: k.name.slice(6), ...(k.metadata || {}) });
      cursor = r.list_complete ? null : r.cursor;
    } while (cursor);
    items.sort((a, b) => (b.at || 0) - (a.at || 0));
    return json({ count: items.length, items });
  }
  if (!id) return json({ error: 'bad request' }, 400);
  const key = 'inbox:' + id;
  if (req.method === 'GET') {
    const r = await env.BINS.getWithMetadata(key, 'arrayBuffer');
    if (r.value === null) return json({ error: 'no such file' }, 404);
    const md = r.metadata || {};
    return new Response(r.value, { headers: { ...cors, 'Content-Type': md.type || 'application/octet-stream', 'Content-Disposition': 'attachment; filename="' + (md.file || id).replace(/"/g, '') + '"', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' } });
  }
  if (req.method === 'DELETE') {
    await env.BINS.delete(key);
    return json({ ok: true, id });
  }
  return json({ error: 'method not allowed' }, 405);
}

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
  if (req.method === 'PUT' && rec.value === null) {
    const body = await req.text();
    if (body.length > BIN_MAX) return json({ error: 'too large' }, 413);
    JSON.parse(body);
    await env.BINS.put(id, body, { metadata: { k: keyHash, at: Date.now() } });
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
  const r = await fetch(LEGACY + '/' + id, { headers: { 'Security-key': key } });
  if (!r.ok) return { value: null };
  let txt = await r.text();
  const cut = txt.search(/<!doctype|<html/i); if (cut > 0) txt = txt.slice(0, cut).trim();   // same cleanup the app does
  JSON.parse(txt);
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
