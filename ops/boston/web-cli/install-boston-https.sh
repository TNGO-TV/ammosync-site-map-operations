#!/usr/bin/env bash
# Install Boston desk HTTPS edge (Caddy → 127.0.0.1:8780). DRAFT / run on Boston only after GO.
# Does NOT: SSH itself, set Worker vars, restart tervory-base-search, touch Tiger, reseal Utah,
# point tervory.com at nginx, or write JOB_SNAPSHOT_BOSTON_BASE_URL.
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)"
ROOT=/srv/tervory/runtime/web-cli-https
CADDY_BIN="${CADDY_BIN:-/usr/local/libexec/ammosync-caddy}"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
HOST_EXPECT="${BOSTON_HTTPS_HOST:-tervory-api-us.ammosync.co.za}"

if [[ "$(hostname -s 2>/dev/null || hostname)" != "ammosync-us-boston" ]] && [[ "${FORCE_NOT_BOSTON:-}" != "1" ]]; then
  echo "refusing: hostname is not ammosync-us-boston (set FORCE_NOT_BOSTON=1 only for dry layout)" >&2
  exit 1
fi

if [[ ! -x "$CADDY_BIN" ]]; then
  echo "need caddy at $CADDY_BIN (install ammosync-caddy or set CADDY_BIN). Prefer ZA-pattern binary with cap_net_bind_service." >&2
  exit 1
fi

if [[ ! -s /srv/tervory/secrets/job_snapshot_token ]]; then
  echo "need /srv/tervory/secrets/job_snapshot_token (PTY auth)" >&2
  exit 1
fi

if ! systemctl --user is-active --quiet tervory-web-cli-pty.service; then
  echo "need tervory-web-cli-pty.service active on 127.0.0.1:8780 first" >&2
  exit 1
fi

curl -fsS --max-time 3 http://127.0.0.1:8780/health | grep -q '"box":"boston"' || {
  echo "loopback /health did not report box=boston" >&2
  exit 1
}

if [[ ! -f "$ROOT/DNS_VERIFIED" ]]; then
  cat >&2 <<HINT
Create DNS A (or AAAA) for ${HOST_EXPECT} → this Boston public IP (known home 2.25.250.28),
prove dig/nslookup, then:
  mkdir -p $ROOT && date -u +%Y%m%dT%H%M%SZ > $ROOT/DNS_VERIFIED
Then re-run. TLS-ALPN-01 needs :443 reachable on this host (no HTTP-01 in this Caddyfile).
HINT
  exit 1
fi

install -d -m 755 "$ROOT/config" "$ROOT/state/data" "$ROOT/state/config"
install -d -m 755 "$UNIT_DIR"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
cfg="$ROOT/config/Caddyfile.auto-https"
if [[ -f "$cfg" ]]; then
  cp -a "$cfg" "$cfg.bak-pre-boston-https-$stamp"
fi
install -m 600 "$SRC/Caddyfile.auto-https" "$cfg"
install -m 644 "$SRC/ammosync-boston-web-cli-https.service" "$UNIT_DIR/ammosync-boston-web-cli-https.service"

if ! "$CADDY_BIN" validate --config "$cfg" --adapter caddyfile; then
  if [[ -f "$cfg.bak-pre-boston-https-$stamp" ]]; then
    cp -a "$cfg.bak-pre-boston-https-$stamp" "$cfg"
    echo "caddy validate failed; restored backup" >&2
  fi
  exit 1
fi

systemctl --user daemon-reload
systemctl --user enable --now ammosync-boston-web-cli-https.service
systemctl --user is-active ammosync-boston-web-cli-https.service
systemctl --user is-active tervory-web-cli-pty.service

echo
echo "edge installed. Prove BEFORE any Worker var:"
echo "  curl -sS https://${HOST_EXPECT}/job-snapshot/health"
echo "  # expect {\"ok\":true,\"service\":\"tervory-web-cli-pty\",\"box\":\"boston\"}"
echo "  curl -sS -o /dev/null -w '%{http_code}\\n' -X POST https://${HOST_EXPECT}/job-snapshot/api/cli/exec"
echo "  # expect 401 without Bearer"
echo "Do NOT set JOB_SNAPSHOT_BOSTON_BASE_URL until Zenas says GO after prove."
