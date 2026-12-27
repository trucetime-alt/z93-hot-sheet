#!/usr/bin/env python3
"""Add/refresh the top-level "weather" bar object in a Hot Sheet JSON, atomically.
Usage: add_weather.py YYYY-MM-DD ["verified traffic note"]   (writes dated file + latest-hot-sheet.json)
App reads weather.temp/cond/advisory/traffic (strings). Extra fields are for producers.
weather.week = [{day, date, high, low, short, icon, pop}] (7-day rundown from the NWS gridpoint forecast,
day/night periods paired; icon is one of sunny/partly/cloudy/rain/snow/mix/storm/wind/fog/clear-night).
HS_DRY_RUN=1 prints the weather object without writing any file."""
import json, sys, os, re, tempfile, urllib.request, datetime
UA = {"User-Agent": "z93hotsheet (WJZQ Morning Rush)"}
def get(u):
    return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=20))
day = sys.argv[1] if len(sys.argv) > 1 else datetime.date.today().isoformat()
base = "/workspace/hot-sheet"
src = f"{base}/{day}-hot-sheet.json"
obs_u = "https://api.weather.gov/stations/KTVC/observations/latest"
fc_u = "https://api.weather.gov/gridpoints/APX/{x},{y}/forecast"
al_u = "https://api.weather.gov/alerts/active?zone=MIZ026"
pt = get("https://api.weather.gov/points/44.7417,-85.5824")["properties"]
fc_u = pt["forecast"]
obs = get(obs_u)["properties"]
c = obs["temperature"]["value"]
temp = f"{round(c*9/5+32)}°" if c is not None else ""
periods = get(fc_u)["properties"]["periods"]
cond = obs.get("textDescription") or periods[0]["shortForecast"]
hi = next((p["temperature"] for p in periods if p["isDaytime"]), None)
lo = next((p["temperature"] for p in periods if not p["isDaytime"]), None)
alerts = [f["properties"] for f in get(al_u)["features"]]
if alerts:
    a = alerts[0]
    end = a.get("ends") or a.get("expires")
    t = datetime.datetime.fromisoformat(end)
    until = t.strftime("%a %-I%p").replace("AM","am").replace("PM","pm")
    advisory = f"{a['event']} until {until}"
    adv_detail = {"active": True, "headline": a["headline"], "areas": a["areaDesc"], "until": end}
    traffic = "Advisory in effect, leave extra time"
else:
    advisory = "No advisories"
    adv_detail = {"active": False}
    traffic = "Roads not checked"
# Pass a verified roads note as argv[2]. No note means nobody checked, so never claim the roads are clear.
if len(sys.argv) > 2 and sys.argv[2].strip():
    traffic = sys.argv[2].strip()[:80]
def icon_for(text, daytime=True):
    t = (text or "").lower()
    if re.search(r"thunder|t-storm|tstorm", t): return "storm"
    if re.search(r"snow|flurr|blizzard", t) and re.search(r"rain|sleet|freezing|drizzle", t): return "mix"
    if re.search(r"sleet|freezing|ice pellets|wintry", t): return "mix"
    if re.search(r"snow|flurr|blizzard", t): return "snow"
    if re.search(r"rain|shower|drizzle", t): return "rain"
    if re.search(r"fog|haze|smoke|mist", t): return "fog"
    if re.search(r"wind|breezy|blustery|gust", t): return "wind"
    if re.search(r"mostly cloudy|overcast|^cloudy|\bcloudy$", t) and "partly" not in t: return "cloudy"
    if re.search(r"mostly sunny|mostly clear", t): return "sunny" if daytime else "clear-night"
    if re.search(r"partly|few clouds", t): return "partly"
    if re.search(r"sunny|clear|fair", t): return "sunny" if daytime else "clear-night"
    return "cloudy" if "cloud" in t else ("sunny" if daytime else "clear-night")
def short_day(name, start):
    n = name.lower()
    if n in ("today", "this afternoon", "this morning"): return "Today"
    if n in ("tonight", "overnight", "this evening"): return "Tonight"
    return datetime.datetime.fromisoformat(start).strftime("%a")
week = []
i = 0
while i < len(periods) and len(week) < 7:
    p = periods[i]
    pop = (p.get("probabilityOfPrecipitation") or {}).get("value")
    if p["isDaytime"]:
        n = periods[i + 1] if i + 1 < len(periods) and not periods[i + 1]["isDaytime"] else None
        week.append({"day": short_day(p["name"], p["startTime"]), "date": p["startTime"][:10],
                     "high": p["temperature"], "low": n["temperature"] if n else None,
                     "short": p["shortForecast"], "icon": icon_for(p["shortForecast"], True), "pop": pop})
        i += 2 if n else 1
    else:  # forecast starts at night (evening run): low only
        week.append({"day": short_day(p["name"], p["startTime"]), "date": p["startTime"][:10],
                     "high": None, "low": p["temperature"], "short": p["shortForecast"],
                     "icon": icon_for(p["shortForecast"], False), "pop": pop})
        i += 1
weather = {
    "temp": temp, "cond": cond, "advisory": advisory, "traffic": traffic,
    "high": f"{hi}°" if hi is not None else "", "low": f"{lo}°" if lo is not None else "",
    "tonight": next((p["shortForecast"] for p in periods if not p["isDaytime"]), ""),
    "updated": datetime.datetime.now().astimezone().isoformat(timespec="minutes"),
    "source": [obs_u, fc_u, al_u], "advisory_detail": adv_detail,
    "today": next((p["shortForecast"] for p in periods if p["isDaytime"]), ""),
    "icon": icon_for(cond, True), "week": week,
}
if os.environ.get("HS_DRY_RUN"):
    print(json.dumps(weather, ensure_ascii=False, indent=2)); sys.exit(0)
data = json.load(open(src))
out = {"weather": weather}
out.update({k: v for k, v in data.items() if k != "weather"})
# scannable check: buzz/national stories must be separated by a blank line
for k in ("buzz", "national"):
    c_ = out.get(k, {}).get("content", "")
    if c_ and c_.count("<br><br>") + c_.count("\n\n") < 2:
        sys.exit(f"FAIL: {k} stories run together (no blank lines)")
blob = json.dumps(out, ensure_ascii=False, indent=2)
json.loads(blob)
for dst in (src, f"{base}/latest-hot-sheet.json"):
    fd, tmp = tempfile.mkstemp(dir=base, suffix=".tmp")
    with os.fdopen(fd, "w") as f: f.write(blob)
    json.load(open(tmp))
    os.replace(tmp, dst)
with open("/workspace/ops/status/hot-sheet.md", "a") as f:
    f.write(f"\n- {weather['updated']} hot-sheet JSON {day}: weather bar {temp} {cond} | {advisory} | {traffic}; wrote {src} + latest-hot-sheet.json\n")
print(json.dumps(weather, ensure_ascii=False, indent=2))
