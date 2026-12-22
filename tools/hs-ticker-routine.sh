#!/bin/bash
set -u
OUT=/tmp/hs-ticker-routine.result
LOG=/tmp/hs-ticker-routine.log
: > "$LOG"
exec >>"$LOG" 2>&1
redact() { python3 -c 'import os,re,sys
t=sys.stdin.read()
tok=os.environ.get("GITHUB_TOKEN_HOTSHEET") or ""
if tok: t=t.replace(tok,"[redacted]")
t=re.sub(r"(gh[psou]_|github_pat_)[A-Za-z0-9_]+","[redacted]",t)
t=re.sub(r"\s+"," ",t).strip()
print(t[-300:])'; }
stamp() {
  python3 - "$1" <<'PY'
import json, sys, time, urllib.request
src = sys.argv[1]
try:
    if src == "local":
        d = json.load(open("/workspace/hot-sheet/ticker.json"))
    else:
        req = urllib.request.Request(
            "https://trucetime-alt.github.io/z93-hot-sheet/ticker.json?t=" + str(time.time_ns()),
            headers={"Cache-Control": "no-cache", "Pragma": "no-cache"},
        )
        with urllib.request.urlopen(req, timeout=25) as r:
            d = json.loads(r.read().decode())
    print(d.get("updated") or "", d.get("updatedMs") if d.get("updatedMs") is not None else "")
except Exception as e:
    print("ERR", e)
PY
}
finish() { printf '%s\n' "$1" > "$OUT"; echo "$1"; exit 0; }

exec 9>/tmp/hs-ticker-routine.lock
if ! flock -n 9; then
  echo "RESULT busy"
  exit 0
fi

for i in $(seq 1 90); do
  if pgrep -f '/workspace/hot-sheet/tools/publish_pages.sh' >/dev/null; then sleep 10; else break; fi
done

if ! python3 /workspace/hot-sheet/tools/curate_ticker.py; then
  finish "RESULT fail curate_ticker.py failed: $(tail -c 400 "$LOG" | redact)"
fi

if [ -f /workspace/hot-sheet/tools/z93_played.py ]; then
  python3 /workspace/hot-sheet/tools/z93_played.py || echo "z93_played.py failed; continuing"
fi

if [ -z "${GITHUB_TOKEN_HOTSHEET:-}" ]; then
  finish "RESULT fail publish skipped: GITHUB_TOKEN_HOTSHEET is not set"
fi

pub=0
bash -lc '/workspace/hot-sheet/tools/publish_pages.sh --push' || pub=$?
if [ "$pub" -ne 0 ]; then
  echo "publish failed exit $pub; retrying once"
  pub=0
  bash -lc '/workspace/hot-sheet/tools/publish_pages.sh --push' || pub=$?
fi

local_stamp=$(stamp local)
read -r local_updated local_ms <<< "$local_stamp"
if [[ "$local_stamp" == ERR* ]] || { [ -z "${local_updated:-}" ] && [ -z "${local_ms:-}" ]; }; then
  finish "RESULT fail local ticker.json missing timestamp: $local_stamp"
fi

live_stamp=""
start=$(date +%s)
while [ $(( $(date +%s) - start )) -lt 780 ]; do
  live_stamp=$(stamp live)
  read -r live_updated live_ms <<< "$live_stamp"
  if [[ "$live_stamp" != ERR* ]]; then
    if [[ "${local_ms:-}" =~ ^[0-9]+$ && "${live_ms:-}" =~ ^[0-9]+$ ]]; then
      if [ "$live_ms" -ge "$local_ms" ]; then
        finish "RESULT ok updated=${local_updated:-} updatedMs=${local_ms}"
      fi
    elif [ -n "${local_updated:-}" ] && [ -n "${live_updated:-}" ] && [[ "$live_updated" > "$local_updated" || "$live_updated" == "$local_updated" ]]; then
      finish "RESULT ok updated=${local_updated} updatedMs=${local_ms:-}"
    fi
  fi
  sleep 20
done

if [ "$pub" -ne 0 ]; then
  finish "RESULT fail publish_pages.sh --push exit $pub; live ${live_stamp:-unknown}; local ${local_updated:-$local_ms}"
fi
finish "RESULT fail live ticker.json timestamp not updated (local ${local_updated:-$local_ms}, live ${live_stamp:-unknown})"
