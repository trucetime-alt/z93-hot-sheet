"""Shared read-only access to the Hot Sheet sync bin (used by fetch_saved.py and fetch_holds.py).

Sync code source, in order: env HOTSHEET_SYNC_CODE, an explicit --code-file, ~/.config/hotsheet/sync_code.
Format HS1-<binId>-<hexKey>. It is a secret (read/write to the bin): never print, log, or commit it.
"""
import json, os, re, urllib.error, urllib.request

API = "https://extendsclass.com/api/json-storage/bin/"


def load_code(path=None):
    c = os.environ.get("HOTSHEET_SYNC_CODE", "").strip()
    for p in ([path] if path else []) + [os.path.expanduser("~/.config/hotsheet/sync_code")]:
        if c:
            break
        try:
            with open(p) as f:
                c = f.read().strip()
        except OSError:
            pass
    m = re.fullmatch(r"HS1-([A-Za-z0-9]+)-([a-fA-F0-9]{16,})", c or "")
    return (m.group(1), m.group(2).lower()) if m else None


def _parse_loose(t):
    try:
        return json.loads(t)
    except ValueError:
        i = re.search(r"<!doctype|<html", t, re.I)
        return json.loads(t[: i.start()] if i else t)


def fetch_items(cfg, timeout=20):
    """Return the bin's {key: {"v": value|"~", "t": ms}} map. Raises RuntimeError with a safe message."""
    bin_id, key = cfg
    req = urllib.request.Request(API + bin_id, headers={"Security-key": key, "Accept": "application/json", "User-Agent": "hot-sheet-tools/1"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            doc = _parse_loose(r.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code} reading sync bin") from None
    except Exception as e:
        raise RuntimeError(f"{type(e).__name__}: {e}"[:200]) from None
    return (doc or {}).get("items") or {}
