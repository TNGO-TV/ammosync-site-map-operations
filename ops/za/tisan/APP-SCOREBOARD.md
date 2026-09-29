# Slim `/app` scoreboard — live on `tervory-site`

Live `tervory.com/app` is the control room on Cloudflare Worker `tervory-site` version `861eeeb5-b615-4044-a3da-fd63de1de3f3`, built from GitHub Tisan `cursor/control-room-0407` (`0dbf92e`). Standing-truth tiles remain inside that room. Earlier slim-app scoreboard was `a86f2cd4` from `cursor/slim-app-0407` (`8be13c9`). The dirty `mc-notes-2026-09-21` working copy stays archived at `/srv/tervory/runtime/archive/tisan-mc-notes-2026-09-21-20260929T1726Z`. Do **not** wrangler-deploy from the archived tree. `tervory deploy tisan` still dies. Next site change: same GitHub checkout, token file, `npx wrangler deploy`. Do not print the token.

Tisan source: branch `cursor/control-room-0407` on `zenascapetown-code/tervory-tisan`, stacked on slim-app (`cursor/slim-app-0407`, PR **#44**) and Skala (`cursor/skala-0407`, PR **#43**). Control-room PR **#45** (draft — do not merge unless asked). Intercept is control room then leftover scoreboard then recovered edge. Detail: `docs/CONTROL-ROOM-2026-09-29.md` and `docs/SITE-DEPLOY-2026-09-29.md`.

Target scoreboard (signed-in `/app`), one screen:

| Tile | Truth |
| --- | --- |
| Harvest | Idaho runs ZA `owned-first` (same 19-state method). Boston ladder unit stopped. Utah sealed. `nationalDbWrite` false. No data-centre upload. |
| Tanks | Tisan / Base / Market Lab / Radix runners. AUTO off. Failover = next on the list if no funds or no connect. No ZA Tiger tank. |
| Market Lab | Perplexity only. DeerFlow under that tree. |
| Skala | `/app/skala`. Teach one named box. |
| Laptop | Interface only. Work stays on the VPS. |

Market Lab ingest on `/app` is the existing Upload+Go form. It stores code, markdown, links, PDF, Word, sheets, images, audio, and video (32 MiB). Learning Centre **Begin file-type training** teaches `read-markdown`, `read-pdf`, `read-word`, `read-code`, `read-link`, and `read-video` onto Market Lab only. Tisan PR **#45**. Market Lab engine PR **#10**. Do not merge unless asked.

Tickets / studio stay 404. Do not rebuild the Grok ticket desk. No `data-live-probed="true"`.
