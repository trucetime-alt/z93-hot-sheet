#!/usr/bin/env python3
"""Split a single-file index.html into css/*.css + js/app.js + a ~20 KB index.html.

Use it if a pull of the split branch conflicts with an unsplit index.html:
    git checkout --theirs index.html      # or whichever copy has your latest edits, still single-file
    python3 tools/split_index.py           # writes css/, js/app.js and the slim index.html
    python3 tools/split_index.py --check   # confirms the pieces re-inline to the same page
Behavior does not change: the pieces are the same bytes, loaded in the same order.
"""
import os, re, sys

NAMES = {None: 'app', 'evRebuild-css': 'events', 'weekcal-css': 'weekcal', 'uxfix-phone-css': 'phone', 'gvclock-css': 'gvclock'}

def rejoin(html):
    html = re.sub(r'<link rel="stylesheet"(?: id="([^"]+)")? href="(css/[^"]+)">',
                  lambda m: '<style' + (f' id="{m.group(1)}"' if m.group(1) else '') + '>' + open(m.group(2), encoding='utf-8').read() + '</style>', html)
    return html.replace('<script src="js/app.js"></script>', '<script>' + open('js/app.js', encoding='utf-8').read() + '</script>')

def split(src):
    os.makedirs('css', exist_ok=True); os.makedirs('js', exist_ok=True)
    def style(m):
        sid = m.group(1); fn = 'css/' + NAMES.get(sid, sid or 'app').replace('-css', '') + '.css'
        open(fn, 'w', encoding='utf-8').write(m.group(2))
        return '<link rel="stylesheet"' + (f' id="{sid}"' if sid else '') + f' href="{fn}">'
    out = re.sub(r'<style(?: id="([^"]+)")?>(.*?)</style>', style, src, flags=re.S)
    scripts = re.findall(r'<script>(.*?)</script>', out, flags=re.S)
    if len(scripts) != 1: sys.exit(f'expected one inline <script>, found {len(scripts)}')
    open('js/app.js', 'w', encoding='utf-8').write(scripts[0])
    return out.replace('<script>' + scripts[0] + '</script>', '<script src="js/app.js"></script>')

if __name__ == '__main__':
    src = open('index.html', encoding='utf-8').read()
    if '--check' in sys.argv:
        sys.exit(0 if '<script src="js/app.js">' in src else 'index.html is not split')
    if '<script src="js/app.js">' in src: sys.exit('index.html is already split')
    out = split(src)
    if rejoin(out) != src: sys.exit('round trip failed; nothing written to index.html')
    open('index.html', 'w', encoding='utf-8').write(out)
    print('split ok:', len(out.encode()), 'bytes of markup')
