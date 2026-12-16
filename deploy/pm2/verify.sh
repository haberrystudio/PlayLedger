#!/bin/bash
set -eu
for attempt in {1..25}; do
  if curl -fsS --max-time 5 http://127.0.0.1:4000/health 2>/dev/null |
    python3 -c 'import json,sys; h=json.load(sys.stdin); assert h["databasePool"]["connected"] and h["outbox"] is not None' 2>/dev/null; then
    sleep 6
    node tools/node_modules/pm2/bin/pm2 jlist | python3 -c '
import json,sys
apps=json.load(sys.stdin)
assert {a["name"] for a in apps} == {"playledger-api","playledger-worker"}
assert all(a["pm2_env"]["status"]=="online" and a["pm2_env"]["restart_time"]==0 for a in apps)
'
    exit 0
  fi
  sleep 2
done
echo 'Database or API readiness check failed' >&2
exit 1
