#!/usr/bin/env python3
"""Drop entries dated before today (America/New_York) from events.json and guests.json.
An entry is past when its last day (endDate / end / dateEnd, else date) is before today. Entries with no
date are kept. Fail-soft: a file that can't be read is left alone. Usage: prune_past.py [--src DIR] [--date YYYY-MM-DD]"""
import argparse, datetime as dt, json, os, re, sys
from zoneinfo import ZoneInfo
ap = argparse.ArgumentParser()
ap.add_argument('--src', default='/workspace/hot-sheet'); ap.add_argument('--date'); ap.add_argument('--dry-run', action='store_true')
a = ap.parse_args()
today = (a.date or dt.datetime.now(ZoneInfo('America/New_York')).date().isoformat())
DATE = re.compile(r'^\d{4}-\d{2}-\d{2}')
def last_day(e):
    for k in ('endDate', 'dateEnd', 'end', 'date'):
        v = str(e.get(k) or '')
        if DATE.match(v): return v[:10]
    return ''
for name, key in (('events.json', 'events'), ('guests.json', 'guests')):
    p = os.path.join(a.src, name)
    try: doc = json.load(open(p))
    except Exception as e:
        print(f'WARN prune_past: {name} unreadable ({type(e).__name__}); left alone', file=sys.stderr); continue
    rows = doc.get(key)
    if not isinstance(rows, list): continue
    keep = [e for e in rows if not isinstance(e, dict) or not last_day(e) or last_day(e) >= today]
    dropped = len(rows) - len(keep)
    print(f'{name}: kept {len(keep)}, dropped {dropped} past (before {today})')
    if dropped and not a.dry_run:
        doc[key] = keep
        tmp = p + '.tmp'; json.dump(doc, open(tmp, 'w'), indent=1, ensure_ascii=False); os.replace(tmp, p)
