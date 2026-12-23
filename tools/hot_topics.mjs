#!/usr/bin/env node
// What is hot right now, which clips we already have on it, and whose voice is missing.
//   node tools/hot_topics.mjs                 (reads the repo this file sits in)
//   node tools/hot_topics.mjs /path/to/_site  (or any folder with sheets.json, ticker.json and the daily sheets)
// Show prep runs this before picking clips. It only reads files, and uses the same rules as the app (js/hottopics.js).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HT = createRequire(import.meta.url)('../js/hottopics.js');
const root = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => { try { return JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')); } catch { return null; } };
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const index = read('sheets.json');
if (!index) { console.error(`No sheets.json in ${root}`); process.exit(1); }
const sheets = (index.dates || []).filter(d => d.date <= today).slice(-15).map(d => ({ date: d.date, files: d.files, sheet: read(`${d.date}-hot-sheet.json`) }));
const { topics, interviews } = HT.find({ today, now: Date.now(), ticker: read('ticker.json'), sheets });

if (!topics.length) console.log('No hot topics right now.');
for (const t of topics) {
  console.log(`\n${t.label}  (${t.clips.length} clips)`);
  for (const h of t.headlines) console.log(`  headline: ${h.title} (${h.source}) ${h.link}`);
  for (const n of t.missing) console.log(`  NEEDS AUDIO: nothing from ${n}`);
  for (const c of t.clips) console.log(`  have: ${c.date}  ${c.speaker || '-'}  ${HT.plainTitle(c.raw)}`);
}
console.log(`\nInterviews not in a topic above: ${interviews.length}`);
for (const c of interviews) console.log(`  ${c.date}  ${c.speaker || 'NO SPEAKER SET'}  ${HT.plainTitle(c.raw)}`);
