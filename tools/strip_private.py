#!/usr/bin/env python3
"""Keep AJ's own bits out of every published file. This site and repo are public, so hiding them in the app is not enough.

  strip_private.py --check [DIR | FILE ...]   list public files that carry them (exit 1 if any); never prints the text
  strip_private.py --fix   [DIR | FILE ...]   take them out, leaving the rest of each file byte for byte the same

Private means a sheet section keyed or titled as AJ's bits, and the rows made from one in archive-index.json.
AJ's bits belong in a place only AJ can open, never in a sheet JSON.
"""
import json, os, re, sys

KEY = re.compile(r'^ajs?-(?:own-)?bits$', re.I)
TITLE = re.compile(r"\bAJ['’]?s (?:own |personal |saved )?bits?\b", re.I)
SHEET = re.compile(r'^(?:latest|\d{4}-\d{2}-\d{2})-hot-sheet(?:-(?:br|audio))?\.json$')
INDEX = 'archive-index.json'
WS = re.compile(r'\s*')


def is_private(key, section):
    if not isinstance(section, dict):
        return False
    return bool(KEY.match(key) or KEY.match(str(section.get('id') or '')) or TITLE.search(str(section.get('title') or '')))


def strip_sheet(text):
    """(new text, how many sections went). Cuts the sections out of the raw text, so nothing else is reformatted."""
    dec, skip = json.JSONDecoder(), lambda i: WS.match(text, i).end()
    i = skip(0)
    if text[i:i + 1] != '{':
        return text, 0
    head, i, members = i + 1, skip(i + 1), []
    while text[i] != '}':
        start = i
        key, i = dec.raw_decode(text, i)
        i = skip(i)                       # the colon
        value, end = dec.raw_decode(text, skip(i + 1))
        members.append((start, end, is_private(key, value)))
        i = skip(end)
        if text[i] == ',':
            i = skip(i + 1)
    gone = sum(p for *_, p in members)
    if not gone:
        return text, 0
    kept = [(s, e) for s, e, p in members if not p]
    if not kept:
        return text[:head] + text[i:], gone
    out, prev = [text[:members[0][0]]], None
    for n, (s, e, p) in enumerate(members):
        if p:
            continue
        if prev is not None:
            out.append(text[members[n - 1][1]:s])   # the separator just before this one
        out.append(text[s:e])
        prev = n
    return ''.join(out) + text[members[-1][1]:], gone


def strip_index(text):
    doc = json.loads(text)
    rows = doc.get('rows') or []
    private = {(r.get('d'), r.get('s')) for r in rows if KEY.match(str(r.get('s') or '')) or TITLE.search(str(r.get('t') or ''))}
    keep = [r for r in rows if (r.get('d'), r.get('s')) not in private]
    if len(keep) == len(rows):
        return text, 0
    doc['rows'] = keep
    return json.dumps(doc, ensure_ascii=False, separators=(',', ':')), len(rows) - len(keep)


def strip_file(path, fix):
    with open(path, encoding='utf-8', newline='') as f:
        text = f.read()
    new, gone = (strip_index if os.path.basename(path) == INDEX else strip_sheet)(text)
    if gone and fix:
        with open(path + '.tmp', 'w', encoding='utf-8', newline='') as f:
            f.write(new)
        os.replace(path + '.tmp', path)
    return gone


def public_files(root):
    return sorted(os.path.join(root, f) for f in os.listdir(root) if f == INDEX or SHEET.match(f))


def run(targets, fix):
    found = 0
    for t in targets:
        for path in public_files(t) if os.path.isdir(t) else [t]:
            try:
                gone = strip_file(path, fix)
            except ValueError as e:       # check-site.mjs reports broken JSON
                print(f'WARNING: {path} could not be read: {e}', file=sys.stderr)
                continue
            if gone:
                found += 1
                print(f"{os.path.basename(path)}: {gone} private item(s) {'removed' if fix else 'found'}")
    return found


if __name__ == '__main__':
    args = sys.argv[1:]
    if not args or args[0] not in ('--check', '--fix'):
        sys.exit(__doc__)
    n = run(args[1:] or ['.'], args[0] == '--fix')
    sys.exit(1 if n and args[0] == '--check' else 0)
