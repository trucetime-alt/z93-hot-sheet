#!/usr/bin/env python3
"""Sanitize Hot Sheet clip MP3s for on-air playback.

Writes a clean CBR 192 kbps, 44.1 kHz, stereo MP3 with a Xing/Info header.
Does not change loudness (bits are already around broadcast -16 LUFS).
Replaces the destination only when ffmpeg reports no errors and the duration
is within 0.2 s of the source. Already-clean files are left alone.

Usage:
  sanitize_clips.py IN.mp3 [OUT.mp3]
  sanitize_clips.py --dir DIR
"""
from __future__ import annotations
import json, os, subprocess, sys, tempfile
from pathlib import Path

TARGET_BR = 192000
TARGET_AR = 44100
DUR_SLACK = 0.2

def probe(path: Path):
    r = subprocess.run(
        ['ffprobe', '-v', 'error', '-show_format', '-show_streams', '-of', 'json', str(path)],
        capture_output=True, text=True,
    )
    try:
        data = json.loads(r.stdout or '{}')
    except json.JSONDecodeError:
        data = {}
    fmt = data.get('format') or {}
    streams = data.get('streams') or []
    a = next((s for s in streams if s.get('codec_type') == 'audio'), {})
    head = path.read_bytes()[:8192] if path.is_file() else b''
    err = subprocess.run(
        ['ffmpeg', '-v', 'error', '-i', str(path), '-f', 'null', '-'],
        capture_output=True, text=True,
    ).stderr.strip()
    try:
        dur = float(fmt.get('duration') or 0)
    except (TypeError, ValueError):
        dur = 0.0
    try:
        br = int(float(fmt.get('bit_rate') or a.get('bit_rate') or 0))
    except (TypeError, ValueError):
        br = 0
    try:
        ar = int(a.get('sample_rate') or 0)
    except (TypeError, ValueError):
        ar = 0
    return {
        'duration': dur,
        'bit_rate': br,
        'sample_rate': ar,
        'channels': int(a.get('channels') or 0),
        'codec': a.get('codec_name') or '',
        'xing': b'Xing' in head or b'Info' in head,
        'error': err or r.stderr.strip(),
    }

def already_clean(info: dict) -> bool:
    return (
        info['codec'] == 'mp3'
        and info['sample_rate'] == TARGET_AR
        and info['channels'] == 2
        and abs(info['bit_rate'] - TARGET_BR) <= 4000
        and info['xing']
        and not info['error']
        and info['duration'] > 0
    )

def sanitize(src: Path, dest: Path | None = None) -> str:
    dest = dest or src
    if not src.is_file():
        return f'SKIP missing {src}'
    before = probe(src)
    if dest == src and already_clean(before):
        return f'OK already clean {src.name} {before["duration"]:.3f}s'
    tmp = Path(tempfile.mkstemp(prefix='hs-clip-', suffix='.mp3')[1])
    try:
        r = subprocess.run(
            [
                'ffmpeg', '-y', '-hide_banner', '-v', 'error',
                '-i', str(src),
                '-codec:a', 'libmp3lame', '-b:a', '192k', '-ar', '44100', '-ac', '2',
                '-write_xing', '1',
                str(tmp),
            ],
            capture_output=True, text=True,
        )
        if r.returncode != 0 or not tmp.is_file() or tmp.stat().st_size < 256:
            return f'FAIL encode {src.name}: {(r.stderr or r.stdout).strip()[:300]}'
        after = probe(tmp)
        if after['error']:
            return f'FAIL ffmpeg {src.name}: {after["error"][:300]}'
        if not after['xing']:
            return f'FAIL no Xing/Info header {src.name}'
        if abs(after['duration'] - before['duration']) > DUR_SLACK:
            return f'FAIL duration {src.name}: {before["duration"]:.3f} -> {after["duration"]:.3f}'
        dest.parent.mkdir(parents=True, exist_ok=True)
        os.replace(tmp, dest)
        return (
            f'OK {src.name}: {before["bit_rate"]}bps/{before["duration"]:.3f}s -> '
            f'{after["bit_rate"]}bps/{after["duration"]:.3f}s {dest.stat().st_size}B'
        )
    finally:
        if tmp.exists():
            tmp.unlink()

def main(argv: list[str]) -> int:
    if len(argv) >= 1 and argv[0] == '--dir':
        if len(argv) < 2:
            print('usage: sanitize_clips.py --dir DIR', file=sys.stderr)
            return 2
        paths = sorted(Path(argv[1]).rglob('*.mp3'))
        rc = 0
        for p in paths:
            msg = sanitize(p)
            print(msg)
            if msg.startswith('FAIL'):
                rc = 1
        return rc
    if not argv:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    src = Path(argv[0])
    dest = Path(argv[1]) if len(argv) > 1 else src
    msg = sanitize(src, dest)
    print(msg)
    return 1 if msg.startswith('FAIL') else 0

if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
