#!/usr/bin/env python3
"""Days of note for the Z93 Hot Sheet app -> /workspace/hot-sheet/days.json

Only NOTABLE observances get in (Truce: no obscure novelty days). The filter is an explicit allowlist below
(NOTABLE). Something is on it only if it is one of:
  - a US federal holiday (5 U.S.C. 6103, listed by OPM), or
  - a major UN / UN-agency international day (on the UN's official observances list), or
  - a widely recognized US national observance / awareness day (presidential proclamation or a long-running
    national campaign with real recognition), or a cultural day nearly everyone knows (Halloween, Valentine's...).
National Day Calendar's novelty days (National Pickle Day etc.) are deliberately NOT included.

Each run, for the window (default: 7 days back .. 21 days ahead):
  - picks the allowlisted days that fall on each date (fixed dates and rules like "3rd Sunday of November"),
  - cross-checks: UN days against https://www.un.org/en/observances/list-days-weeks, every day against the
    Wikipedia date page's "Holidays and observances" section, federal holidays by rule (OPM),
  - pulls "what it is" from the day's Wikipedia article summary (first sentence) and "why it matters" from the
    following sentence(s), so blurbs come from the source; `angle` is our on-air prompt (a question, not a fact).
Fail-soft: any network failure keeps the previous text from days.json; the file is always rewritten valid.
Usage: national_days.py [--from YYYY-MM-DD] [--days N]
"""
import datetime as dt, json, os, re, sys, tempfile, urllib.request, urllib.parse, html

OUT = "/workspace/hot-sheet/days.json"
UA = {"User-Agent": "z93-hot-sheet/1.0 (https://trucetime-alt.github.io/z93-hot-sheet/)"}
UN_URL = "https://www.un.org/en/observances/list-days-weeks"
OPM_URL = "https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/"

# rule: "MM-DD" | ("nth", month, weekday Mon=0, n)  n=-1 last | ("easter", offset) | ("after", other_key, days)
# kind: federal | un | us | culture
NOTABLE = [
 # --- January ---
 dict(key="newyear", name="New Year's Day", rule="01-01", kind="federal", wiki="New_Year's_Day", icon="🎆", angle="What's the one resolution you're actually keeping this year?"),
 dict(key="mlk", name="Martin Luther King Jr. Day", rule=("nth",1,0,3), kind="federal", wiki="Martin_Luther_King_Jr._Day", icon="✊", angle="It's a day of service: who's volunteering today?"),
 dict(key="holocaust", name="International Holocaust Remembrance Day", rule="01-27", kind="un", un="Holocaust", wiki="International_Holocaust_Remembrance_Day", icon="🕯️"),
 # --- February ---
 dict(key="groundhog", name="Groundhog Day", rule="02-02", kind="culture", wiki="Groundhog_Day", icon="🦫", angle="Six more weeks of winter up north either way. Who's believing the groundhog?"),
 dict(key="cancer", name="World Cancer Day", rule="02-04", kind="un", wiki="World_Cancer_Day", icon="🎗️"),
 dict(key="valentine", name="Valentine's Day", rule="02-14", kind="culture", wiki="Valentine's_Day", icon="❤️", angle="Best or worst Valentine's gift you've ever gotten?"),
 dict(key="presidents", name="Presidents' Day (Washington's Birthday)", rule=("nth",2,0,3), kind="federal", wiki="Presidents'_Day", icon="🇺🇸"),
 # --- March ---
 dict(key="iwd", name="International Women's Day", rule="03-08", kind="un", un="International Women", wiki="International_Women's_Day", icon="♀️", angle="Shout out a woman who made a difference in your life."),
 dict(key="pi", name="Pi Day", rule="03-14", kind="culture", wiki="Pi_Day", icon="🥧", angle="Pie or pi? What's your favorite pie?"),
 dict(key="stpat", name="St. Patrick's Day", rule="03-17", kind="culture", wiki="Saint_Patrick's_Day", icon="☘️", angle="Wearing green today, or living dangerously?"),
 dict(key="happiness", name="International Day of Happiness", rule="03-20", kind="un", un="Happiness", wiki="International_Day_of_Happiness", icon="😊", angle="What's one small thing that made you happy this week?"),
 dict(key="downsyndrome", name="World Down Syndrome Day", rule="03-21", kind="un", un="Down Syndrome", wiki="World_Down_Syndrome_Day", icon="🧦"),
 dict(key="water", name="World Water Day", rule="03-22", kind="un", un="World Water Day", wiki="World_Water_Day", icon="💧", angle="We live surrounded by the Great Lakes. Favorite lake up here?"),
 # --- April ---
 dict(key="aprilfools", name="April Fools' Day", rule="04-01", kind="culture", wiki="April_Fools'_Day", icon="🃏", angle="Best prank you ever pulled, or fell for?"),
 dict(key="autism", name="World Autism Awareness Day", rule="04-02", kind="un", un="Autism", wiki="World_Autism_Awareness_Day", icon="🧩"),
 dict(key="health", name="World Health Day", rule="04-07", kind="un", un="World Health Day", wiki="World_Health_Day", icon="🩺"),
 dict(key="earth", name="Earth Day", rule="04-22", kind="un", un="Mother Earth", wiki="Earth_Day", icon="🌎", angle="What's one green habit you actually stick to?"),
 dict(key="arbor", name="Arbor Day", rule=("nth",4,4,-1), kind="us", wiki="Arbor_Day", icon="🌳", angle="Planting anything this spring?"),
 dict(key="easter", name="Easter", rule=("easter",0), kind="culture", wiki="Easter", icon="🐣"),
 # --- May ---
 dict(key="cinco", name="Cinco de Mayo", rule="05-05", kind="culture", wiki="Cinco_de_Mayo", icon="🇲🇽"),
 dict(key="mothers", name="Mother's Day", rule=("nth",5,6,2), kind="us", wiki="Mother's_Day_(United_States)", icon="💐", angle="Shout out your mom: what's the best advice she ever gave you?"),
 dict(key="armedforces", name="Armed Forces Day", rule=("nth",5,5,3), kind="us", wiki="Armed_Forces_Day_(United_States)", icon="🎖️"),
 dict(key="memorial", name="Memorial Day", rule=("nth",5,0,-1), kind="federal", wiki="Memorial_Day", icon="🇺🇸"),
 dict(key="notobacco", name="World No Tobacco Day", rule="05-31", kind="un", wiki="World_No_Tobacco_Day", icon="🚭"),
 # --- June ---
 dict(key="environment", name="World Environment Day", rule="06-05", kind="un", un="World Environment Day", wiki="World_Environment_Day", icon="🌿"),
 dict(key="flag", name="Flag Day", rule="06-14", kind="us", wiki="Flag_Day_(United_States)", icon="🇺🇸"),
 dict(key="fathers", name="Father's Day", rule=("nth",6,6,3), kind="us", wiki="Father's_Day_(United_States)", icon="👔", angle="Best dad joke you've got. Go."),
 dict(key="juneteenth", name="Juneteenth", rule="06-19", kind="federal", wiki="Juneteenth", icon="✊🏿"),
 dict(key="refugee", name="World Refugee Day", rule="06-20", kind="un", un="Refugee", wiki="World_Refugee_Day", icon="🤝"),
 dict(key="yoga", name="International Day of Yoga", rule="06-21", kind="un", un="Yoga", wiki="International_Day_of_Yoga", icon="🧘"),
 # --- July / August ---
 dict(key="july4", name="Independence Day", rule="07-04", kind="federal", wiki="Independence_Day_(United_States)", icon="🎆", angle="Where's the best fireworks spot up north?"),
 dict(key="friendship", name="International Day of Friendship", rule="07-30", kind="un", un="Friendship", wiki="International_Friendship_Day", icon="🤝", angle="Tag the friend who's been there the longest."),
 dict(key="youth", name="International Youth Day", rule="08-12", kind="un", un="Youth Day", wiki="International_Youth_Day", icon="🧑"),
 dict(key="humanitarian", name="World Humanitarian Day", rule="08-19", kind="un", un="Humanitarian", wiki="World_Humanitarian_Day", icon="🕊️"),
 dict(key="womensequality", name="Women's Equality Day", rule="08-26", kind="us", wiki="Women's_Equality_Day", icon="🗳️"),
 # --- September ---
 dict(key="labor", name="Labor Day", rule=("nth",9,0,1), kind="federal", wiki="Labor_Day", icon="🛠️"),
 dict(key="grandparents", name="Grandparents' Day", rule=("after","labor",6), kind="us", wiki="Grandparents'_Day", icon="👵", angle="What's the best thing your grandparents taught you?"),
 dict(key="patriot", name="Patriot Day (9/11 remembrance)", rule="09-11", kind="us", wiki="Patriot_Day", icon="🇺🇸"),
 dict(key="constitution", name="Constitution Day", rule="09-17", kind="us", wiki="Constitution_Day_(United_States)", icon="📜"),
 dict(key="peace", name="International Day of Peace", rule="09-21", kind="un", un="International Day of Peace", wiki="International_Day_of_Peace", icon="☮️"),
 # --- October ---
 dict(key="olderpersons", name="International Day of Older Persons", rule="10-01", kind="un", un="Older Persons", wiki="International_Day_of_Older_Persons", icon="👴"),
 dict(key="columbus", name="Columbus Day / Indigenous Peoples' Day", rule=("nth",10,0,2), kind="federal", wiki="Columbus_Day", icon="🧭"),
 dict(key="mentalhealth", name="World Mental Health Day", rule="10-10", kind="un", wiki="World_Mental_Health_Day", icon="💚", angle="What do you do to reset on a rough day?"),
 dict(key="food", name="World Food Day", rule="10-16", kind="un", un="World Food Day", wiki="World_Food_Day", icon="🍎"),
 dict(key="unday", name="United Nations Day", rule="10-24", kind="un", un="United Nations Day", wiki="United_Nations_Day", icon="🇺🇳"),
 dict(key="halloween", name="Halloween", rule="10-31", kind="culture", wiki="Halloween", icon="🎃", angle="Full-size candy bar house: who's got one in your neighborhood?"),
 # --- November ---
 dict(key="election", name="Election Day", rule=("after","nov1stmon",1), kind="us", wiki="Election_Day_(United_States)", icon="🗳️", even_years=True),
 dict(key="veterans", name="Veterans Day", rule="11-11", kind="federal", wiki="Veterans_Day", icon="🎖️", angle="Shout out a veteran in your family."),
 dict(key="diabetes", name="World Diabetes Day", rule="11-14", kind="un", un="World Diabetes Day", wiki="World_Diabetes_Day", icon="🩸"),
 dict(key="recycles", name="America Recycles Day", rule="11-15", kind="us", wiki="America_Recycles_Day", icon="♻️", angle="What's the weirdest thing you've seen in a recycling bin?"),
 dict(key="roadvictims", name="World Day of Remembrance for Road Traffic Victims", rule=("nth",11,6,3), kind="un", un="Road Traffic Victims", wiki="World_Day_of_Remembrance_for_Road_Traffic_Victims", icon="🕯️", angle="A reminder to slow down on slick roads and drive sober."),
 dict(key="tolerance", name="International Day for Tolerance", rule="11-16", kind="un", un="Tolerance", wiki="International_Day_for_Tolerance", icon="🤝"),
 dict(key="smokeout", name="Great American Smokeout", rule=("nth",11,3,3), kind="us", wiki="Great_American_Smokeout", icon="🚭", angle="Quit smoking? How'd you do it?"),
 dict(key="toilet", name="World Toilet Day", rule="11-19", kind="un", un="World Toilet Day", wiki="World_Toilet_Day", icon="🚽", angle="Worst bathroom you've ever had to use on a road trip?"),
 dict(key="mensday", name="International Men's Day", rule="11-19", kind="culture", wiki="International_Men's_Day", icon="👨"),
 dict(key="children", name="World Children's Day", rule="11-20", kind="un", un="Children", wiki="Universal_Children's_Day", icon="🧒", angle="What did you want to be when you grew up?"),
 dict(key="tdor", name="Transgender Day of Remembrance", rule="11-20", kind="us", wiki="Transgender_Day_of_Remembrance", icon="🕯️"),
 dict(key="tv", name="World Television Day", rule="11-21", kind="un", un="World Television Day", wiki="World_Television_Day", icon="📺", angle="What's the show you'd binge again right now?"),
 dict(key="evaw", name="International Day for the Elimination of Violence against Women", rule="11-25", kind="un", un="Violence against Women", wiki="International_Day_for_the_Elimination_of_Violence_against_Women", icon="🧡"),
 dict(key="thanksgiving", name="Thanksgiving", rule=("nth",11,3,4), kind="federal", wiki="Thanksgiving_(United_States)", icon="🦃", angle="What's the one side dish that has to be on the table?"),
 dict(key="nativeheritage", name="Native American Heritage Day", rule=("after","thanksgiving",1), kind="us", wiki="Native_American_Heritage_Day", icon="🪶"),
 dict(key="givingtuesday", name="Giving Tuesday", rule=("after","thanksgiving",5), kind="us", wiki="Giving_Tuesday", icon="🎁", angle="What local cause are you giving to this year?"),
 # --- December ---
 dict(key="aids", name="World AIDS Day", rule="12-01", kind="un", un="World AIDS Day", wiki="World_AIDS_Day", icon="🎗️"),
 dict(key="disabilities", name="International Day of Persons with Disabilities", rule="12-03", kind="un", un="Persons with Disabilities", wiki="International_Day_of_Persons_with_Disabilities", icon="♿"),
 dict(key="volunteer", name="International Volunteer Day", rule="12-05", kind="un", un="Volunteer", wiki="International_Volunteer_Day", icon="🙋", angle="Who's a volunteer that keeps our town running?"),
 dict(key="pearlharbor", name="National Pearl Harbor Remembrance Day", rule="12-07", kind="us", wiki="National_Pearl_Harbor_Remembrance_Day", icon="⚓"),
 dict(key="humanrights", name="Human Rights Day", rule="12-10", kind="un", un="Human Rights Day", wiki="Human_Rights_Day", icon="🕊️"),
 dict(key="xmaseve", name="Christmas Eve", rule="12-24", kind="culture", wiki="Christmas_Eve", icon="🎄"),
 dict(key="christmas", name="Christmas Day", rule="12-25", kind="federal", wiki="Christmas", icon="🎄", angle="Real tree or fake tree?"),
 dict(key="kwanzaa", name="Kwanzaa begins", rule="12-26", kind="culture", wiki="Kwanzaa", icon="🕯️"),
 dict(key="nye", name="New Year's Eve", rule="12-31", kind="culture", wiki="New_Year's_Eve", icon="🥂", angle="Staying up till midnight, or asleep by ten?"),
]
KIND_LABEL = {"federal": "Federal holiday", "un": "UN international day", "us": "US observance", "culture": "Widely celebrated"}

def easter(y):
    a=y%19; b=y//100; c=y%100; d=b//4; e=b%4; f=(b+8)//25; g=(b-f+1)//3; h=(19*a+b-d-g+15)%30
    i=c//4; k=c%4; l=(32+2*e+2*i-h-k)%7; m=(a+11*h+22*l)//451; mo=(h+l-7*m+114)//31; da=((h+l-7*m+114)%31)+1
    return dt.date(y,mo,da)
def nth(y, month, wd, n):
    if n > 0:
        d=dt.date(y,month,1); d+=dt.timedelta((wd-d.weekday())%7); return d+dt.timedelta(7*(n-1))
    nxt = dt.date(y+1,1,1) if month==12 else dt.date(y,month+1,1)
    d = nxt-dt.timedelta(1); return d-dt.timedelta((d.weekday()-wd)%7)
def date_of(item, y, byk):
    r=item["rule"]
    if isinstance(r,str): return dt.date(y,int(r[:2]),int(r[3:]))
    if r[0]=="nth": return nth(y,r[1],r[2],r[3])
    if r[0]=="easter": return easter(y)+dt.timedelta(r[1])
    if r[0]=="after":
        base = nth(y,11,0,1) if r[1]=="nov1stmon" else date_of(byk[r[1]],y,byk)
        return base+dt.timedelta(r[2])
def get(url, as_json=True, timeout=15):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        b=r.read().decode("utf-8","replace")
    return json.loads(b) if as_json else b
def sentences(t):
    return [s.strip() for s in re.split(r'(?<=[.!?])\s+(?=[A-Z0-9"“])', t or "") if s.strip()]

def main():
    args=sys.argv[1:]; start=dt.date.today()-dt.timedelta(7); span=29
    if "--from" in args: start=dt.date.fromisoformat(args[args.index("--from")+1])
    if "--days" in args: span=int(args[args.index("--days")+1])
    try: old=json.load(open(OUT))
    except Exception: old={"dates":{}, "info":{}}
    info=old.get("info",{}); dates=old.get("dates",{})
    byk={i["key"]:i for i in NOTABLE}
    try: un_page=html.unescape(get(UN_URL, as_json=False)); un_ok=True
    except Exception as e: un_page=""; un_ok=False; print("WARN UN list unreachable:", e, file=sys.stderr)
    wiki_day_cache={}
    def wiki_day(d):  # linked titles in Wikipedia's "<Month> <day>" Holidays and observances section
        k=d.strftime("%B_")+str(d.day)
        if k in wiki_day_cache: return wiki_day_cache[k]
        try:
            secs=get(f"https://en.wikipedia.org/w/api.php?action=parse&page={k}&prop=sections&format=json")["parse"]["sections"]
            idx=next(s["index"] for s in secs if s["line"].lower().startswith("holidays"))
            wt=get(f"https://en.wikipedia.org/w/api.php?action=parse&page={k}&prop=wikitext&section={idx}&format=json")["parse"]["wikitext"]["*"]
            links={l.split("|")[0].strip().replace(" ","_").lower() for l in re.findall(r"\[\[([^\]]+)\]\]", wt)}
        except Exception as e:
            print("WARN wikipedia date page", k, e, file=sys.stderr); links=None
        wiki_day_cache[k]=links; return links
    def summary(item):
        cur=info.get(item["key"],{})
        try:
            s=get("https://en.wikipedia.org/api/rest_v1/page/summary/"+urllib.parse.quote(item["wiki"],safe=""))
            sents=sentences(s.get("extract",""))
            more=[x for x in sents[1:] if not (len(x)<70 and re.search(r"\b(observed|held|celebrated|takes place)\b.*\b(on|in)\b", x))]
            cur={"what": sents[0] if sents else "", "why": " ".join(more[:2]),
                 "source": s.get("content_urls",{}).get("desktop",{}).get("page") or "https://en.wikipedia.org/wiki/"+item["wiki"],
                 "fetched": dt.date.today().isoformat()}
        except Exception as e:
            print("WARN summary", item["wiki"], e, file=sys.stderr)
            cur.setdefault("source","https://en.wikipedia.org/wiki/"+item["wiki"])
        info[item["key"]]=cur; return cur
    need=set()
    for n in range(span):
        d=start+dt.timedelta(n); ds=d.isoformat(); out=[]
        for it in NOTABLE:
            if it.get("even_years") and d.year%2: continue
            if date_of(it,d.year,byk)!=d: continue
            need.add(it["key"])
            checks={}
            if it["kind"]=="federal": checks["opm"]=True
            if it["kind"]=="un" and it.get("un") and un_ok: checks["un"]= it["un"].lower() in un_page.lower()
            wl=wiki_day(d)
            if wl is not None: checks["wikipedia_date_page"]= it["wiki"].lower() in wl or any(it["wiki"].lower().split("_(")[0] in x for x in wl)
            e={"key":it["key"],"name":it["name"],"icon":it.get("icon",""),"kind":KIND_LABEL[it["kind"]],"checks":checks}
            if it.get("angle"): e["angle"]=it["angle"]
            if it["kind"]=="un": e["un_list"]=UN_URL
            if it["kind"]=="federal": e["opm"]=OPM_URL
            out.append(e)
        dates[ds]=out
    for k in need: summary(byk[k])
    # keep a rolling window: drop dates older than 30 days
    cutoff=(dt.date.today()-dt.timedelta(30)).isoformat()
    dates={k:v for k,v in sorted(dates.items()) if k>=cutoff}
    data={"generated": dt.datetime.now().astimezone().isoformat(timespec="minutes"),
          "rule":"Notable only: US federal holidays, major UN international days, and widely recognized US/cultural observances (curated allowlist in tools/national_days.py). No novelty days.",
          "sources":{"un":UN_URL,"federal":OPM_URL,"blurbs":"Wikipedia article summaries","cross_check":"Wikipedia date pages, Holidays and observances"},
          "dates":dates, "info":{k:v for k,v in info.items() if any(k==e["key"] for l in dates.values() for e in l)}}
    blob=json.dumps(data, ensure_ascii=False, indent=1); json.loads(blob)
    fd,tmp=tempfile.mkstemp(dir=os.path.dirname(OUT), suffix=".tmp")
    with os.fdopen(fd,"w") as f: f.write(blob)
    os.chmod(tmp,0o644); os.replace(tmp,OUT)
    print(f"days.json: {len(dates)} dates, {sum(len(v) for v in dates.values())} entries")
    for k in sorted(dates):
        if start.isoformat()<=k<(start+dt.timedelta(span)).isoformat() and dates[k]:
            print(" ", k, " | ".join(f'{e["name"]} {e["checks"]}' for e in dates[k]))
if __name__=="__main__":
    try: main()
    except Exception as e:
        print("national_days.py failed, keeping existing days.json:", e, file=sys.stderr); sys.exit(0)
