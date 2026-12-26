#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
test "$(id -u)" = 0
test "$(uname -m)" = x86_64
command -v curl >/dev/null
command -v python3 >/dev/null
if ! id playledger >/dev/null 2>&1; then
  useradd --system --home-dir /var/lib/playledger --create-home --shell /usr/sbin/nologin playledger
fi
install -d -m 755 /opt/playledger
install -d -m 700 -o playledger /var/lib/playledger
install -d -m 700 /etc/playledger
install -m 700 pull.py /usr/local/sbin/playledger-pull
if ! test -s /etc/playledger/github-token; then
  read -rsp 'GitHub fine-grained token with Actions read permission: ' token
  echo
  test -n "$token"
  (umask 077; printf '%s' "$token" > /etc/playledger/github-token)
  unset token
fi
if ! test -s /etc/playledger/backend.env; then
  install -m 600 /dev/null /etc/playledger/backend.env
  printf '%s\n' 'DATABASE_URL=' 'APP_MAIL=' 'APP_PASSWORD=' 'RAZORPAY_KEY_ID=' 'RAZORPAY_SECRET_KEY=' 'WORKER_BATCH_SIZE=5' 'WORKER_POLL_MS=5000' > /etc/playledger/backend.env
fi
# Keep one stable OTP key across restarts and API processes.
if ! grep -q '^AUTH_HMAC_SECRET=' /etc/playledger/backend.env; then
  python3 -c 'import secrets; print("\nAUTH_HMAC_SECRET=" + secrets.token_hex(32))' >> /etc/playledger/backend.env
fi
if ! grep -q '^IDENTITY_KEY=' /etc/playledger/backend.env; then
  python3 -c 'import secrets; print("\nIDENTITY_KEY=" + secrets.token_hex(32))' >> /etc/playledger/backend.env
fi
if ! grep -Eq '^DATABASE_URL=postgres(ql)?://' /etc/playledger/backend.env; then
  echo 'Enter production values, save with Ctrl+O, Enter, then Ctrl+X.'
  nano /etc/playledger/backend.env
fi
grep -Eq '^DATABASE_URL=postgres(ql)?://' /etc/playledger/backend.env
cat >/etc/systemd/system/playledger.service <<'UNIT'
[Unit]
Description=PlayLedger PM2 API and worker
After=network-online.target
Wants=network-online.target
ConditionPathExists=/opt/playledger/current/bin/node

[Service]
User=playledger
WorkingDirectory=/opt/playledger/current
EnvironmentFile=/etc/playledger/backend.env
Environment=PM2_HOME=/var/lib/playledger/.pm2
Environment=PATH=/opt/playledger/current/bin:/usr/bin:/bin
ExecStart=/opt/playledger/current/bin/node tools/node_modules/pm2/bin/pm2-runtime start ecosystem.config.js
Restart=always
RestartSec=5
TimeoutStopSec=40
KillMode=mixed
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/var/lib/playledger
ProtectHome=true

[Install]
WantedBy=multi-user.target
UNIT
cat >/etc/systemd/system/playledger-pull.service <<'UNIT'
[Unit]
Description=Install latest successful PlayLedger master push
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/bin/python3 /usr/local/sbin/playledger-pull
TimeoutStartSec=20min
UNIT
cat >/etc/systemd/system/playledger-pull.timer <<'UNIT'
[Unit]
Description=Check GitHub for PlayLedger releases

[Timer]
OnBootSec=60
OnUnitInactiveSec=60
AccuracySec=5

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable playledger.service
systemctl enable --now playledger-pull.timer
systemctl start playledger-pull.service
systemctl list-timers playledger-pull.timer
