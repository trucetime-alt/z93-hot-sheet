#!/usr/bin/env node
// Pre-flight check for the Z93 Hot Sheet. Run from the repo root:
//   node .github/scripts/check-site.mjs            (everything)
//   node .github/scripts/check-site.mjs --no-browser (skip the headless page load)
// Exits 1 if anything would break the live page. Warnings never fail the run.
//
// 1. Every tracked *.json file parses.
// 2. sheets.json points at sheet files that exist (missing audio/clips are only warnings).
// 3. Every inline <script> in the HTML pages, and sw.js, compiles.
// 4. Every file the service worker pre-caches exists.
// 5. Each HTML page loads in headless Chromium with no uncaught errors, no missing
//    same-site scripts/styles/JSON, and real content on screen. Outside sites are
//    blocked so the result does not depend on weather/sports APIs being up.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const ROOT = process.cwd();
const noBrowser = process.argv.includes('--no-browser');
const gha = !!process.env.GITHUB_ACTIONS;
const errors = [], warnings = [];
const err = (msg, file) => { errors.push(msg); if (gha) console.log(`::error${file ? ` file=${file}` : ''}::${msg}`); else console.log('  ✗ ' + msg); };
const warn = (msg, file) => { warnings.push(msg); if (gha) console.log(`::warning${file ? ` file=${file}` : ''}::${msg}`); else console.log('  ! ' + msg); };
const section = t => console.log(`\n== ${t}`);
const exists = f => fs.existsSync(path.join(ROOT, f));

function trackedFiles() {
  try { return execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, maxBuffer: 64 << 20 }).toString().split('\0').filter(Boolean); }
  catch { // not a git checkout: walk the folder
    const out = [];
    const walk = d => { for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
      if (e.name === '.git' || e.name === 'node_modules') continue;
      const p = d ? `${d}/${e.name}` : e.name; e.isDirectory() ? walk(p) : out.push(p); } };
    walk(''); return out;
  }
}
const files = trackedFiles().filter(exists);

// ---- 1. JSON ---------------------------------------------------------------
section('JSON files');
const json = {};
let jsonCount = 0;
for (const f of files.filter(f => f.endsWith('.json') || f.endsWith('.webmanifest'))) {
  const raw = fs.readFileSync(path.join(ROOT, f), 'utf8');
  if (!raw.trim()) { err(`${f} is empty`, f); continue; }
  try { const v = JSON.parse(raw); jsonCount++; if (!f.includes('/') && !f.endsWith('-audio.json')) json[f] = v; }
  catch (e) {
    const m = /position (\d+)/.exec(e.message);
    let where = '';
    if (m) { const pos = +m[1]; const before = raw.slice(0, pos); where = ` (line ${before.split('\n').length}, near ${JSON.stringify(raw.slice(Math.max(0, pos - 30), pos + 30))})`; }
    err(`${f} is not valid JSON: ${e.message}${where}`, f);
  }
}
console.log(`  ${jsonCount} JSON files parsed`);

// AJ's own bits are private and everything here is public (tools/strip_private.py takes them out).
section('Private bits');
for (const [f, v] of Object.entries(json)) {
  if (!v || typeof v !== 'object') continue;
  const isBits = (k, s) => /^ajs?-(?:own-)?bits$/i.test(k) || /\bAJ['’]?s (?:own |personal |saved )?bits?\b/i.test(String(s || ''));
  const bad = f === 'archive-index.json' ? (v.rows || []).some(r => isBits(r.s, r.t))
    : /-hot-sheet(-br)?\.json$/.test(f) && Object.entries(v).some(([k, s]) => s && typeof s === 'object' && (isBits(k, s.title) || isBits(String(s.id || ''), '')));
  if (bad) err(`${f} carries AJ's private bits. Run: python3 tools/strip_private.py --fix`, f);
}

// ---- 2. sheets.json consistency -------------------------------------------
section('Sheet index');
const sheets = json['sheets.json'];
if (exists('sheets.json') && sheets) {
  const dates = Array.isArray(sheets.dates) ? sheets.dates : null;
  if (!dates) err('sheets.json has no "dates" list', 'sheets.json');
  else {
    const known = new Set(dates.map(d => d && d.date));
    if (sheets.latest && !known.has(sheets.latest)) err(`sheets.json "latest" is ${sheets.latest}, which is not in its dates list`, 'sheets.json');
    let missingClips = 0;
    for (const d of dates) {
      if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) { err(`sheets.json has a dates entry without a valid date: ${JSON.stringify(d).slice(0, 80)}`, 'sheets.json'); continue; }
      if (d.main && !exists(`${d.date}-hot-sheet.json`)) err(`sheets.json lists ${d.date} but ${d.date}-hot-sheet.json is missing`, 'sheets.json');
      if (d.br && !exists(`${d.date}-hot-sheet-br.json`)) err(`sheets.json lists a BR sheet for ${d.date} but ${d.date}-hot-sheet-br.json is missing`, 'sheets.json');
      if (d.audio && !exists(`${d.date}-hot-sheet-audio.json`)) warn(`sheets.json says ${d.date} has audio but ${d.date}-hot-sheet-audio.json is not in the repo`, 'sheets.json');
      for (const c of d.files || []) if (!exists(`clips/${d.date}/${c}`)) missingClips++;
    }
    if (missingClips) warn(`${missingClips} clip file(s) listed in sheets.json are not in clips/ (fine if audio is hosted elsewhere)`, 'sheets.json');
    console.log(`  ${dates.length} dates, latest ${sheets.latest}`);
  }
} else if (!exists('sheets.json')) warn('sheets.json not found; skipped sheet index check');
const latest = json['latest-hot-sheet.json'];
if (exists('latest-hot-sheet.json') && latest !== undefined && (typeof latest !== 'object' || latest === null || !Object.keys(latest).length))
  err('latest-hot-sheet.json is empty', 'latest-hot-sheet.json');

// ---- 3. Script syntax ------------------------------------------------------
section('Script syntax');
const pages = files.filter(f => /\.html?$/i.test(f) && !f.includes('/'));
for (const p of pages) {
  const html = fs.readFileSync(path.join(ROOT, p), 'utf8');
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m, n = 0;
  while ((m = re.exec(html))) {
    const attrs = m[1];
    if (/\bsrc\s*=/.test(attrs)) continue;
    const type = (/\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs) || [])[1] || '';
    if (type && !/^(text|application)\/(javascript|ecmascript)$|^module$/i.test(type)) continue;
    n++;
    const startLine = html.slice(0, m.index + m[0].indexOf('>') + 1).split('\n').length;
    if (/^module$/i.test(type)) continue; // modules are covered by the browser load
    try { new vm.Script(m[2], { filename: p, lineOffset: startLine - 1 }); }
    catch (e) {
      const loc = (e.stack || '').split('\n')[0];
      err(`${p}: inline script #${n} does not compile: ${e.message} (${loc})`, p);
    }
  }
  console.log(`  ${p}: ${n} inline script(s) checked`);
}
for (const f of files.filter(f => f.endsWith('.js') || f.endsWith('.mjs')).filter(f => !f.startsWith('.github/'))) {
  try { new vm.Script(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f }); console.log(`  ${f} compiled`); }
  catch (e) { if (f.endsWith('.mjs') || /\b(import|export)\b/.test(e.message)) warn(`${f}: could not check as a classic script (${e.message})`, f); else err(`${f} does not compile: ${e.message}`, f); }
}
if (pages.length >= 2 && exists('index.html') && exists('z93-hot-sheet.html')) {
  const a = fs.readFileSync(path.join(ROOT, 'index.html')), b = fs.readFileSync(path.join(ROOT, 'z93-hot-sheet.html'));
  if (!a.equals(b)) warn('index.html and z93-hot-sheet.html are different; whichever URL people use may show an older page');
}

// ---- 4. Service worker pre-cache list -------------------------------------
section('Service worker');
if (exists('sw.js')) {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const m = /const\s+SHELL\s*=\s*(\[[\s\S]*?\])\s*;/.exec(sw);
  if (!m) warn('could not find the SHELL list in sw.js; skipped');
  else {
    let list = [];
    try { list = vm.runInNewContext(m[1]); } catch (e) { err(`sw.js SHELL list could not be read: ${e.message}`, 'sw.js'); }
    const missing = list.filter(u => u !== './' && !/^https?:/.test(u) && !exists(u.replace(/^\.\//, '')));
    for (const u of missing) err(`sw.js pre-caches ${u}, which is not in the repo`, 'sw.js');
    console.log(`  ${list.length} pre-cached paths, ${missing.length} missing`);
  }
} else console.log('  no sw.js');

// ---- 5. Headless page load -------------------------------------------------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.txt': 'text/plain' };
// Files the page asks for by date (e.g. today's studioline) that legitimately may not exist yet.
const OPTIONAL_404 = /(^|\/)\d{4}-\d{2}-\d{2}-[^/]*\.json$|-audio\.json$|\.(mp3|m4a|wav|ogg)$|(^|\/)audio\//;

async function loadPages() {
  section('Page load (headless Chromium)');
  let chromium;
  try { ({ chromium } = await import('playwright')); }
  catch {
    try { ({ chromium } = createRequire(path.join(execFileSync('npm', ['root', '-g']).toString().trim(), 'x'))('playwright')); }
    catch { err('Playwright is not installed, so the page could not be loaded (npm i playwright, or pass --no-browser)'); return; }
  }
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.normalize(path.join(ROOT, p));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const unique = [];
  for (const p of pages) { // skip byte-identical copies
    const buf = fs.readFileSync(path.join(ROOT, p));
    if (!unique.some(u => fs.readFileSync(path.join(ROOT, u)).equals(buf))) unique.push(p);
  }
  try {
    for (const p of unique) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
      const page = await ctx.newPage();
      const problems = [], notes = [];
      await page.route('**/*', r => new URL(r.request().url()).host === new URL(base).host ? r.continue() : r.abort());
      page.on('pageerror', e => problems.push(`uncaught error: ${e.message}${e.stack ? ' | ' + e.stack.split('\n').slice(1, 3).map(s => s.trim()).join(' ') : ''}`));
      page.on('response', r => {
        const u = new URL(r.url());
        if (u.host !== new URL(base).host || r.status() < 400) return;
        const rel = u.pathname.replace(/^\//, '');
        const type = r.request().resourceType();
        if (OPTIONAL_404.test(rel)) notes.push(`${r.status()} ${rel} (optional)`);
        else if (['document', 'script', 'stylesheet', 'fetch', 'xhr'].includes(type)) problems.push(`${r.status()} for ${rel} (${type})`);
        else warn(`${p}: ${r.status()} for ${rel} (${type})`, p);
      });
      const t0 = Date.now();
      try {
        const resp = await page.goto(`${base}/${p}`, { waitUntil: 'load', timeout: 60000 });
        if (!resp || !resp.ok()) problems.push(`page returned ${resp && resp.status()}`);
        await page.waitForTimeout(4000); // let start-up fetches and first render finish
        const text = (await page.innerText('body').catch(() => '')).trim();
        if (text.length < 500) problems.push(`page shows almost nothing (${text.length} characters of text)`);
      } catch (e) { problems.push(`page did not load: ${e.message.split('\n')[0]}`); }
      if (problems.length || process.env.HS_SCREENSHOT) {
        fs.mkdirSync(path.join(ROOT, '.check-output'), { recursive: true });
        await page.screenshot({ path: path.join(ROOT, '.check-output', `${p}.png`), fullPage: false }).catch(() => {});
      }
      for (const pr of problems) err(`${p}: ${pr}`, p);
      console.log(`  ${p}: loaded in ${Date.now() - t0} ms, ${problems.length} problem(s)${notes.length ? `; ignored ${notes.join(', ')}` : ''}`);
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
}
if (!noBrowser) await loadPages();

console.log(`\n${errors.length ? '✗ FAILED' : '✓ PASSED'}: ${errors.length} error(s), ${warnings.length} warning(s)`);
if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = [`### Hot Sheet check: ${errors.length ? '❌ failed' : '✅ passed'}`, ''];
  for (const e of errors) lines.push(`- ❌ ${e}`);
  for (const w of warnings) lines.push(`- ⚠️ ${w}`);
  if (!errors.length && !warnings.length) lines.push('Everything checked out.');
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
}
process.exit(errors.length ? 1 : 0);
