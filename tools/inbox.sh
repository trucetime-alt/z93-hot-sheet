#!/usr/bin/env bash
# Review promo files staff sent through the app's "Send a promo" menu item.
#   inbox.sh list              list waiting files (newest first)
#   inbox.sh get <id> [file]   download one (saved to ./<original name> unless a path is given)
#   inbox.sh delete <id>       remove one after it's handled
set -euo pipefail
API=https://hot-sheet-api.aaronjguertin.workers.dev
KEYFILE=/home/box/.config/hotsheet/inbox_admin_key
[ -r "$KEYFILE" ] || { echo "missing admin key file" >&2; exit 1; }
K=$(cat "$KEYFILE")
case "${1:-list}" in
  list) curl -fsS -H "X-Admin-Key: $K" "$API/inbox" | python3 -c "
import sys,json,time
d=json.load(sys.stdin); print(d['count'],'waiting')
for i in d['items']:
    t=time.strftime('%a %b %d %I:%M %p',time.localtime(i['at']/1000))
    print(f\"{i['id']}  {t}  {i.get('station','')}  {i.get('name','')}  {i.get('file','')} ({i.get('type','').split(';')[0]}, {i.get('size',0)//1024} KB)\"+(f\"  note: {i['note']}\" if i.get('note') else ''))";;
  get) [ -n "${2:-}" ] || { echo "usage: inbox.sh get <id> [file]" >&2; exit 1; }
       if [ -n "${3:-}" ]; then out=$3; else out=$(curl -fsS -H "X-Admin-Key: $K" "$API/inbox" | python3 -c "import sys,json;print(next(i['file'] for i in json.load(sys.stdin)['items'] if i['id']==sys.argv[1]))" "$2"); fi
       curl -fsS -H "X-Admin-Key: $K" "$API/inbox/$2" -o "$out" && echo "saved $out";;
  delete) [ -n "${2:-}" ] || { echo "usage: inbox.sh delete <id>" >&2; exit 1; }
       curl -fsS -X DELETE -H "X-Admin-Key: $K" "$API/inbox/$2"; echo;;
  *) echo "usage: inbox.sh list | get <id> [file] | delete <id>" >&2; exit 1;;
esac
