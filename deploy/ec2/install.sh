#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
[[ $1 =~ ^[0-9a-f]{40}$ && $2 =~ ^(amd64|arm64)$ ]]
exec 9>/run/playledger-deploy.lock
flock -n 9
sha256sum -c "$2.sha256"
if ! command -v docker >/dev/null; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends docker.io
fi
systemctl enable --now docker
docker load -i "$2.tar.gz"
image=playledger:$1
docker image inspect "$image" >/dev/null
install -d -m 700 /etc/playledger
envfile=/etc/playledger/backend.env
config=$envfile
if [[ -f runtime.env ]]; then config=runtime.env; fi
grep -Eq '^DATABASE_URL=postgres(ql)?://' "$config" || { echo 'Provide a production DATABASE_URL'; exit 1; }
api=playledger-api
worker=playledger-worker
restore() {
  trap - ERR INT TERM
  set +e
  echo 'Deployment failed. Restoring previous containers.'
  for name in "$api" "$worker"; do
    if docker inspect "$name.previous" >/dev/null 2>&1; then
      docker rm -f "$name" 2>/dev/null
      docker rename "$name.previous" "$name"
      docker start "$name"
    elif [[ $(docker inspect -f '{{.Id}}' "$name" 2>/dev/null) == "$candidate"* && -n "$candidate" ]]; then
      docker rm -f "$name"
    fi
  done
  exit 1
}
for name in "$api" "$worker"; do
  docker rm -f "$name.previous" 2>/dev/null || true
done
candidate=''
trap restore ERR INT TERM
for name in "$api" "$worker"; do
  if docker inspect "$name" >/dev/null 2>&1; then
    docker rename "$name" "$name.previous"
    docker stop "$name.previous"
  fi
done
opts=(--restart unless-stopped --env-file "$config" -e HOST=0.0.0.0 -e PORT=4000 --log-opt max-size=5m --log-opt max-file=2)
candidate=$(docker run -d --name "$api" "${opts[@]}" -p 127.0.0.1:4000:4000 "$image")
ready=false
for i in {1..30}; do
  if curl -fsS --max-time 4 http://127.0.0.1:4000/health 2>/dev/null | python3 -c 'import json,sys; h=json.load(sys.stdin);sys.exit(0 if h["databasePool"]["connected"] and h["outbox"] is not None else 1)' 2>/dev/null; then
    ready=true
    break
  fi
  sleep 2
done
"$ready"
docker run -d --name "$worker" "${opts[@]}" "$image" node dist/worker.js
sleep 8
test "$(docker inspect -f '{{.State.Running}}:{{.RestartCount}}' "$worker")" = true:0
if [[ -f runtime.env ]]; then install -m 600 runtime.env "$envfile.new"; mv "$envfile.new" "$envfile"; fi
trap - ERR INT TERM
echo "PlayLedger $1 running on 127.0.0.1:4000"
