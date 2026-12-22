#!/usr/bin/env bash
# Deploy worker_live.js (the code actually running: sync, feed, Off the Charts). Needs CLOUDFLARE_API_TOKEN.
# The existing INBOX_ADMIN_KEY secret is kept as-is (keep_bindings). worker.js (with the held promo inbox) is NOT what this ships.
set -euo pipefail
cd "$(dirname "$0")"
ACCT=aa36591e48f91c1790c95550c8098c4e
cat > /tmp/hs-worker-meta.json <<'J'
{"main_module":"worker.js","compatibility_date":"2026-12-01","keep_bindings":["secret_text"],"bindings":[
 {"type":"plain_text","name":"ALLOWED_ORIGINS","text":"https://trucetime-alt.github.io"},
 {"type":"kv_namespace","name":"BINS","namespace_id":"3352e542e1ce4bf181549daeda3136d0"}]}
J
curl -s -X PUT -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -F "metadata=</tmp/hs-worker-meta.json;type=application/json" \
  -F "worker.js=@worker_live.js;type=application/javascript+module;filename=worker.js" \
  "https://api.cloudflare.com/client/v4/accounts/$ACCT/workers/scripts/hot-sheet-api" \
  | python3 -c "import sys,json;d=json.load(sys.stdin);print('deployed' if d['success'] else d['errors'])"
rm -f /tmp/hs-worker-meta.json
