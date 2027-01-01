"""Refresh billboard.json from Billboard's own chart pages. Usage: tools/billboard.py FOLDER_WITH_BILLBOARD_JSON
Charts are dated the Saturday after they come out; Billboard posts new ones on Tuesdays.
Leaves the file alone if a page can't be read cleanly or shows an older week."""
import datetime, html, json, re, subprocess, sys
PATH = sys.argv[1].rstrip('/') + '/billboard.json'
strip = lambda s: re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()
def num(s): return int(s) if s.isdigit() else None
def read(url):
    h = subprocess.check_output(['curl', '-sfL', '-m', '45', '-A', 'Mozilla/5.0', url]).decode('utf8', 'ignore')
    week = datetime.datetime.strptime(re.search(r'Week of ([A-Z][a-z]+ \d+, \d{4})', h).group(1), '%B %d, %Y').date().isoformat()
    rows = []
    for r in h.split('o-chart-results-list-row-container')[1:11]:
        m = re.search(r'<h3[^>]*id="title-of-a-story"[^>]*>(.*?)</h3>(.*)', r, re.S)
        artist = strip(re.search(r'<span[^>]*>(.*?)</span>\s*(?:</div>|</li>)', m.group(2), re.S).group(1))
        toks = [t for t in (x.strip() for x in html.unescape(re.sub(r'<[^>]+>', '\n', r)).split('\n')) if t]
        after = lambda k: toks[toks.index(k) + 1] if k in toks else '-'
        rows.append({'rank': len(rows) + 1, 'title': strip(m.group(1)), 'artist': artist, 'last': num(after('LW')), 'peak': num(after('PEAK')), 'weeks': num(after('WEEKS ON CHART'))})
        assert str(len(rows)) in toks[:4], toks[:4]
    assert len(rows) == 10 and all(x['title'] and x['artist'] and x['peak'] and x['weeks'] for x in rows), rows
    return week, rows
d = json.load(open(PATH)); stamp = datetime.datetime.now().astimezone().isoformat(timespec='minutes')
for c in d['charts']:
    week, rows = read(c['source'])
    if week < c['week']: print('older, kept', c['chart']); continue
    print(c['chart'], c['week'], '->', week)
    if (week, rows) != (c['week'], c['entries']): c.update(week=week, fetched=stamp, entries=rows)
for k in ('week', 'fetched', 'entries'): d[k] = d['charts'][0][k]
json.dump(d, open(PATH, 'w'), ensure_ascii=False, indent=1)
