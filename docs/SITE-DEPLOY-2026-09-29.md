# Live `tervory-site` deploy — 29 September 2026

Owner named wrangler-deploy of GitHub Tisan `cursor/slim-app-0407`. Closing the VSCodium window was not a stop. Idaho ZA owned-first and `hermes-tisan` stayed running.

## What is live

| | |
| --- | --- |
| Worker | `tervory-site` id `8480b801af654c6fb20b4a34c86dd1f5` |
| Account | `d7000a5708fdeb67be6e21ee40e9105e` |
| Version | `861eeeb5-b615-4044-a3da-fd63de1de3f3` (control room). Earlier slim-app scoreboard was `a86f2cd4-cd63-487c-a1b1-dd73886e3224`. |
| Source | ZA `/srv/tervory/workspaces/tisan` = GitHub `cursor/control-room-0407` `0dbf92e` (stacked on slim-app). |
| Command | `npx wrangler deploy` (wrangler 4.34.0). Token from `/srv/tervory/secrets/cloudflare_api_token`. Value not printed. |
| Not used | `tervory deploy tisan` (still refused) |
| PR | Tisan **#44** and **#45** still draft. Do not merge unless asked. |

Bindings kept: KV `JOBS`, R2 `UPLOADS` / `SKALA` / `SKILLS_LIBRARY`. Existing Worker secrets were not rewritten.

## `/app`

Exact signed-in `/app` is the control room (`id="mc-control-room"`) with standing-truth tiles (`id="mc-scoreboard"`). Fleet desks stay recovered. Harvest tile copy: Idaho runs ZA owned-first; Boston ladder stopped; Utah sealed; `nationalDbWrite` false. No `data-live-probed="true"`. Market Lab ingest on this page accepts code, markdown, links, PDF, Word, and video.

Nav rewrite: Skills → Skala (`withSkalaName`), Command → Scoreboard.

## Checks (signed-out)

| URL | Result |
| --- | --- |
| `https://tervory.com/healthz` | 200 `{"ok":true,"service":"tervory-site","uploadUi":true}` |
| `https://tervory.com/app` | 302 `/auth/sign-in?return_to=%2Fapp` |
| `https://tervory.com/` | 200 |
| workers.dev `/healthz` | 200 same JSON |

Signed-in scoreboard needs the owner session. Live Worker bundle contains `mc-scoreboard`, `Idaho runs ZA owned-first`, `Boston ladder stopped`, `withSkalaName`.

Tisan tests: 122 pass, 0 fail. Typecheck clean.

## Left running

- Idaho owned-first node `1521435` (`--state ID --out /srv/tervory/checkpoints/2026-09-29-base-m23-id-owned-first --resume`)
- `hermes-tisan` (started 2026-09-29T11:34:48Z)

## Still locked

Do not signal Tiger. Do not write `nationalDbWrite`. Do not reseal Utah. Do not wrangler-deploy from the archived `mc-notes` tree. Do not start Browser/Artisan. Do not spawn African/Euro. Do not merge Tisan PR **#44** or **#45**, or Market Lab PR **#10**, unless asked.
