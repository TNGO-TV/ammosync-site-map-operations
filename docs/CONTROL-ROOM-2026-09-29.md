# Control room + Market Lab ingest — 29 September 2026

The Market Lab ingestion funnel did not disappear. It was built 19 Sep (`0ed3418`, Upload + Go). The overview desk hid the form behind **Add research material** → `/app/market-lab/new`. The ZA puller never stopped.

## Where it is

| Piece | Place |
| --- | --- |
| Upload + Go form | `/app` control room and `/app/market-lab` (form restored on overview) plus `/app/market-lab/new` |
| Client | `/app/market-lab-ui.js` — POST `/api/market-lab/upload` then `/api/market-lab/jobs/:id/go` |
| Worker store | `src/data/market-lab.ts` `createMarketLabJob` / `goMarketLabJob` (R2 `UPLOADS`, KV `JOBS`) |
| ZA puller | collector PID 1141, observer PID 1145 from `/srv/tervory/runtime/market-lab-ingest/package/` |
| Learn command | `pnpm market-lab:learn` on the handoff. Worker does not crawl. `nationalDbWrite` stays false. |

## What `/app` is now

Tisan `cursor/control-room-0407` (`0dbf92e`) wrangler-deployed to Worker `tervory-site` version `861eeeb5-b615-4044-a3da-fd63de1de3f3`.

1. Control room (standing-truth tiles stay).
2. Terminal — existing mission chat (`/api/projects`) to instruct one named agent.
3. Boston or ZA box choice (recorded in the page; this Worker does not SSH or probe).
4. Market Lab ingest — the same Upload + Go funnel. File, website list, or notes.
5. Learning Centre — Skala add/teach, plus **Begin file-type training** onto Market Lab only.

## File types the funnel accepts (32 MiB)

Code, markdown/text, HTML, JSON/YAML, PDF, Word/OpenDocument/RTF, PowerPoint, Excel, images, audio, video. Website lists paste into notes and store as `research-notes.txt`. Executables stay rejected.

Reader methods (Skala → Teach Market Lab only): `read-markdown`, `read-pdf`, `read-word`, `read-code`, `read-link`, `read-video`.

Sign in on `/app` and press **Begin file-type training** to add those methods to Skala and Teach them onto Market Lab only.

Market Lab engine (`pnpm market-lab:learn`) now starts reading those types: quoted source, Word XML, listed URLs (recorded, not fetched here; citations use locator type `file` so the ladder can persist them), video containers without invented speech. PDF still uses the existing sealed parser. Draft: https://github.com/zenascapetown-code/tervory-market-lab/pull/10 — do not merge unless asked. ZA Drive collector stays on pinned `38bd815`; do not overlay PR #10 onto that tree.

## Still locked

Do not merge Tisan PR **#44** or **#45**, or Market Lab PR **#10**, unless asked. Do not signal Tiger. Do not write `nationalDbWrite`. Do not reseal Utah. Idaho owned-first stays on ZA until leftover 0, then the box shifts to Boston. Do not start Browser/Artisan.
