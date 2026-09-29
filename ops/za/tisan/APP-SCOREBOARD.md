# Slim `/app` scoreboard — Tisan git only

Live `tervory.com/app` is Cloudflare Worker `tervory-site`. Do **not** wrangler-deploy from stale ZA `/srv/tervory/workspaces/tisan` (`mc-notes-2026-09-21`). Live Worker is unchanged until a later Tisan deploy.

Tisan source: branch `cursor/slim-app-0407` on `zenascapetown-code/tervory-tisan`, stacked on Skala (`cursor/skala-0407`, PR **#43**). Scoreboard PR **#44** (draft). Intercept is `src/app-scoreboard.ts` in `src/index.ts`, same pattern as the Skala desk. Exact `/app` and `/app/` only.

Target scoreboard (signed-in `/app`), one screen:

| Tile | Truth |
| --- | --- |
| Harvest | Boston PID 567319 still Idaho’s. Utah sealed. `nationalDbWrite` false. Ops standing — the Worker does not probe the box. |
| Tanks | Tisan / Base / Market Lab / Radix runners. AUTO off. Failover = next on the list if no funds or no connect. No ZA Tiger tank. |
| Market Lab | Perplexity only. DeerFlow under that tree. |
| Skala | `/app/skala`. Teach one named box. |
| Laptop | Interface only. Work stays on the VPS. |

Tickets / studio stay 404. Do not rebuild the Grok ticket desk. No `data-live-probed="true"`.
