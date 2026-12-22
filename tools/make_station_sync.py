#!/usr/bin/env python3
"""Set up the ONE station sync bin from a station password. Nothing secret is printed or stored.

  HOTSHEET_STATION_PW='...' python3 tools/make_station_sync.py            create the bin, write ONLY its id to station.json "syncBin"
  HOTSHEET_STATION_PW='...' python3 tools/make_station_sync.py --check    read the bin, report which roles (truce/courtney/callie) have paired
  HOTSHEET_STATION_PW='...' python3 tools/make_station_sync.py --finish   same check; if all three paired, set station.json "syncSetupDone": true

The key is derived exactly like the app does it on a device: PBKDF2-HMAC-SHA256, salt "z93-hot-sheet/station-sync/v1",
200000 iterations, 16 bytes, hex (32 chars). The password and the key are never printed and never written to disk.
station.json defaults to ../station.json next to this tools/ folder (override: --station PATH).
Re-running the create step when syncBin is already set only verifies the password against the existing bin.
"""
import argparse, hashlib, json, os, re, sys, urllib.request, urllib.error

SALT = b"z93-hot-sheet/station-sync/v1"
ITER = 200000
API = os.environ.get("HS_SYNC_API", "https://extendsclass.com/api/json-storage/bin")
ROLES = ("truce", "courtney", "callie")


def derive_key(pw):
    return hashlib.pbkdf2_hmac("sha256", pw.encode("utf-8"), SALT, ITER, 16).hex()


def http(method, url, key, body=None):
    headers = {"Security-key": key}
    if body is not None:
        headers["Content-Type"] = "application/json"
    if method == "POST":
        headers["Private"] = "true"
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body is not None else None, method=method, headers=headers)
    try:
        return urllib.request.urlopen(req, timeout=25).read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        raise SystemExit("bin service said HTTP %s%s" % (e.code, " (wrong password?)" if e.code in (401, 403) else ""))
    except Exception as e:
        raise SystemExit("could not reach the bin service (%s)" % type(e).__name__)


def parse_loose(t):
    try:
        return json.loads(t)
    except Exception:
        i = re.search(r"<!doctype|<html", t, re.I)
        return json.loads((t[:i.start()] if i and i.start() > 0 else t).strip())


def load_station(path):
    with open(path, encoding="utf-8") as f:
        raw = f.read()
    return json.loads(raw), raw


def save_station(path, doc, raw):
    indent = 2 if raw.startswith("{\n  ") else None
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(json.dumps(doc, ensure_ascii=False, indent=indent) + "\n")
    os.replace(tmp, path)


def read_pairs(bin_id, key):
    doc = parse_loose(http("GET", "%s/%s" % (API, bin_id), key)) or {}
    out = {}
    for k, v in (doc.get("items") or {}).items():
        if k.startswith("pair:") and isinstance(v, dict) and isinstance(v.get("v"), dict):
            out[k[5:]] = v["v"].get("at") or "?"
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--finish", action="store_true")
    ap.add_argument("--station", default=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "station.json"))
    a = ap.parse_args()
    pw = os.environ.get("HOTSHEET_STATION_PW", "")
    if not pw:
        raise SystemExit("set HOTSHEET_STATION_PW first (it is never printed)")
    key = derive_key(pw)
    doc, raw = load_station(a.station)
    bin_id = str(doc.get("syncBin") or "").strip()

    if a.check or a.finish:
        if not bin_id:
            raise SystemExit("station.json has no syncBin yet; run without options first")
        pairs = read_pairs(bin_id, key)
        for r in ROLES:
            print("%-9s %s" % (r, ("paired " + pairs[r]) if r in pairs else "not yet"))
        if "studio" in pairs:
            print("%-9s paired %s (informational)" % ("studio", pairs["studio"]))
        done = all(r in pairs for r in ROLES)
        if a.finish:
            if not done:
                print("Not finishing: waiting on " + ", ".join(r for r in ROLES if r not in pairs) + ". syncSetupDone stays as is.")
                sys.exit(1)
            doc["syncSetupDone"] = True
            save_station(a.station, doc, raw)
            print("All three paired. station.json syncSetupDone = true (copy it to the live folder to retire the pop-up).")
        return

    if bin_id:   # reuse: just prove the password opens it
        http("GET", "%s/%s" % (API, bin_id), key)
        print("syncBin already set in %s; password verified against it. Nothing changed." % a.station)
        return
    txt = http("POST", API, key, {"app": "z93-hot-sheet", "v": 1, "items": {}})
    m = re.search(r'"id"\s*:\s*"([A-Za-z0-9]+)"', txt)
    if not m:
        raise SystemExit("bin service answered without an id")
    doc["syncBin"] = m.group(1)
    save_station(a.station, doc, raw)
    print("Created the station bin. Wrote its (non-secret) id to %s as syncBin. Deploy station.json to publish it." % a.station)


if __name__ == "__main__":
    main()
