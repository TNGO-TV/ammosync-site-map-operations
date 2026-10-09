# Tervory AI — cleanup and standalone Cursor goal

Date: 2026-10-09. Written from live SSH on ZA (`dev.ammosync.co.za`) and Boston (`ammosync-us-boston`), plus GitHub.

## Geography (confirmed live)

| Face | Box | Job |
| --- | --- | --- |
| Tiger | Boston | Live pricing, scrape, field work. Locked. Do not signal. `hermes-tiger` exited. |
| Base | Boston | Search, discovery, enrichment. Harvest unit inactive. `nationalDbWrite` stays false. |
| Market Lab | ZA | Research only. Never skills. |
| Radix | ZA (browser also on Boston) | The browser. Box, deploy, keys stay here so there is no sixth face. GitHub cleaned 2026-10-09: leftover PRs closed, `main` same tree as live `05d1af5`. Do not rewrite `bin/tervory`. |
| Tisan | ZA | Mission Control / site Worker. Live tag `save/za-live-20261006` still `3f6eae94` (old checkout pin). GitHub `main` is `004f6db` (PR 69). Named live save `save/tervory-ai-live-20261009`. Worker deployed 2026-10-09 from the clone; live version `0be721b6-3043-4f4f-951a-8a08b4c08fe5` (no longer `f1c47879`). Live disk checkout stays `recovery/owner-instruct-lane-20261006` `3f6eae9`. |

AmmoSync, Shot Bonus, TNGo, Custom Nation stay other products. Tervory is the company. Owner 2026-10-09: this tidy is Tervory only. Shot Bonus and AmmoSync are tonight — do not delete those trees.

## What is dirty

- **ZA keepers proven 2026-10-09:** `tisan` `recovery/owner-instruct-lane-20261006` `3f6eae9`; `radix` `infra/hermes-command-puller-2026-09-20` `05d1af5`; `market-lab` `main` `b2f7adc`; `market-lab-ingest` `work/pricing-evidence-phase1` `38bd815` (Drive pin — do not overlay); `tervory-tiger` `main` `74d0830`; `tervory-browser` `codex/browser-worker-isolation` `e0fc160`; NOGIT keep: `tiger-owned-chromium`, `tervory-site`, `tervory-cleanup-preserved-20261003`. `tervory-infra` is not a keeper — Infra is Radix. The symlink farm was moved to `tervory-cleanup-preserved-20261009-leftovers/za-workspaces/tervory-infra`. Root leftover `tervory-infra.root-owned-20260925` still root (`ammosync` has no sudo). Do not wipe `/srv/tervory/recovery`. GitHub `main` is `004f6db`. Worker was deployed 2026-10-09 from `/home/ammosync/src/tisan-cx`, not from the live checkout.
- **Boston look-only proven 2026-10-09:** `tervory-base-search.service` inactive / system unit not-found. `hermes-tiger` Exited (0) 10 days. Denial tiger/base Exited (143) 5 days. Browser containers up 5 days: `tervory-task3-browser-tiger`, `tervory-task3-browser-client-tiger`, `tervory-task3-browser-base`, `tervory-task3-browser-client-base`. Did not start anything.
- **Boston disk identity 2026-10-09:** Live Base is `/srv/ammosync/workspaces/tervory-engine` `main` `692a43f`. Keep even with no git: `tervory-tiger`, `tiger-owned-chromium` (Hermes/skills homes). Named leftover git copies deleted 2026-10-09. Leftover Boston `workspaces/radix` (Base-search copy) and `workspaces/tervory-infra` moved to `/srv/tervory/tervory-cleanup-preserved-20261009-boston`. Browser-host files copied to `/srv/tervory/runtime/browser-host` before the move. Boston `/srv/tervory/workspaces` is now only `tervory-tiger` and `tiger-owned-chromium`. `tervory-browser` still running healthy. Live Base stays `/srv/ammosync/workspaces/tervory-engine` `main` `692a43f`. Shot Bonus and AmmoSync stay.
- **GitHub `tervory-tisan` leftover heads are gone.** Proven 2026-10-09 on ZA as `zenascapetown-code`. Tag `save/za-live-20261006` still points at `3f6eae94`. New source-only tag `save/tervory-ai-studio-20261009` points at `472234e`. Live checkout was not moved.
- **PR 39** is the full archive publication. Closed. Do not merge. Do not republish.
- **`tervory-browser` is private.** Proven `{ "private": true, "visibility": "private" }`.
- **`protect-main` rulesets** were created on the five face repos. Secret scanning returned 422 on these personal private repos — product limit, skip.
- **Other-face GitHub inventory** (ZA, 2026-10-09):
  - **Tiger leftover PRs 1–6 closed 2026-10-09.** Not merged. Ladder heads deleted. Only `main` remains. Did not start `hermes-tiger`.
  - **Base leftover PR 2 closed 2026-10-09.** Not merged. Only `main` remains. Did not start harvest.
  - **Radix leftover PRs closed 2026-10-09.** Closed #1, #10–#16, #18, #19 (not merged). PR 17 merged: GitHub `main` `aeffb68` has the same tree as live `05d1af5`. Ticket heads deleted. Keepers: `main`, `infra/hermes-command-puller-2026-09-20`, `infra/terminal-desk-2026-09-20`, tag `save/radix-live-20261009`. Workspace junk moved to `tervory-cleanup-preserved-20261009-radix`. Kept `config/` `hermes/` `runtime/` `skills/`. Tracked dirt restored to HEAD; local AUTO-off `bin/tervory` edit was not committed. Puller not restarted. Open PRs: none.
  - **Market Lab leftover PRs 2 / 3 / 9 closed 2026-10-09.** Archive and ticket heads deleted. Only `main` remains. Drive ingest pin `38bd815` not overlaid.
  - **Tisan merged `design/*` leftover heads deleted 2026-10-09.** Keepers: `main` `004f6db`, `recovery/owner-instruct-lane-20261006` (live disk pin). Open PRs: none.
  - **ZA leftover disk moved 2026-10-09** to `tervory-cleanup-preserved-20261009-leftovers`: ML backups, leftover src clones/scripts, then the `tervory-infra` symlink farm. Root-owned `tervory-infra.root-owned-20260925` still root (no sudo).
  - **Boston leftover `workspaces/radix` (Base-search copy) moved 2026-10-09** to `/srv/tervory/tervory-cleanup-preserved-20261009-boston`. Boston `workspaces/tervory-infra` moved there the same day after browser-host files were copied to `/srv/tervory/runtime/browser-host`. Boston workspaces keepers: `tervory-tiger`, `tiger-owned-chromium`. Shot Bonus left.
  - **Infra is Radix (2026-10-09).** No GitHub `tervory-infra` repo — only `tervory-radix`. ZA `workspaces/tervory-infra` gone. Boston `workspaces/tervory-infra` gone. ZA `tervory-infra-standing-health.timer` stopped and disabled. Standing-health `WorkingDirectory` is now `/srv/tervory/workspaces/radix`. ZA browser unit points at the missions-backend release compose, not an infra workspace. Pullers not restarted. `bin/tervory` not rewritten. Live Tisan not moved.

## Cleanup rules

Keep:

- Tag `save/za-live-20261006`
- Branch `recovery/owner-instruct-lane-20261006` until the next named live save
- Branch `design/app-hero-doors-20261007` (PR 1 in DESIGN-CX, not deployed)
- `/srv/tervory/recovery/` receipts
- Five face repos: `tervory-tisan`, `tervory-base`, `tervory-tiger`, `tervory-radix`, `tervory-market-lab`
- Radix as infra. There is no sixth face.

Do not:

- Recreate `workspaces/tervory-infra`. Infra is Radix.
- Merge leftover Radix tickets (already closed). Do not rewrite live `bin/tervory`
- Merge or reopen Tisan PR 39
- Deploy design PRs
- Start `hermes-base` or `hermes-tiger`
- Enable Teach (skill-copy). Instruct/chat stays on
- Flip `nationalDbWrite`
- Wipe ZA/Boston disk trees until a second named inventory (Task A already deleted 27 of 48 staged)

Close (stale vs live `0a238ca`, leftover ticket PRs):

- tisan #1, #2, #3, #5, #14, #39, #40, #41, #42, #49, #50

GitHub Pro safety (done on ZA as owner, 2026-10-09):

1. Protect `main` on all five Tervory repos: rulesets created.
2. Secret scanning: 422 on personal private repos — skip.
3. `tervory-browser` private: done.
4. Leftover remote heads deleted on all five face repos. Those deletes remove GitHub branch *names* only. They do not wipe Hermes homes, box skills, or learning memory on ZA/Boston. Disk trees are still there. Boston units proven dark. Next: named Boston disk inventory, then ZA disk inventory. Do not wipe trees yet.

## Standalone Cursor-like Tervory

The Oct 6 sit said “five doors, no Cursor face.” That is superseded. Cline is the owner’s own development tool. The product goal is Tervory itself: chat, files, and tools on a named face, leave and reopen — the same loop as this Cloud Agent session. Not an AmmoSync page. Not “use Cline.”

Same five computers. One owner login. One control room that works like Cursor:

1. Chat / Instruct on a named face
2. Files on that box
3. Tools the face is allowed to run
4. A running agent you can leave and reopen
5. No Teach, no Tiger signal, no harvest restart unless you name it

Build order 0–10 completed on GitHub. Tasks 11–20 completed 2026-10-09. Owner named deploy at 17.

| Task | Result |
| --- | --- |
| 0 | Tank AUTO by task; Market Lab Perplexity only. PR 60 merged. |
| 1 | DESIGN-CX PR 1 hero at the five doors. PR 59 merged. |
| 2 | Door next-step labels. PR 61 merged. |
| 3 | Rail + crumb say Control room. PR 62 merged. |
| 4 | `GET`/`HEAD /overview` 302 to `/app`. PR 63 merged. |
| 5 | Hash office stays unwired. PR 64 merged. |
| 6 | Reader multi-teach refused in source; Teach-shaped copy dropped. PR 65 merged. Live Worker 403s that form after authorize once deployed. |
| 7 | Tiger stays locked on the Tiger overview; fleet row asserted in the main column. PRs 66 and 67 merged. |
| 8 | Cline customized as Tervory AI CLI (`ops/tervory-ai-cli`, `src/tervory-studio.ts`). Not `bin/tervory`. |
| 9 | Each `/app/{face}` door opens that studio scoped to one face. PR 68 merged. |
| 10 | Named save `save/tervory-ai-studio-20261009` at `472234e`. Live tag `save/za-live-20261006` still `3f6eae94`. |
| 11 | `tervory-ai` on ZA at `/srv/tervory/tools/tervory-ai` and `~/.local/bin/tervory-ai`. |
| 12 | `--files` lists each face workspace. Tiger `writable=false`. |
| 13 | Leave/reopen box sessions in `~/.tervory-ai/sessions/{face}`. |
| 14 | Tisan studio turn: list files, leave, reopen. No paid model. Teach off. |
| 15 | Market Lab AUTO picks Perplexity; other providers blocked. |
| 16 | PR 69: web studio shows `--files` and `--reopen`. Hash office stays unwired. |
| 17 | Named deploy from the clone at `004f6db`. Worker is no longer `f1c47879`. Live disk checkout not moved. |
| 18 | Live `GET`/`HEAD /overview` 302 `/app`. `/app` signs in. Unsigned `POST /app` is 401, not a Teach 303. Signed-in studio HTML needs owner Google login. |
| 19 | Tag `save/tervory-ai-live-20261009` → `004f6db`. `save/za-live-20261006` still `3f6eae94`. |
| 20 | Owner pressed Save. Config-change build `bld-20261009-adf82a66-b501-43fa-b4e4-ed5b9e4ba0ff` SUCCEEDED (env version `2179419`). Hop key is on that snapshot. `ops/materialize-vps-ssh.sh` is still only on this branch, not `main`. This running agent does not change. New agents use the saved build. Secret `VPS_SSH_PRIVATE_KEY` stays on this run. Root-owned leftover `/srv/tervory/workspaces/tervory-infra.root-owned-20260925` left for root. |
| R | Radix cleaned 2026-10-09. Leftover PRs closed. `main` same tree as live `05d1af5`. Junk preserved. Puller not restarted. |
| L | Leftovers closed 2026-10-09: Tiger 1–6, Base 2, Market Lab 2/3/9, Tisan `design/*` heads. Five-face open PRs = 0. Disk leftovers preserved. Root-owned tree still root. |
| I | Infra is Radix. `tervory-infra` workspaces moved on ZA and Boston. Units retargeted to Radix / release compose / `runtime/browser-host`. No sixth face. Root-owned leftover still root. |
| P | Product plan 2026-10-09: Tervory is the product. Case studies remain as idea benches. Cursor leftover on `/app` is the bullshit to strip. See `docs/TERVORY-AI-PRODUCT-PLAN-2026-10-09.md`. |
| B | Build plan 2026-10-09: Cursor-style partner rates, Tervory product and agents, computers in order, Radix is the browser. See `docs/TERVORY-AI-BUILD-PLAN-2026-10-09.md`. |
| D | Surfaces plan 2026-10-09: website, Windows then Mac desktop, iPhone and Android. One account. See `docs/TERVORY-AI-CLIENT-SURFACES-PLAN-2026-10-09.md`. |
