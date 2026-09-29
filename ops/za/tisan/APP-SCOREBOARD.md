# Slim `/app` scoreboard — live on `tervory-site`

Live `tervory.com/app` is the control room plus VSCodium-styled CLI on Cloudflare Worker `tervory-site` version `a207f2d1-72ae-4f86-b9b9-4b3bdf11700a`, built from GitHub Tisan `cursor/web-cli-0407` (`6c3e8db`, PR **#46**). Standing-truth tiles remain inside that room. Earlier control-room was `861eeeb5` from `cursor/control-room-0407` (`0dbf92e`). Earlier slim-app scoreboard was `a86f2cd4-cd63-487c-a1b1-dd73886e3224` from `cursor/slim-app-0407` (`8be13c9`). The dirty `mc-notes-2026-09-21` working copy stays archived at `/srv/tervory/runtime/archive/tisan-mc-notes-2026-09-21-20260929T1726Z`. Do **not** wrangler-deploy from the archived tree. `tervory deploy tisan` still dies. Next site change: same GitHub checkout, token file, `npx wrangler deploy`. Do not print the token.

Tisan source: branch `cursor/web-cli-0407` on `zenascapetown-code/tervory-tisan`, stacked on control-room / slim-app (`cursor/slim-app-0407`, PR **#44**) and Skala (`cursor/skala-0407`, PR **#43**). Control-room PR **#45** and CLI PR **#46** are merged. Intercept is skills-desk, then CLI, then control room, then leftover scoreboard, then recovered edge. Detail: `docs/WEB-CLI-2026-09-29.md`, `docs/CONTROL-ROOM-2026-09-29.md` and `docs/SITE-DEPLOY-2026-09-29.md`.

Target scoreboard (signed-in `/app`), one screen:

| Tile | Truth |
| --- | --- |
| Harvest | Idaho leftover 0 on ZA (parked). Owned-first on Boston (AK running). Utah sealed. `nationalDbWrite` false. No data-centre upload. |
| Tanks | Tisan / Base / Market Lab / Radix runners. AUTO off. Failover = next on the list if no funds or no connect. No ZA Tiger tank. |
| Market Lab | Perplexity only. DeerFlow under that tree. Upload+Go on this page. |
| Skala | `/app/skala`. Teach one named box. |
| Laptop | Interface only. Work stays on the VPS. Website CLI is on this page. |

Market Lab ingest on `/app` is the existing Upload+Go form. It stores code, markdown, links, PDF, Word, sheets, images, audio, and video (32 MiB). Learning Centre **Begin file-type training** teaches `read-markdown`, `read-pdf`, `read-word`, `read-code`, `read-link`, and `read-video` onto Market Lab only. Tisan PR **#45**/`#46`. Market Lab engine PR **#10** is on `main` `b2f7adc`. Drive ingest pin stays `38bd815`.

Tickets / studio stay 404. Do not rebuild the Grok ticket desk. No `data-live-probed="true"`.
