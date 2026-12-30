#!/usr/bin/env python3
"""Checks for tools/article_text.py. No network: pages and lookups are made up here."""
import sys
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import article_text as a

P1 = "Crews pulled a man from a pond in Benzie County on Tuesday morning, and deputies say he is expected to be fine."
P2 = "The sheriff's office said two neighbors heard him shouting and called 911, then threw him a rope while they waited for help."
P3 = "He was taken to Munson Medical Center in Traverse City, where he was being treated for the cold on Tuesday night."
PAGE = f"<html><nav><p>Subscribe to our newsletter for more stories like this one every single day.</p></nav><article><p>By Jane Doe</p><p>{P1}</p><figure><p>A photo of the pond taken by somebody on Tuesday morning in the county.</p></figure><p>{P2}</p><p>{P1}</p><p>{P3}</p></article></html>"
OUT = {"CNN", "MLive", "CBS News", "The Hill"}

def eq(got, want, what):
    if got != want:
        sys.exit(f"FAIL {what}\n  got  {got!r}\n  want {want!r}")

eq(a.opening(PAGE), f"{P1} {P2} {P3}", "opening paragraphs, word for word, once each, no byline, caption or signup")
eq(a.opening("<p>" + "</p><p>".join([P1] * 1 + [f"Sentence number {i} has quite a few ordinary words in it for the count." for i in range(40)]) + "</p>").endswith("."), True, "ends on a sentence")
eq(a.words(a.opening("<p>" + "</p><p>".join(f"Sentence number {i} has quite a few ordinary words in it for the count." for i in range(40)) + "</p>")) <= a.WORDS, True, "kept short")
eq(a.opening("<html><script>var a=function(){}</script><p>Hi</p></html>"), "", "a page with no story")
eq(a.without_headline_list("Storm hits town CNN Big storm hits MLive", OUT), "", "a list of headlines")
eq(a.without_headline_list(f"Storm hits town CNN {P1}", OUT), P1, "a real sentence after a list")
for t in ("She told CBS News She would run again in the fall.", "The storm hit on Monday, CNN reported.", P1):
    eq(a.without_headline_list(t, OUT), t, "ordinary text")
eq(a.same_headline("Man, 69, dies in house fire near Petoskey", "Man, 69, dies in house fire near Petoskey, police say"), True, "small edit")
eq(a.same_headline("Two hurt in crash on US-31 near Acme", "Two hurt in crash on M-72 near Kalkaska"), False, "another crash")
eq(a.same_headline("Lions beat Bears 24-17 on Sunday", "Lions beat Bears 31-10 on Sunday"), False, "another game")
eq(a.same_story("Dua Lipa in Talks to Headline 2027 Copacabana Beach Concert in Brazil", "Dua Lipa in talks for historic Copacabana Beach concert in 2027"), True, "same story, another outlet")
eq(a.same_story("Jelly Roll Jokes About What Got Him Back in the Gym", "Jelly Roll hits the boxing ring after regaining weight"), False, "same person, another story")
eq(a.same_story("Detroit Lions beat Chicago Bears 24-17 on Sunday night", "Detroit Lions beat Chicago Bears 31-10 on Sunday night"), False, "same teams, another game")
eq(a.unclip("One whole sentence that has more than enough words in it to stand alone on the page for the host to read. And then it ..."),
   "One whole sentence that has more than enough words in it to stand alone on the page for the host to read.", "cut-off blurb")

G = "https://news.google.com/articles/"
def fake_get(url, timeout=8):
    if "down.example" in url:
        raise OSError("blocked")
    return PAGE.encode()
a.get = fake_get
a.lookup = lambda title, now: {"link": "https://ok.example/found", "t": "Short blurb."} if "Found" in title else None
mk = lambda t, link, d="": {"title": t, "link": link, "source": "MLive", "sources": ["MLive"], "desc": d}
doc = {"local": {"picks": [mk("Direct", "https://ok.example/1", "One line."), mk("Down", "https://down.example/1", P1)],
                 "more": [mk("Lost", G + "x", "Lost MLive"), mk("Found", G + "y", "Found MLive")]},
       "stations": {"gv1075": {"music": {"picks": [mk("Found", G + "y", "Found MLive")], "more": []}}}}
st = a.fill(doc, None, 20, datetime.now(timezone.utc))
full = f"{P1} {P2} {P3}"
eq([i["desc"] for i in doc["local"]["picks"]], [full, P1], "article text, and the feed's blurb when the site is down")
eq([(i["title"], i["desc"], i["link"]) for i in doc["local"]["more"]], [("Found", full, "https://ok.example/found"), ("Lost", "", G + "x")], "Google stories, readable ones first")
eq(doc["stations"]["gv1075"]["music"]["picks"][0]["desc"], full, "Good Vibes gets it too")
eq(st["headline_only"], 1, "count")
print("article text: all checks pass")
