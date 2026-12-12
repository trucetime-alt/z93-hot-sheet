#!/usr/bin/env node
// Builds the weekly music charts the Hot Sheet's 📈 Charts panel reads.
//   node .github/scripts/fetch-charts.mjs <out-dir>          (default: charts-out)
//   node .github/scripts/fetch-charts.mjs <out-dir> --from-file <chart-id>=<path.json>   (offline test)
//
// Run by .github/workflows/charts.yml, which commits <out-dir> to the `charts-data` branch.
// Each chart becomes <out-dir>/<id>.json in one shape the app understands:
//   { id, name, source, sourceUrl, chartDate: 'YYYY-MM-DD', fetchedAt, entries: [
//       { rank, title, artist, last: number|null, peak: number|null, weeks: number|null } ] }
//
// To add a chart later (Mediabase Top 40, building charts...): add an entry to CHARTS with one or more
// `sources`, each an async function that returns { chartDate, entries, source, sourceUrl } or throws.
// The first source that passes check() wins. Then add the same id to HS_CHARTS in js/app.js.
import fs from 'node:fs';
import path from 'node:path';

const UA = 'Mozilla/5.0 (compatible; Z93HotSheetCharts/1.0; +https://trucetime-alt.github.io/z93-hot-sheet/)';

const CHARTS = [
  {
    id: 'hot-100',
    name: 'Billboard Hot 100',
    size: 100,
    sources: [billboardHot100, mirrorHot100],
  },
  // { id: 'mediabase-top-40', name: 'Mediabase Top 40', size: 40, sources: [ ... ] },
];

// ---- sources ---------------------------------------------------------------

async function getText(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html,application/json' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} from ${url}`);
  return r.text();
}

const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
const ymd = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const num = s => { const n = parseInt(String(s ?? '').trim(), 10); return Number.isFinite(n) && n > 0 ? n : null; };

function decode(s) {
  return String(s || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();
}

// billboard.com chart page. Each song is an <ul class="o-chart-results-list-row ...">: the rank, then the
// title in <h3 id="title-of-a-story">, the artist in the next <span class="c-label ...">, then LW / PEAK / WKS.
export function parseBillboardHtml(html) {
  const dm = html.match(/Week of\s+([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})/);
  if (!dm || !MONTHS[dm[1].toLowerCase()]) throw new Error('chart date not found on the page');
  const chartDate = ymd(+dm[3], MONTHS[dm[1].toLowerCase()], +dm[2]);
  const rows = html.split(/<ul[^>]*class="[^"]*\bo-chart-results-list-row\b/).slice(1);
  const entries = [];
  for (const row of rows) {
    const t = row.match(/<h3[^>]*id="title-of-a-story"[^>]*>([\s\S]*?)<\/h3>/);
    if (!t) continue;
    const rank = num(decode((row.match(/<span[^>]*class="[^"]*\bc-label\b[^"]*"[^>]*>\s*(\d{1,3})\s*<\/span>/) || [])[1]));
    const after = row.slice(t.index + t[0].length);
    const labels = [...after.matchAll(/<span[^>]*class="[^"]*\bc-label\b[^"]*"[^>]*>([\s\S]*?)<\/span>/g)].map(m => decode(m[1]));
    const artist = labels.find(x => x && !/^(-|\d+|NEW|RE-?\s?ENTRY)$/i.test(x)) || '';
    const stats = labels.slice(labels.indexOf(artist) + 1).filter(x => /^(-|\d+)$/.test(x)).slice(0, 3);
    entries.push({ rank, title: decode(t[1]), artist, last: num(stats[0]), peak: num(stats[1]), weeks: num(stats[2]) });
  }
  return { chartDate, entries };
}

async function billboardHot100() {
  const url = 'https://www.billboard.com/charts/hot-100/';
  const { chartDate, entries } = parseBillboardHtml(await getText(url));
  return { chartDate, entries, source: 'billboard.com', sourceUrl: url };
}

// Community mirror of the same chart (github.com/mhollingshead/billboard-hot-100), updated weekly.
export function fromMirror(j) {
  return {
    chartDate: j.date,
    entries: (j.data || []).map(x => ({ rank: num(x.this_week), title: String(x.song || '').trim(), artist: String(x.artist || '').trim(),
      last: num(x.last_week), peak: num(x.peak_position), weeks: num(x.weeks_on_chart) })),
  };
}

async function mirrorHot100() {
  const url = 'https://raw.githubusercontent.com/mhollingshead/billboard-hot-100/main/recent.json';
  return { ...fromMirror(JSON.parse(await getText(url))), source: 'Billboard via github.com/mhollingshead/billboard-hot-100', sourceUrl: 'https://www.billboard.com/charts/hot-100/' };
}

// ---- checks and output ------------------------------------------------------

export function check(chart, got) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(got.chartDate || '')) throw new Error(`bad chart date ${got.chartDate}`);
  const e = got.entries || [];
  if (e.length !== chart.size) throw new Error(`expected ${chart.size} songs, got ${e.length}`);
  e.forEach((x, i) => {
    if (x.rank !== i + 1) throw new Error(`row ${i + 1} has rank ${x.rank}`);
    if (!x.title || !x.artist) throw new Error(`row ${i + 1} is missing a title or artist`);
  });
  const age = (Date.now() - Date.parse(got.chartDate + 'T00:00:00Z')) / 864e5;
  if (age > 21 || age < -14) throw new Error(`chart date ${got.chartDate} is not this week's`);
}

async function build(chart, fromFile) {
  const tries = [];
  const sources = fromFile ? [async () => ({ ...fromMirror(JSON.parse(fs.readFileSync(fromFile, 'utf8'))), source: 'file', sourceUrl: '' })] : chart.sources;
  for (const src of sources) {
    try { const got = await src(); check(chart, got); return { got, tries }; }
    catch (e) { tries.push(`${src.name || 'source'}: ${e.message}`); }
  }
  throw new Error(`${chart.id}: no source worked\n  ` + tries.join('\n  '));
}

async function main() {
  const args = process.argv.slice(2);
  const out = args[0] && !args[0].startsWith('--') ? args[0] : 'charts-out';
  const files = {};
  for (let i = 0; i < args.length; i++) if (args[i] === '--from-file') { const [id, p] = args[++i].split('='); files[id] = p; }
  fs.mkdirSync(out, { recursive: true });
  let failed = 0;
  for (const chart of CHARTS) {
    try {
      const { got, tries } = await build(chart, files[chart.id]);
      const file = path.join(out, `${chart.id}.json`);
      let prev = null; try { prev = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
      if (prev && prev.chartDate > got.chartDate) { console.log(`${chart.id}: kept ${prev.chartDate}; source still has ${got.chartDate}`); continue; }
      if (prev && prev.chartDate === got.chartDate && JSON.stringify(prev.entries) === JSON.stringify(got.entries)) { console.log(`${chart.id}: ${got.chartDate} unchanged`); continue; }
      const doc = { id: chart.id, name: chart.name, source: got.source, sourceUrl: got.sourceUrl, chartDate: got.chartDate, fetchedAt: new Date().toISOString(), entries: got.entries };
      const { entries, ...head } = doc;   // one song per line keeps the weekly diff readable
      fs.writeFileSync(file, JSON.stringify(head).slice(0, -1) + ',"entries":[\n' + entries.map(x => JSON.stringify(x)).join(',\n') + '\n]}\n');
      console.log(`${chart.id}: wrote ${got.chartDate} from ${got.source} (#1 ${got.entries[0].title} by ${got.entries[0].artist})`);
      for (const t of tries) console.log(`  skipped ${t}`);
    } catch (e) { failed++; console.log(`::error::${e.message}`); }
  }
  process.exit(failed ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
