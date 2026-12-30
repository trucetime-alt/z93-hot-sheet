#!/usr/bin/env python3
"""Checks the audience rules on real headlines (Dec 30 2026 and nearby). Run after editing stations/*-audience.json."""
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import audience as au
import curate_ticker as ct

Z = au.load("z93")
CASES = [  # scope, headline, expected drop, expected sign of the points
    ("local", "Two charged with CSC following child abuse investigation in Grand Traverse County", "always", -1),
    ("local", "Two people arrested and drugs seized during Mancelona search warrant execution", "picks", -1),
    ("local", "Man, 69, found dead after Northern Michigan house fire", "picks", -1),
    ("local", "No. 2 Badgers fall to Northern Michigan 2-1", "always", -1),
    ("local", "Inland Lakes Girls JV Basketball @ Mancelona", "all", -1),
    ("local", "Mancelona vs Bellaire Girls Basketball - Jan 20, 2027", "all", -1),
    ("local", "Visiting Angels Opens New Home Care Office in Petoskey", "picks", -1),
    ("local", "Crawford County deputies help deliver baby on side of road", "", 1),
    ("local", "Cheboygan Salvation Army finds gold bar worth $3,550 in red kettle", "", 1),
    ("local", "Delta adds Traverse City flights to Detroit, Atlanta in 2027", "", 1),
    ("local", "Bellaire DDA launches first New Year\u2019s Eve celebration with LED-lit duck drop", "", 1),
    ("local", "Kingsley boys basketball beats Kalkaska 61-48", "", 0),
    ("local", "Traverse City snow removal: what to know before the storm", "", 0),
    ("local", "Amber Alert issued for Grand Traverse County girl, suspect charged before", "", 0),
    ("local", "David O'Neal Bowen", "always", -1),
    ("local", "Winter Storm Warning", "", 0),
    ("national", "Clint Eastwood Brings Reno to Screen in Pink Cadillac", "all", -1),
    ("national", "Will the New York Jets be able to hold onto Kingsley Enagbare in the NFL offseason?", "all", -1),
    ("national", "Cadillac Mayor David Powell reflects on a tumultuous first year", "", 0),
    ("national", "Rubio Spoke on Phone to Castro\u2019s Grandson After U.S. Attack on Cuba", "picks", -1),
    ("national", "The 10 wildest TSA finds of 2026", "", 1),
    ("national", "\"You milk them like cows,\" Gucci parent CEO says of big spenders", "", 0),
    ("national", "Chinese Intelligence Used WilmerHale Lawyer to Target U.S. Diplomats With Sex", "picks", -1),
    ("music", "Taylor Swift's Falcon 7X N3200X lands in Newark after 931 nm flight from Kansas City", "all", -1),
    ("music", "Nicki Minaj: Former Lawyers Withdraw $295K Lawsuit", "always", -1),
    ("music", "Olivia Rodrigo announces tour dates", "", 0),
    ("gossip", "Zach Bryan Expecting First Baby with Wife Samantha", "", 1),
]
bad = 0


def check(name, ok, got=""):
    global bad
    if not ok:
        bad += 1
        print(f"FAIL {name}: {got}")


check("both files load", len(Z.get("rules") or []) >= 30, len(Z.get("rules") or []))
for scope, title, drop, sign in CASES:
    p, why, d = au.fit(Z, title, "", scope)
    check(title, d == drop and (p > 0) - (p < 0) == sign, (p, why, d))
check("no file means no rules", au.load("nope") == {} and au.fit({}, "Man charged with murder") == (0.0, [], ""))

now = datetime.now(timezone.utc)
item = lambda t, src="UpNorthLive", h=1: {"title": t, "link": "https://x.test/" + t[:9], "at": now - timedelta(hours=h), "src": src, "desc": ""}
rows = [item(c[1]) for c in CASES if c[0] == "local"]
cl = ct.cluster_items(rows, now, 24, 36)
before = [dict(c) for c in cl]
plain = ct.pack(cl, "local", now, 12)
picks, more, pool = ct.pack(cl, "local", now, 12, Z)
names = lambda L: [c["title"] for c in L]
check("stories left untouched for the other station", cl == before)
check("no rules, nothing dropped", len(sum(plain, [])) == len(cl), len(sum(plain, [])))
check("no crime in the picks", not any("arrested" in t or "CSC" in t for t in names(picks)), names(picks))
check("crime still listed", any("Mancelona search warrant" in t for t in names(more)), names(more))
check("a story in our area leads", any("red kettle" in t for t in names(picks)[:4]), names(picks)[:4])
# a crime story every outlet is running is news the hosts must see; a sex-crime story still isn't a pick
big = [item("Shooting at Traverse City Meijer, suspect arrested", s) for s in ("UpNorthLive", "9&10", "MLive", "IPR")]
csc = [item("Traverse City coach charged with CSC", s) for s in ("UpNorthLive", "9&10", "MLive", "IPR")]
picks, more, _ = ct.pack(ct.cluster_items(big + csc, now, 24, 36), "local", now, 12, Z)
check("big emergency still a pick", names(picks) == ["Shooting at Traverse City Meijer, suspect arrested"], names(picks))
one = ct.pack(ct.cluster_items([item("Shooting reported near downtown Kalkaska")], now, 24, 36), "local", now, 12, Z)
doc = {"local": {"picks": [ct.item_out(c, "loc") for c in one[0]], "more": [ct.item_out(c, "loc") for c in one[1]]}}
check("fresh emergency reaches the banner", len(ct.build_breaking(doc, now)["items"]) == 1 and not one[0])

G = {"giveaways": [
    {"name": "Sugar Ray Ticket Giveaway", "short": "Sugar Ray", "start": "2026-12-15", "end": "2026-12-18", "event": "2027-07-05", "active": True},
    {"name": "Jonas Brothers Ticket Giveaway", "short": "Jonas Brothers", "start": "2026-11-30", "end": "2026-12-04", "event": "2026-12-15", "active": True, "archived": True},
    {"name": "Secret Santa", "short": "Secret Santa", "start": "2026-11-30", "end": "2026-12-09", "active": True}]}
check("ticket acts", au.contest_acts(G, date(2026, 12, 30)) == ["Sugar Ray"] and au.contest_acts(G, date(2027, 7, 6)) == [])
print("audience rules:", "FAILED" if bad else "all checks passed")
sys.exit(1 if bad else 0)
