# Slim `/app` scoreboard — live on `tervory-site`

Live `tervory.com/app` is Cloudflare Worker `tervory-site` version `a86f2cd4-cd63-487c-a1b1-dd73886e3224`, built from GitHub Tisan `cursor/slim-app-0407` (`8be13c9`) plus the Tisan Hermes home. The dirty `mc-notes-2026-09-21` working copy stays archived at `/srv/tervory/runtime/archive/tisan-mc-notes-2026-09-21-20260929T1726Z`. Do **not** wrangler-deploy from the archived tree. `tervory deploy tisan` still dies. Next site change: same GitHub checkout, token file, `npx wrangler deploy`. Do not print the token.

Tisan source: branch `cursor/slim-app-0407` on `zenascapetown-code/tervory-tisan`, stacked on Skala (`cursor/skala-0407`, PR **#43**). Scoreboard PR **#44** (draft — do not merge unless asked). Intercept is `src/app-scoreboard.ts` in `src/index.ts`. Exact `/app` and `/app/` only. Detail: `ops/za/tisan/STALE-TREE-REMOVED.md` and `docs/SITE-DEPLOY-2026-09-29.md`.

Target scoreboard (signed-in `/app`), one screen:

| Tile | Truth |
| --- | --- |
| Harvest | Idaho runs ZA `owned-first` (same 19-state method). Boston ladder unit stopped. Utah sealed. `nationalDbWrite` false. No data-centre upload. |
| Tanks | Tisan / Base / Market Lab / Radix runners. AUTO off. Failover = next on the list if no funds or no connect. No ZA Tiger tank. |
| Market Lab | Perplexity only. DeerFlow under that tree. |
| Skala | `/app/skala`. Teach one named box. |
| Laptop | Interface only. Work stays on the VPS. |

Tickets / studio stay 404. Do not rebuild the Grok ticket desk. No `data-live-probed="true"`.
