#!/bin/bash
# Installs the Friends stores site on a fresh Ubuntu server. Safe to run again.
set -euo pipefail
REPO=https://github.com/hossamramzy70-debug/friends-stores
DIR=/srv/friends-stores
[ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }
export DEBIAN_FRONTEND=noninteractive
apt-get -o DPkg::Lock::Timeout=300 update -q
apt-get -o DPkg::Lock::Timeout=300 install -yq caddy git cron bind9-dnsutils
if [ -d "$DIR/.git" ]; then git -C "$DIR" pull -q --ff-only; else git clone -q --depth 1 "$REPO" "$DIR"; fi
IP=$(ip -4 route get 1.1.1.1 | sed -n 's/.*src \([0-9.]*\).*/\1/p')
HOST=${1:-$(hostname -f 2>/dev/null || hostname)}
SITES="" URL="http://$IP"
if [[ "$HOST" == *.* ]] && dig +short A "$HOST" @1.1.1.1 | grep -qxF "$IP"; then SITES="$HOST" URL="https://$HOST"; fi
{
  echo "(shop) {"; echo "	root * $DIR/docs"; echo "	encode gzip"; echo "	file_server"; echo "}"
  echo ":80 {"; echo "	import shop"; echo "}"
  if [ -n "$SITES" ]; then echo "$SITES {"; echo "	import shop"; echo "}"; fi
} > /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then ufw allow 80/tcp; ufw allow 443/tcp; fi
echo "*/5 * * * * root git -C $DIR pull -q --ff-only >/dev/null 2>&1" > /etc/cron.d/friends-stores
systemctl enable -q --now caddy cron
systemctl restart caddy
sleep 3
if curl -fsS http://127.0.0.1/ | grep -q "Friends stores"; then echo; echo "=== DONE: $URL ==="; else echo "=== FAILED: site is not answering ==="; exit 1; fi
