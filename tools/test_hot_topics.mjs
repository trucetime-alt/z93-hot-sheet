#!/usr/bin/env node
// Checks for js/hottopics.js: node tools/test_hot_topics.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const HT = createRequire(import.meta.url)('../js/hottopics.js');

const clip = (file, title, o = {}) => ({ id: file, file: file + '.mp3', title, kind: 'news', ...o });
const day = (date, ...clips) => ({ date, sheet: { clips: { clips } } });
const head = (title, votes, artists, o = {}) => ({ title, votes, artists, source: 'NME', atMs: Date.parse('2026-12-22T09:00:00-05:00'), ...o });
const run = (sheets, music = [], o = {}) => HT.find({ today: '2026-12-22', now: Date.parse('2026-12-22T14:00:00-05:00'), sheets, ticker: { music: { picks: music } }, ...o });
const jt = clip('c08', 'JT ON KEKE PALMER\'S PODCAST: "ABSOLUTELY NOT"', { describer: "Justin Timberlake on Keke Palmer's podcast talks about Britney Spears and the Cry Me a River video." });
const brit = [head('Britney Defends Justin', 11, ['Justin Timberlake', 'Britney Spears'])];
const labels = r => r.topics.map(t => t.label);
const tests = {
  'a story in the headlines gets a button with its older clips'() {
    const r = run([day('2026-12-16', jt), day('2026-12-14', clip('a', 'Justin Timberlake on Fallon'))], brit);
    assert.deepEqual(labels(r), ['Justin & Britney']); assert.equal(r.topics[0].clips.length, 2);
    assert.equal(r.topics[0].clips[0].speaker, 'Justin Timberlake'); assert.deepEqual(r.topics[0].missing, ['Britney Spears']);
  },
  'her answer joins the same button and stops the missing note'() {
    const r = run([day('2026-12-22', clip('b', 'Britney Spears responds', { speaker: 'Britney Spears' })), day('2026-12-16', jt)], brit);
    assert.equal(r.topics.length, 1); assert.equal(r.topics[0].clips.length, 2); assert.deepEqual(r.topics[0].missing, []);
  },
  'no button without audio, or for one old clip'() {
    assert.deepEqual(labels(run([day('2026-12-22', clip('x', 'Snow showers Thursday'))], brit)), []);
    assert.deepEqual(labels(run([day('2026-12-15', jt)], brit)), []);
  },
  'a quiet headline is not hot'() { assert.deepEqual(labels(run([day('2026-12-22', jt)], [head('Britney and Justin', 2, ['Justin Timberlake', 'Britney Spears'])])), []); },
  'ordinary words tagged as artists are ignored'() {
    assert.deepEqual(labels(run([day('2026-12-22', clip('j', 'Chief Justice suspended'))], [head('Chief Justice suspended', 40, ['Justice'])])), []);
  },
  'coming back on three sheets makes a topic; stand-up and hosts do not'() {
    const lions = n => clip('l' + n, 'Dan Campbell after the game', { describer: 'Detroit Lions head coach Dan Campbell talks about the win.' });
    const joke = n => clip('s' + n, 'Dry Bar Comedy: Nate Bargatze', { kind: 'comedy', describer: 'Stand-up from Nate Bargatze.' });
    assert.deepEqual(labels(run([18, 21, 22].map(n => day('2026-12-' + n, lions(n), joke(n))))).map(x => /Lions|Campbell/.test(x)), [true]);
  },
  'a topic set by hand groups its clips under that name'() {
    const r = run([day('2026-12-22', clip('m', 'County update', { topic: 'Measles Up North' })), day('2026-12-17', clip('n', 'Health department', { topic: 'Measles Up North' }))]);
    assert.deepEqual(labels(r), ['Measles Up North']); assert.equal(r.topics[0].clips.length, 2);
  },
  'a tagged clip joins the automatic button instead of making a second one'() {
    const old = [day('2026-12-16', jt), day('2026-12-14', clip('a', 'Justin Timberlake on Fallon'))];
    for (const o of [{ topic: 'Justin & Britney' }, { topic: 'Timberlake documentary', people: ['Justin Timberlake', 'Britney Spears'] }]) {
      const r = run([day('2026-12-22', clip('b', 'She answers', { speaker: 'Britney Spears', ...o })), ...old], brit);
      assert.deepEqual(labels(r), [o.topic]); assert.equal(r.topics[0].clips.length, 3); assert.deepEqual(r.topics[0].missing, []);
    }
    const two = run([day('2026-12-22', clip('m', 'County update', { topic: 'Measles Up North' })), ...old], brit);
    assert.deepEqual(labels(two), ['Measles Up North', 'Justin & Britney']);
    const gv = run([day('2026-12-22', clip('b', 'She answers', { speaker: 'Britney Spears', topic: 'Justin & Britney' }))], [], { skipName: n => /Spears/.test(n) });
    assert.deepEqual(labels(gv), []);
  },
  'the button stays two more show days after the story cools, skipping the weekend'() {
    const sheets = [day('2026-12-16', jt), day('2026-12-14', clip('a', 'Justin Timberlake on Fallon'))];
    const at = (today, memory, music) => HT.find({ today, now: Date.parse(today + 'T14:00:00Z'), sheets, memory, ticker: { music: { picks: music || [] } } });
    const hot = at('2026-12-18', {}, [head('Britney and Justin', 50, brit[0].artists, { atMs: Date.parse('2026-12-18T09:00:00Z') })]), mem = HT.remember({}, hot);
    assert.equal(hot.topics[0].keepUntil, '2026-12-22');
    assert.equal(at('2026-12-22', mem).topics.length, 1); assert.equal(at('2026-12-23', mem).topics.length, 0);
    assert.equal(HT.remember(mem, at('2026-12-21', mem))[hot.topics[0].id].day, '2026-12-18');   // looking at it does not keep it alive
  },
  'interviews last a few shows, by person, and never sit behind two buttons'() {
    const duff = clip('d', 'Z100: Hilary Duff wants an egg stamp', { kind: 'interview' });
    const r = run([day('2026-12-21', duff), day('2026-12-15', clip('p', 'Z100: Charlie Puth', { kind: 'interview' }))]);
    assert.deepEqual(r.interviews.map(c => c.speaker), ['Hilary Duff']);
    assert.equal(run([day('2026-12-22', { ...jt, kind: 'interview' })], brit).interviews.length, 0);
  },
  'a skipped name never becomes a button'() { assert.deepEqual(labels(run([day('2026-12-22', jt)], brit, { skipName: n => /Timberlake|Spears|Palmer/.test(n) })), []); },
  'clips that are flagged off, openers and files that are not online stay out'() {
    const r = run([{ ...day('2026-12-22', { ...jt, skip: true }, clip('o', 'Show opener supercut: Justin Timberlake'), clip('gone', 'Justin Timberlake')), files: ['c08.mp3', 'o.mp3'] }], brit);
    assert.equal(r.topics.length, 0);
  },
  'capital-letter titles read normally'() {
    assert.equal(HT.plainTitle(jt), 'JT on Keke Palmer\'s podcast: "Absolutely not"'); assert.equal(HT.plainTitle({ title: 'Already Fine' }), 'Already Fine');
  },
  'days, cities and teams keep their capitals, and ordinary words do not borrow one'() {
    const t = (title, describer) => HT.plainTitle({ title, describer });
    assert.equal(t('AMON-RA ST. BROWN ON SUNDAY IN CHICAGO', 'Lions receiver Amon-Ra St. Brown on going to Chicago.'), 'Amon-Ra St. Brown on Sunday in Chicago');
    assert.equal(t('RED WINGS COME UP ONE SHORT IN NEW YORK'), 'Red Wings come up one short in New York');
    assert.equal(t('JAHMYR GIBBS AFTER THE GIANTS GAME', 'Jahmyr Gibbs at his locker.'), 'Jahmyr Gibbs after the Giants game');
    assert.equal(t('WHAT DOES YOUR TOWN DROP AT MIDNIGHT?', 'Charlevoix does its Bridge Drop just before midnight.'), 'What does your town drop at midnight?');
    assert.equal(t("CADILLAC'S OLD CHURCH GETS A BOOST", 'The First Congregational Church got a grant.'), "Cadillac's old church gets a boost");
    assert.equal(t('THE CHERRY DROPS TOMORROW NIGHT', 'The CherryT Ball Drop is back.'), 'The cherry drops tomorrow night');
  },
  'a holiday, or a title in capitals, does not make a topic'() {
    const x = n => clip('x' + n, 'Inside Edition: Family Tracks Down Singing Amazon Driver For Michigan Christmas', { describer: 'A Michigan Christmas story about a delivery driver.' });
    assert.deepEqual(labels(run([18, 21, 22].map(n => day('2026-12-' + n, x(n))), [head('Storm threatens Christmas travel, Amazon Driver says', 50, [])])), []);
    const r = run([day('2026-12-22', clip('g', 'Jimmy Kimmel Live: Robert Downey Jr. on Finally Getting His Star', { describer: 'Jimmy Kimmel teases Robert Downey Jr. about it.' }))]);
    assert.deepEqual(r.interviews.map(c => c.speaker), ['Robert Downey Jr.']);
  },
  'broken input does not throw'() { HT.find({ today: '2026-12-22', sheets: [null, { date: '2026-12-22' }, day('2026-12-22', null, {}, { file: 'a.mp3' })], ticker: null, memory: { x: null } }); },
};
let bad = 0;
for (const [name, fn] of Object.entries(tests)) try { fn(); console.log('ok   ' + name); } catch (e) { bad++; console.log('FAIL ' + name + '\n     ' + e.message.split('\n').slice(0, 12).join('\n     ')); }
console.log(`${Object.keys(tests).length - bad} of ${Object.keys(tests).length} passed`); process.exit(bad ? 1 : 0);
