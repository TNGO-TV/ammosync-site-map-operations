# Fleet cleanup — 29 September 2026

Idaho is still running. Tiger was not signalled. `nationalDbWrite` is false.

National picture is **not Postgres**. It is the remainder board JSON:

- Local (ZA canonical): `/srv/tervory/runtime/scorecards/remainder-board.json`
- R2: `board/remainder-board.json`
- Edge: `https://tervory-api.ammosync.co.za/job-snapshot/api/board/remainder`
- Harvest batches: `/srv/tervory/runtime/base-search/`
- Publish (do not run unless asked): `node /srv/tervory/workspaces/tervory-infra/bin/auto-publish-pack-c.mjs`

Boston and ZA copies of that JSON share SHA256 `a132595786376ba903f159651a70bfad4db6f1f9b7a74ebe8b9102649038e590`.

## What was asked

1. Tiger and Base entirely inside Boston, closed boxes, skills pack, mission-ready. Base keeps the current enrichment run.
2. Market Lab, Radix, Tisan with skills and learning memory on ZA.
3. Cline and DeerFlow ready to deploy inside **Skala**.
4. Hermes skills filled in **Skala**.
5. All source consolidated and backed up in full on **both** VPS locations.
6. Complete honest breakdown on tervory.com of where we are on launching agents onto missions.
7. All API keys and the secrets folder backed up on **both** VPS locations.

## Status

| Item | Status | Where |
| --- | --- | --- |
| 1 Boston Tiger + Base closed boxes | **Not a live move.** Harvest + Tiger runner left running on Boston. Hermes `data/` copied into **backup trees only**. ZA `hermes-tiger` container still up. No ZA Tiger mission-tank. | Boston live; backups dual |
| 2 ZA ML / Radix / Tisan skills + memory | **Homes stay on ZA.** Skills trees + Hermes learning tars + Market Lab sqlite/ingest are in the ZA origin backup and (once the pull finishes) on Boston as `*-from-za`. Not merged into Boston live homes. | ZA live; backups dual |
| 3 Cline + DeerFlow in Skala | **In git.** Seed bodies + catalog. Not on live tervory.com until Worker deploy. Cline tool DBs snapshotted on ZA. | Tisan PR; ZA sqlite backup |
| 4 Hermes methods in Skala | **In git.** `hermes-mission`, `hermes-closed-box`, `hermes-teach-one`. Same deploy gate. | Tisan PR |
| 5 Dual-VPS Tervory source backup | **Done for Tervory trees.** Origin + cross copies on both boxes. Not a clone of every LOKD/shot-bonus/tngo tree. | `/srv/tervory/backups/` |
| 6 Honest launch breakdown on tervory.com | **In git, not live.** `/where-we-are` is **404** on production until wrangler deploy. `/app/launch` is owner-gated. | Tisan PR |
| 7 Dual-VPS secrets copy | **Done (0700).** Boston 14 secret files on both boxes; ZA 42 secret files on both boxes. Nothing printed or committed. | `/srv/tervory/backups/secrets-2026-09-29*` |

Tisan PR: https://github.com/zenascapetown-code/tervory-tisan/pull/40
Tisan branch: `cursor/fleet-cleanup-launch-0407`.

## Where app data actually lives

- Custom Nation / Shot Bonus / LOKD app data → Cloudflare D1 (+ R2). Not on these VPS sqlite files.
- Business records → Odoo.
- Tervory Base national picture → remainder-board JSON on ZA disk + R2 + job-snapshot edge. Not Postgres. `nationalDbWrite` stays false.
- Also Tervory on Cloudflare: R2 **Skala** (binding `SKALA`; bucket still physically `skills-library` until Cloudflare rename), `tervory-uploads`. Face Workers keep their own R2/D1 bindings (`tervory-*-dev`). Those bindings were **not** exported from this pass.

## Disk trees that were backed up (29 Sep)

Boston origin `/srv/tervory/backups/source-2026-09-29/` (~128M) plus `secrets-2026-09-29/` (0700):

- Tervory workspaces, releases, skills, Base engine pin, runtime notes
- Harvest batches `/runtime/base-search/` (read-only copy; Idaho unit left running)
- Remainder board `/runtime/scorecards/`
- SQLite snapshots via Python backup API: Tiger `turns.sqlite3`, tank `health.sqlite3`
- Tiger Hermes `data/` into `learning-hermes/` (backup only)
- `/srv/tervory/secrets` names+mode+size only in manifests

ZA origin `/srv/tervory/backups/source-2026-09-29/` (~4.3G) plus `secrets-2026-09-29/` (0700):

- Tervory workspaces (Market Lab, Radix, Tisan, Tiger checkout, site pin), releases, skills, hermes-agent skills
- `ammosync` Tervory/Market Lab checkouts
- Tisan `training/` (already inside the Tisan workspace tree)
- `tank-private-migrated-20260928`
- Market Lab learn sqlite + `/runtime/market-lab-ingest/` (ingest `production.env` also copied into the secrets backup)
- Remainder board + ZA copy of harvest batches
- Cline `sessions.db` / `teams.db` snapshots
- Hermes learning tars (Tisan, Radix, Market Lab, Tiger, Base engine, site) in `learning-hermes/*.tgz` mode 600
- `/srv/tervory/secrets` into the secrets tree only

Cross copies finished 2026-09-29T06:36:33Z:

- ZA: `source-2026-09-29-from-boston` (128M) and `secrets-2026-09-29-from-boston` (14 files)
- Boston: `source-2026-09-29-from-za` (4.3G) and `secrets-2026-09-29-from-za` (42 files)

Not dual-copied (inventoried, left on home box): LOKD clones, tngo trees, Custom Nation 21G, Shot Bonus candidate farms, ZA `runtime/cloudflare-dev`.

## Live processes (not touched)

Boston harvest PID 567319 `ffl-state-rollout-ladder-id-2026-09-29`. Tiger runner PID 217047, session has **no active job**. ZA Base harvest unit inactive. ZA mission tanks for Base / Market Lab / Radix / Tisan running. `tervory-hermes-mission-reply-base.service` remains failed; not restarted.

Handover note SHA256 still `36529babf3a6fdd7ee03750bf46c80f584fcbc7c99f5943977e549f83ff41542` on both boxes.

## Mission-launch verdict

**Not ready to launch agents onto customer missions.**

Proven on 28 Sep: Tisan, Base, Market Lab, Radix ordinary-file missions. Tisan, Base, Market Lab live Stop + same-session resume. Tiger baseline ordinary-file correction. Encrypted private-learning canary. National DB write off.

Not proven: Tiger owner-UI ordinary-file workflow; Tiger live Stop/resume; public self-serve launch; finished closed-box homes; Cline/DeerFlow as running workers.

Open harvest item from the VPS note: Boston batch `base-search-4b5bc126` failed `EXTRACTION_FAILED` at 0 processed while Idaho’s unit stayed active. Do not reseal Utah. Do not stop the run.

## Hard locks still in force

- Do not signal Tiger.
- Do not take Boston harvest away from Idaho.
- Do not reseal Utah.
- Do not write the national database (`nationalDbWrite` false). Do not run auto-publish unless asked.
- Do not start a ZA Tiger mission-tank.
- Do not merge backup Hermes/learning trees into live homes on the other box.
- Do not commit secrets.
