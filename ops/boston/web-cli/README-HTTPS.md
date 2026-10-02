# Boston HTTPS edge (goal #2) — draft only

Smallest safe Worker-reachable HTTPS front for Boston desk PTY (`tervory-web-cli-pty` on `127.0.0.1:8780`).

Mirrors ZA desk pattern in `ops/za/web-cli/Caddyfile.auto-https` (`https://tervory-api.ammosync.co.za` → strip `/job-snapshot` → `:8780`, reject `Origin *`).

**This folder is a draft.** Do not deploy, do not SSH Boston from a helper, do not set Worker secrets/vars until Zenas says **GO** after prove.

## Hostnames

| Role | Hostname | Notes |
| --- | --- | --- |
| **Preferred** | `tervory-api-us.ammosync.co.za` | Parallel to ZA `tervory-api.ammosync.co.za`. Under `ammosync.co.za`, not `tervory.com`. |
| Alternate | `tervory-boston.ammosync.co.za` | Same routes if preferred name is blocked; change site block in `Caddyfile.auto-https`. |

Machine proof (not DNS): `hostname` on the box must print **`ammosync-us-boston`**.

## Preferred path: Caddy auto-HTTPS on Boston

**Pick this one.** Same shape as ZA: local Caddy TLS-ALPN-01, desk routes only, Origin reject, Bearer still enforced by the PTY sidecar.

| | |
| --- | --- |
| Config | `Caddyfile.auto-https` |
| Install | `install-boston-https.sh` (on Boston, after GO) |
| Unit | `ammosync-boston-web-cli-https.service` |
| Runtime | `/srv/tervory/runtime/web-cli-https/` |
| Upstream | `127.0.0.1:8780` only |

### Risk notes (Caddy)

- Needs DNS A/AAAA for the chosen hostname → Boston public IP (`2.25.250.28` known home) and `:443` reachable for TLS-ALPN-01 (`disable_http_challenge`).
- Opens public HTTPS on Boston. Mitigations: Origin `*` → 403; only `/job-snapshot/api/cli/*` (+ health); token on exec/pty; no `:8793` board API; no `/v1`; no Tiger signal.
- Must not overwrite ZA Caddy or point `tervory.com` / VPS nginx at this edge.
- Must not restart `tervory-base-search.service`, touch Tiger, or reseal Utah.
- `install-boston-https.sh` refuses unless hostname is `ammosync-us-boston` and loopback health reports `box=boston`.

### Not preferred: cloudflared tunnel (documented only)

Use only if Caddy/`cap_net_bind_service` / public `:443` is blocked and Zenas names this path.

- Tunnel hostname → `http://127.0.0.1:8780` with path rewrite `/job-snapshot` → `/`, or tunnel to a tiny local Caddy that still rejects Origin.
- **Risks:** extra daemon + CF credential on Boston; WebSocket `/api/cli/pty` needs tunnel WS support; diverges from proven ZA Caddy pattern; easier to mis-route and expose the wrong upstream.
- Do **not** land both Caddy public listener and cloudflared for the same hostname.

## Worker base URL (after prove only)

Exact string for `JOB_SNAPSHOT_BOSTON_BASE_URL` (plain Worker var, not a secret):

```text
https://tervory-api-us.ammosync.co.za/job-snapshot
```

Worker then calls `POST {base}/api/cli/exec` and `WS {base}/api/cli/pty` with `Bearer JOB_SNAPSHOT_TOKEN`.

Do **not** set this var until edge prove passes and Zenas says **GO**.

## Cutover checklist (human / named GO)

1. **SSH verify PTY (Boston only, no harvest)**  
   - `hostname` → `ammosync-us-boston`  
   - `systemctl --user is-active tervory-web-cli-pty.service` → `active`  
   - `curl -fsS http://127.0.0.1:8780/health` → `box":"boston"`  
   - Do **not** restart `tervory-base-search.service`. Do **not** signal Tiger.

2. **Land DNS**  
   - A record: `tervory-api-us.ammosync.co.za` → Boston IP  
   - Prove resolve; write `/srv/tervory/runtime/web-cli-https/DNS_VERIFIED`

3. **Land edge**  
   - Copy this `ops/boston/web-cli/` tree onto Boston  
   - Ensure `/usr/local/libexec/ammosync-caddy` (or `CADDY_BIN`) exists with bind capability as on ZA  
   - Run `./install-boston-https.sh`  
   - Confirm user unit `ammosync-boston-web-cli-https.service` active

4. **Prove edge (before Worker var)**  
   - `curl -sS https://tervory-api-us.ammosync.co.za/job-snapshot/health` → `ok` + `box":"boston"`  
   - Unsigned `POST .../job-snapshot/api/cli/exec` → **401**  
   - Signed Bearer exec `hostname` → stdout contains **`ammosync-us-boston`** and cwd under `tervory-engine`  
   - Browser/`Origin: https://example.com` → **403**

5. **Ask GO**  
   - Report prove paste to Zenas. Wait for explicit **GO** to set the Worker var.

6. **Set Worker var (GO only)**  
   - `JOB_SNAPSHOT_BOSTON_BASE_URL=https://tervory-api-us.ammosync.co.za/job-snapshot`  
   - Do not change unrelated secrets. Do not wrangler-deploy unless named.

7. **Prove radio**  
   - Signed-in `/app` Boston path leaves **`boston_desk_unavailable`**  
   - One-shot `hostname` still prints `ammosync-us-boston` (goal #3)

## Hard locks

- No deploy / no merge required for draft review.
- No SSH from this Cloud Agent session.
- No Worker var until prove + GO.
- No AZ harvest-finished claim.
- No `tervory.com` → Boston nginx.
