#!/usr/bin/env python3
"""Convert Hot Sheet prep's Off the Charts backlog (.md) into otc-backlog.json for the app's 🎸 Off the Charts button.

  python3 tools/otc_backlog.py                 # reads /workspace/morning-rush/off-the-charts-backlog.md, writes ./otc-backlog.json
  python3 tools/otc_backlog.py --md PATH --out PATH

Pick ids are slug(artist + title), so AJ's saved KEEP/REMIX/TRASH choices stay attached when picks are edited or added.
Re-run it after editing the .md, then publish (the app re-reads the JSON on every open).
"""
import argparse, json, re, sys, datetime, pathlib, unicodedata

HERE = pathlib.Path(__file__).resolve().parent.parent
DEF_MD = '/workspace/morning-rush/off-the-charts-backlog.md'

def slug(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower().replace('&', ' and ')
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')

def parse(md):
    lines = md.splitlines()
    head = next((l[2:].strip() for l in lines if l.startswith('# ')), 'Off the Charts backlog')
    picks, dropped, cur, sect = [], [], None, ''
    note_lines = []
    for ln in lines:
        m = re.match(r'^##\s+(\d+)\.\s+(.+?)\s*:\s*KEEP\b.*$', ln) or re.match(r'^##\s+(\d+)\.\s+(.+)$', ln)
        if m:
            cur = {'n': int(m.group(1))}; sect = 'pick'
            t = m.group(2)
            t = re.sub(r'\s*:\s*KEEP\s*/\s*REMIX\s*/\s*TRASH\s*$', '', t)
            mm = re.match(r'^(.*?),\s*["“](.+?)["”]\s*\((\d{4})\)\s*$', t) or re.match(r'^(.*?),\s*["“](.+?)["”]\s*$', t)
            if not mm: print('WARN: cannot parse heading:', ln, file=sys.stderr); cur = None; continue
            cur['artist'], cur['title'] = mm.group(1).strip(), mm.group(2).strip()
            cur['year'] = int(mm.group(3)) if mm.lastindex >= 3 else None
            cur['id'] = slug(cur['artist'] + ' ' + cur['title'])
            picks.append(cur); continue
        if re.match(r'^##\s+Considered and dropped', ln, re.I): cur = None; sect = 'dropped'; continue
        if ln.startswith('## '): cur = None; sect = ''; continue
        if sect == 'dropped' and ln.startswith('- '): dropped.append(ln[2:].strip()); continue
        if cur is None:
            if sect == '' and ln.strip() and not ln.startswith('#') and ln.strip() != '---': note_lines.append(ln.strip())
            continue
        lm = re.match(r'^Link:\s*(\S+)\s*(?:\((.*)\))?\s*$', ln)
        if lm: cur['url'] = lm.group(1); cur['linkNote'] = (lm.group(2) or '').strip(); continue
        for key, name in (('pitch', 'Pitch'), ('read', 'Read'), ('clean', 'Clean')):
            fm = re.match(r'^\*\*' + name + r':\*\*\s*(.*)$', ln)
            if fm: cur[key] = fm.group(1).strip()
    for p in picks:
        for k in ('url', 'linkNote', 'pitch', 'read', 'clean'): p.setdefault(k, '')
    ids = [p['id'] for p in picks]
    dup = {i for i in ids if ids.count(i) > 1}
    if dup: sys.exit('duplicate pick ids: ' + ', '.join(sorted(dup)))
    return {'title': head, 'note': ' '.join(note_lines), 'picks': picks, 'dropped': dropped}

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--md', default=DEF_MD); ap.add_argument('--out', default=str(HERE / 'otc-backlog.json'))
    a = ap.parse_args()
    d = parse(pathlib.Path(a.md).read_text(encoding='utf-8')); d['note'] = d['note'].replace('**', '').replace('---', '').strip()
    d['built'] = datetime.datetime.now().astimezone().isoformat(timespec='seconds')
    d['count'] = len(d['picks'])
    pathlib.Path(a.out).write_text(json.dumps(d, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
    print('wrote %s: %d picks, %d dropped' % (a.out, len(d['picks']), len(d['dropped'])))

if __name__ == '__main__': main()
