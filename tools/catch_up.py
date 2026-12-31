#!/usr/bin/env python3
"""Bring a publishing machine's working folders level with GitHub main after someone else has been publishing.

  catch_up.py [--dry-run] [--src /workspace/hot-sheet] [--clips /workspace/morning-rush/clips]

Run it from a fresh pull of main (it copies out of the checkout it sits in), BEFORE the first publish.
publish_pages.sh treats the working folders as the source: a sheet, clip or graphic they don't have is deleted from
the live site, and an old data file there goes back over the newer one. This script:
  - adds the sheets, clips and Facebook graphics the machine doesn't have (never replaces a clip or graphic)
  - replaces a data file or sheet only when main's copy was committed after the machine's was last written
  - copies tools/ and stations/*.json, which the ticker routine reads from the working folder
  - saves every file it replaces under <src>/before-catch-up-<time>/ first
It publishes nothing and touches no prep files. Safe to run twice.
"""
import argparse, contextlib, filecmp, glob, io, os, re, shutil, subprocess, tempfile, time

import strip_private

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATED = re.compile(r'^\d{4}-\d{2}-\d{2}-hot-sheet(-br|-audio)?\.json$')
SKIP = {'sheets.json', 'package.json', 'package-lock.json'}    # sheets.json is rebuilt by every publish


def committed(rel):
    out = subprocess.run(['git', '-C', REPO, 'log', '-1', '--format=%ct', '--', rel], capture_output=True, text=True, check=True).stdout
    return int(out or 0)


def same_when_public(mine, main):
    """True if the machine's sheet is main's sheet plus AJ's own bits, which are only taken out when publishing."""
    with tempfile.TemporaryDirectory() as d:
        tmp = shutil.copy(mine, os.path.join(d, os.path.basename(mine)))
        with contextlib.redirect_stdout(io.StringIO()):     # it would report the copy as if the real file changed
            strip_private.run([tmp], fix=True)
        return filecmp.cmp(tmp, main, shallow=False)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--src', default='/workspace/hot-sheet')
    ap.add_argument('--clips', default='/workspace/morning-rush/clips')
    ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args()
    backup = os.path.join(a.src, 'before-catch-up-' + time.strftime('%Y%m%d-%H%M%S'))
    added, replaced = {}, []

    def put(source, dest, group):
        if os.path.exists(dest):
            replaced.append(os.path.relpath(dest, a.src))
            if not a.dry_run:
                keep = os.path.join(backup, os.path.relpath(dest, a.src))
                os.makedirs(os.path.dirname(keep), exist_ok=True)
                shutil.copy2(dest, keep)
        else:
            added[group] = added.get(group, 0) + 1
        if not a.dry_run:
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            shutil.copy2(source, dest)

    for path in sorted(glob.glob(os.path.join(REPO, '*.json'))):
        name = os.path.basename(path)
        mine = os.path.join(a.src, name)
        if name in SKIP:
            continue
        if os.path.exists(mine):
            if filecmp.cmp(path, mine, shallow=False) or committed(name) <= os.path.getmtime(mine):
                continue
            if DATED.match(name) and same_when_public(mine, path):
                continue
        put(path, mine, 'sheets and data files')
    for folder, dest, group in (('clips', a.clips, 'clips'), ('fb', os.path.join(a.src, 'fb'), 'Facebook graphics')):
        other = '/workspace/z93/fb' if folder == 'fb' else None
        for root, _dirs, files in os.walk(os.path.join(REPO, folder)):
            for f in files:
                rel = os.path.relpath(os.path.join(root, f), os.path.join(REPO, folder))
                if not os.path.exists(os.path.join(dest, rel)) and not (other and os.path.exists(os.path.join(other, rel))):
                    put(os.path.join(root, f), os.path.join(dest, rel), group)
    for path in sorted(glob.glob(os.path.join(REPO, 'tools', '*')) + glob.glob(os.path.join(REPO, 'stations', '*.json'))):
        mine = os.path.join(a.src, os.path.relpath(path, REPO))
        if os.path.isfile(path) and not (os.path.exists(mine) and filecmp.cmp(path, mine, shallow=False)):
            put(path, mine, 'tools and station rules')

    print(('would add: ' if a.dry_run else 'added: ') + (', '.join(f'{n} {g}' for g, n in added.items()) or 'nothing'))
    print(('would replace: ' if a.dry_run else 'replaced: ') + (', '.join(replaced) or 'nothing'))
    if replaced and not a.dry_run:
        print('old copies kept in', backup)


if __name__ == '__main__':
    main()
