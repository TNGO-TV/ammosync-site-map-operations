# Live `tervory-site` deploy — 29 September 2026

Owner named wrangler-deploy of GitHub Tisan `cursor/slim-app-0407`. Closing the VSCodium window was not a stop. Idaho ZA owned-first and `hermes-tisan` stayed running.

## What is live

| | |
| --- | --- |
| Worker | `tervory-site` id `8480b801af654c6fb20b4a34c86dd1f5` |
| Account | `d7000a5708fdeb67be6e21ee40e9105e` |
| Version | `f9841b2c-3771-4e58-9df0-96ae83cff81d` |
| Source | GitHub Tisan `cursor/live-desk-0407` (`5c14897`), Tisan PR **#47** |
| Command | `npx wrangler deploy` (wrangler 4.34.0). Token from `/srv/tervory/secrets/cloudflare_api_token`. Value not printed. |
| Not used | `tervory deploy tisan` (still refused) |
| PR | Tisan **#47** (live desk, open). **#43–#46** and Market Lab **#10** are merged. |

Bindings kept: KV `JOBS`, R2 `UPLOADS` / `SKALA` / `SKILLS_LIBRARY`. Existing Worker secrets were not rewritten.

## `/app`

Exact signed-in `/app` is the control room (`id="mc-control-room"`) with standing-truth tiles (`id="mc-scoreboard"`) and a real bash PTY (`id="cr-xterm"`, `POST /api/cli/run` one-shot). Fleet desks stay recovered. Harvest tile copy: Idaho leftover 0 on ZA; owned-first shifts to Boston; Utah sealed; `nationalDbWrite` false. No `data-live-probed="true"`. Market Lab ingest on this page accepts code, markdown, links, PDF, Word, and video.

Nav rewrite: Skills → Skala (`withSkalaName`), Command → Scoreboard.

## Checks (signed-out)

| URL | Result |
| --- | --- |
| `https://tervory.com/healthz` | 200 `{"ok":true,"service":"tervory-site","uploadUi":true}` |
| `https://tervory.com/app` | 302 `/auth/sign-in?return_to=%2Fapp` |
| `https://tervory.com/` | 200 |
| workers.dev `/healthz` | 200 same JSON |

Signed-in scoreboard needs the owner session. Live Worker version `f9841b2c-3771-4e58-9df0-96ae83cff81d` from Tisan `cursor/live-desk-0407` (`5c14897`). Google `/auth/*` is `src/auth.ts` (no `__Host-` nonce; fetch failures are HTML 502, not JSON `service_unavailable`). Unsigned `POST /api/cli/run` and `GET /api/cli/pty` are 401. `/xterm.js` is 200. Start a new Google sign-in from `/app` — a previous callback `code` cannot be reused.

## Left running

- Boston Alaska owned-first watch `1222288` / node `1222295` (`/srv/tervory/checkpoints/2026-09-29-base-m23-ak-owned-first`). Idaho leftover 0 is parked on ZA. Boston `tervory-base-search.service` stays stopped.
- `hermes-tisan` (started 2026-09-29T11:34:48Z)
- ZA Drive collector 1141 / observer 1145 (ingest pin `38bd815`)

## Still locked

Do not signal Tiger. Do not write `nationalDbWrite`. Do not reseal Utah. Do not wrangler-deploy from the archived `mc-notes` tree. Do not start Browser/Artisan. Do not spawn African/Euro. Do not merge leftover Tisan ticket-studio PRs. Do not overlay the Drive collector pin.
