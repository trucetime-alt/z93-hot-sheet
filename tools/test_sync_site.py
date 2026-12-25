#!/usr/bin/env python3
"""Checks tools/sync_site.py on a small made-up site: python3 tools/test_sync_site.py"""
import json, os, subprocess, sys, tempfile, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sync_site

NEW, OLD = '2026-12-02', '2026-12-01'


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w') as f:
        f.write(text)


class SyncSite(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.src, self.site, self.clips = (os.path.join(tmp.name, d) for d in ('src', 'site', 'cuts'))
        os.makedirs(self.site)
        # stand in for ffmpeg: "cleaning" a clip adds a word, so a cleaned clip never equals its source
        self.cleaned = []
        real = sync_site.subprocess.run
        def run(cmd, **kw):
            if not any('sanitize_clips.py' in str(c) for c in cmd):
                return real(cmd, **kw)
            self.cleaned.append(cmd[-1])
            with open(cmd[-1], 'a') as f:
                f.write(' clean')
            return subprocess.CompletedProcess(cmd, 0, '', '')
        sync_site.subprocess.run = run
        self.addCleanup(setattr, sync_site.subprocess, 'run', real)

        for day, clip in ((OLD, 'a.mp3'), (NEW, 'b.mp3')):
            self.sheet(day, [{'id': clip[0], 'audio': f'clips/{day}/{clip}'}])
            write(f'{self.src}/{day}-hot-sheet-audio.json', '{}')
            write(f'{self.clips}/{day}/{clip}', clip)
        write(f'{self.src}/latest-hot-sheet.json', '{"weather": {"updated": "2026-12-02T05:00"}}')
        write(f'{self.src}/fb/{NEW}/post.png', 'image')

    def sheet(self, day, clips):
        write(f'{self.src}/{day}-hot-sheet.json', json.dumps({'clips': {'clips': clips}}))

    def sync(self, days=30):
        self.cleaned.clear()
        sync_site.sync_fb([f'{self.src}/fb'], f'{self.site}/fb')
        sync_site.sync_sheets(self.src, self.site, self.clips, days)
        return {e['date']: e for e in sync_site.load(f'{self.site}/sheets.json')['dates']}

    def published(self):
        return set(sync_site.files_under(self.site))

    def test_second_run_touches_nothing(self):
        self.sync()
        before = {f: os.stat(f'{self.site}/{f}').st_mtime_ns for f in self.published() if f != 'sheets.json'}
        self.sync()
        self.assertEqual(self.cleaned, [])
        self.assertEqual(before, {f: os.stat(f'{self.site}/{f}').st_mtime_ns for f in before})

    def test_only_the_replaced_clip_is_redone(self):
        self.sync()
        write(f'{self.clips}/{NEW}/b.mp3', 'a better cut')
        self.sync()
        self.assertEqual(len(self.cleaned), 1)
        self.assertEqual(open(f'{self.site}/clips/{NEW}/b.mp3').read(), 'a better cut clean')

    def test_removed_items_leave_the_site(self):
        self.sync()
        os.unlink(f'{self.src}/fb/{NEW}/post.png')
        self.sheet(NEW, [])
        self.sync()
        self.assertNotIn(f'fb/{NEW}/post.png', self.published())
        self.assertNotIn(f'clips/{NEW}/b.mp3', self.published())

    def test_audio_json_only_when_the_mp3s_do_not_cover_the_day(self):
        self.sheet(OLD, [{'id': 'a', 'audio': 'missing.mp3'}])
        index = self.sync()
        self.assertTrue(index[OLD]['audio'])
        self.assertFalse(index[NEW]['audio'])
        self.assertIn(f'{OLD}-hot-sheet-audio.json', self.published())
        self.assertNotIn(f'{NEW}-hot-sheet-audio.json', self.published())

    def test_old_audio_drops_off(self):
        index = self.sync(days=1)
        self.assertEqual((index[OLD]['files'], index[NEW]['files']), ([], ['b.mp3']))
        self.assertIn(f'{OLD}-hot-sheet.json', self.published())

    def test_clip_carried_over_from_an_earlier_day(self):
        self.sheet(NEW, [{'id': 'a', 'audio': 'a.mp3'}])
        self.assertEqual(self.sync()[NEW]['files'], ['a.mp3'])

    def test_verify_catches_an_incomplete_publish(self):
        self.sync()
        git = lambda *a: subprocess.run(['git', '-C', self.site, *a], check=True, capture_output=True)
        git('init', '-q')
        git('add', '-A')
        self.assertEqual(sync_site.verify(self.site), 0)
        os.unlink(f'{self.site}/{OLD}-hot-sheet.json')
        git('add', '-A')
        self.assertEqual(sync_site.verify(self.site), 1)


if __name__ == '__main__':
    unittest.main()
