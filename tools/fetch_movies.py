#!/usr/bin/env python3
"""movies.json = last completed weekend's domestic box office (top 5 + new releases).
Source: The Numbers weekend chart (https://www.the-numbers.com/box-office-chart/weekend/YYYY/MM/DD).
Fail-soft: if the chart can't be fetched or parsed, the existing movies.json is left alone (exit 0, WARN on stderr).
Never invents numbers: every figure is copied from the chart page.
  fetch_movies.py [--out PATH] [--date YYYY-MM-DD (today, ET)] [--force] [--dry-run] [--html FILE]"""
import argparse, datetime as dt, html as H, json, math, os, re, sys, urllib.request
from zoneinfo import ZoneInfo
ap=argparse.ArgumentParser()
ap.add_argument('--out', default='/workspace/hot-sheet/movies.json')
ap.add_argument('--date'); ap.add_argument('--force', action='store_true'); ap.add_argument('--dry-run', action='store_true')
ap.add_argument('--html', help='parse a saved chart page instead of fetching (tests)')
a=ap.parse_args()
today=dt.date.fromisoformat(a.date) if a.date else dt.datetime.now(ZoneInfo('America/New_York')).date()
# last weekend whose Sunday is on or before today (Sunday itself counts: The Numbers posts Sunday estimates)
sun=today-dt.timedelta(days=(today.weekday()+1)%7)
fri=sun-dt.timedelta(days=2)
def warn(m): print('WARN fetch_movies: '+m, file=sys.stderr)
cur={}
try: cur=json.load(open(a.out))
except Exception: pass
def keep_newest(reason):
    """Fetch/parse failed: never regress. Keep the newest weekend we have and say how old it is."""
    warn(reason+'; keeping existing movies.json (weekend %s)'%(cur.get('weekend') or '?'))
    if cur.get('top5') and not a.dry_run:
        behind = (cur.get('weekend') or '') < fri.isoformat()
        cur['stale']=behind
        cur['expectedWeekend']=fri.isoformat()
        cur['lastCheck']=today.isoformat()
        if behind: cur['staleNote']='Newest chart we have is %s; the %s weekend chart was not available yet.'%(cur.get('weekendLabel') or cur.get('weekend'), fri.isoformat())
        else: cur.pop('staleNote', None)
        tmp=a.out+'.tmp'; json.dump(cur, open(tmp,'w'), indent=1, ensure_ascii=False); os.replace(tmp, a.out)
    sys.exit(0)
if (cur.get('weekend') or '') > fri.isoformat() and not a.force:
    print('movies.json already has a newer weekend', cur.get('weekend')); sys.exit(0)
# same weekend already in hand: re-read only through Monday (Sunday estimates -> Monday actuals), then no-op
if not a.force and cur.get('weekend')==fri.isoformat() and (cur.get('top5') or []) and (cur.get('fetched') or '') > (sun+dt.timedelta(days=1)).isoformat():
    print('movies.json already has weekend', fri); sys.exit(0)
url='https://www.the-numbers.com/box-office-chart/weekend/%d/%02d/%02d'%(fri.year,fri.month,fri.day)
try:
    if a.html: page=open(a.html,encoding='utf-8',errors='ignore').read()
    else:
        req=urllib.request.Request(url, headers={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'})
        page=urllib.request.urlopen(req, timeout=30).read().decode('utf-8','ignore')
except Exception as e:
    keep_newest('fetch failed (%s)'%type(e).__name__)
hd=re.search(r'Weekend Domestic Box Office\s+([A-Z][a-z]+ \d{1,2}, \d{4})', page)
if not hd or dt.datetime.strptime(hd.group(1), '%B %d, %Y').date()!=fri:
    keep_newest('chart page is not for weekend %s'%fri)
rows=[]
for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', page, re.S):
    tds=[H.unescape(re.sub(r'<[^>]+>','',td)).strip() for td in re.findall(r'<td[^>]*>(.*?)</td>', tr, re.S)]
    if len(tds)<9 or not re.match(r'^\$[\d,]+$', tds[3] or ''): continue
    # Rank | Prev | Title | Gross | Change | Theaters | Theater change | Average | Total | Days
    money=[i for i,t in enumerate(tds) if re.match(r'^\$[\d,]+$', t)]
    ints=lambda s: int(re.sub(r'[^\d]','',s)) if re.search(r'\d',s or '') else None
    prev=tds[1].strip('()')
    chg=tds[4] if re.match(r'^[+-]\d+%$', tds[4]) else ''
    days=ints(tds[-1])
    th=ints(tds[5]) if not chg else ints(tds[5])
    rows.append({'rank':ints(tds[0]) if tds[0].strip().isdigit() else None, 'title':tds[2], 'gross':tds[3],
                 'change':'new' if prev=='new' else chg, 'new':prev=='new', 'theaters':th,
                 'total':tds[money[2]] if len(money)>2 else (tds[money[-1]] if len(money)>1 else ''),
                 'days':days, 'weeks':math.ceil(days/7) if days else None,
                 'prevRank':(int(prev) if prev.isdigit() else None), 'perTheater':tds[money[1]] if len(money)>2 else ''})
if len(rows)<5:
    keep_newest('could not parse 5 chart rows (got %d)'%len(rows))
def extra(r):
    # new fields only (The Numbers columns): previous rank, per-theater average, running domestic total, days in release
    return {'prevRank':r['prevRank'], 'perTheater':r['perTheater'], 'totalGross':r['total'], 'days':r['days']}
top5=[]
for i,r in enumerate(rows[:5]):
    o={'rank':r['rank'] or i+1, 'title':r['title'], 'gross':r['gross'], 'change':r['change'] or '', 'weeks':r['weeks'], 'theaters':r['theaters'], 'total':r['total'], 'distributor':'', **extra(r)}
    if r['new']: o['new']=True
    top5.append(o)
newr=[{'title':r['title'],'gross':r['gross'],'theaters':r['theaters'],'total':r['total'],'distributor':'', **extra(r)} for r in rows if r['new']][:5]
lab=fri.strftime('%B ')+str(fri.day)+('–'+str(sun.day) if sun.month==fri.month else '–'+sun.strftime('%B ')+str(sun.day))+', '+str(sun.year)
doc={'version':1, 'weekend':fri.isoformat(), 'weekendEnd':sun.isoformat(), 'weekendLabel':lab,
     'source':'The Numbers', 'sourceUrl':url, 'chart':'Weekend Domestic Box Office · '+hd.group(1),
     'fetched':today.isoformat(), 'note':'Domestic three-day weekend grosses (Sunday estimates until actuals post). Confirm before you go on air.',
     'top5':top5, 'newReleases':newr, 'stale':False,
     'top10':[{'rank':r['rank'] or i+1,'title':r['title'],'gross':r['gross'],'change':r['change'] or '','weeks':r['weeks'],'theaters':r['theaters'],'total':r['total'],**extra(r),**({'new':True} if r['new'] else {})} for i,r in enumerate(rows[:10])]}
if a.dry_run: print(json.dumps(doc, indent=1, ensure_ascii=False)); sys.exit(0)
tmp=a.out+'.tmp'; json.dump(doc, open(tmp,'w'), indent=1, ensure_ascii=False); os.replace(tmp, a.out)
print('movies.json ->', fri, 'top:', top5[0]['title'], top5[0]['gross'])
