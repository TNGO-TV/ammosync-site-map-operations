# Tervory AI — cleanup and standalone Cursor goal

Date: 2026-10-09. Written from live SSH on ZA (`dev.ammosync.co.za`) and Boston (`ammosync-us-boston`), plus GitHub.

## Geography (confirmed live)

| Face | Box | Job |
| --- | --- | --- |
| Tiger | Boston | Live pricing, scrape, field work. Locked. Do not signal. `hermes-tiger` exited. |
| Base | Boston | Search, discovery, enrichment. Harvest unit inactive. `nationalDbWrite` stays false. |
| Market Lab | ZA | Research only. Never skills. |
| Radix | ZA | Box, deploy, keys, wire. Do not merge. Do not change `bin/tervory`. |
| Tisan | ZA | Mission Control / site Worker. Live tag `save/za-live-20261006` at `3f6eae94`. GitHub `main` is `0a238ca` (PR 58). Worker `f1c47879` was not redeployed on that merge. |

AmmoSync, Shot Bonus, TNGo, Custom Nation stay other products. Tervory is the company. Owner 2026-10-09: this tidy is Tervory only. Shot Bonus and AmmoSync are tonight — do not delete those trees.

## What is dirty

- **ZA keepers proven 2026-10-09:** `tisan` `recovery/owner-instruct-lane-20261006` `3f6eae9`; `radix` `infra/hermes-command-puller-2026-09-20` `05d1af5`; `market-lab` `main` `b2f7adc`; `market-lab-ingest` `work/pricing-evidence-phase1` `38bd815` (Drive pin — do not overlay); `tervory-tiger` `main` `74d0830`; `tervory-browser` `codex/browser-worker-isolation` `e0fc160`; NOGIT keep: `tiger-owned-chromium`, `tervory-infra`, `tervory-site`, `tervory-cleanup-preserved-20261003`. ZA leftover ticket dump is done except `tervory-infra.root-owned-20260925` (`ammosync` has no sudo). Live keepers remain: `tisan`, `radix`, `market-lab`, `market-lab-ingest` (`38bd815`), `tervory-tiger`, `tiger-owned-chromium`, `tervory-infra`, `tervory-browser`, `tervory-site`, `tervory-cleanup-preserved-20261003`, plus two Market Lab backups. Do not wipe `/srv/tervory/recovery`. Next named build: DESIGN-CX PR 1. Do not deploy.
- **Boston look-only proven 2026-10-09:** `tervory-base-search.service` inactive / system unit not-found. `hermes-tiger` Exited (0) 10 days. Denial tiger/base Exited (143) 5 days. Browser containers up 5 days: `tervory-task3-browser-tiger`, `tervory-task3-browser-client-tiger`, `tervory-task3-browser-base`, `tervory-task3-browser-client-base`. Did not start anything.
- **Boston disk identity 2026-10-09:** Live Base is `/srv/ammosync/workspaces/tervory-engine` `main` `692a43f`. Keep even with no git: `tervory-tiger`, `tiger-owned-chromium` (Hermes/skills homes). Leave `radix`, `tisan`, `tervory-infra`, `tervory-boston-placement-build-20261003`, `tervory-task4-delivery-b05275cc` until a contents look. Named leftover git copies deleted 2026-10-09: `tervory-boston-private-browser-20261003`, `tervory-task10-base-learning-replay-20261004`, `tervory-task10-github-handover-20261004`, `tervory-task10-runtime-integration-20261004`. Boston leftover Tervory ticket trees deleted. Remaining `/srv/tervory/workspaces`: `radix` (Base-owned-first + `base-search` with `skills` — keep), `tervory-infra` (browser-host compose/systemd — keep; Boston browsers are up), `tervory-tiger`, `tiger-owned-chromium`. Live Base stays `/srv/ammosync/workspaces/tervory-engine` `main` `692a43f`. Shot Bonus and AmmoSync stay. Next: ZA disk inventory.
- **GitHub `tervory-tisan` leftover heads are gone.** Proven 2026-10-09 on ZA as `zenascapetown-code`: only `main`, `recovery/owner-instruct-lane-20261006`, and `design/app-hero-doors-20261007` remain. Tag `save/za-live-20261006` still exists (`refs/tags/save/za-live-20261006`).
- **PR 39** is the full archive publication. Closed. Do not merge. Do not republish.
- **`tervory-browser` is private.** Proven `{ "private": true, "visibility": "private" }`.
- **`protect-main` rulesets** were created on the five face repos. Secret scanning returned 422 on these personal private repos — product limit, skip.
- **Other-face GitHub inventory** (ZA, 2026-10-09):
  - **Tiger leftover GitHub heads deleted.** Proven: `main` plus the M2–M8 ladder (`agent/tiger-m2`…`m5`, `cursor/owned-browser-skill-e2d8`, `cursor/us-chromium-ssh-path-8972`). Open PRs 1–6 still open. Live box stays dark: do not start `hermes-tiger`.
  - **Base leftover ticket heads deleted.** Proven: only `main` and open PR 2 (`cursor/m22-fetch-failed-retry-cc65`) remain.
  - **Radix leftover ticket heads deleted.** Proven: `main`, live `infra/hermes-command-puller-2026-09-20`, `infra/terminal-desk-2026-09-20`, and every open-PR head remain. Open PRs 1 and 10–19 stay unmerged.
  - **Market Lab leftover heads deleted.** Proven: `main`, five `archive/*` heads, and open PRs 9 / 3 / 2 remain.

## Cleanup rules

Keep:

- Tag `save/za-live-20261006`
- Branch `recovery/owner-instruct-lane-20261006` until the next named live save
- Branch `design/app-hero-doors-20261007` (PR 1 in DESIGN-CX, not deployed)
- `/srv/tervory/recovery/` receipts
- Five face repos: `tervory-tisan`, `tervory-base`, `tervory-tiger`, `tervory-radix`, `tervory-market-lab`

Do not:

- Merge Radix
- Merge or reopen PR 39
- Deploy design PRs
- Change `bin/tervory`
- Start `hermes-base` or `hermes-tiger`
- Enable Teach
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

Build order (no deploy until you say deploy):

1. Close leftover PRs and protect `main` — done. Leftover remote heads deleted on all five face repos. Tiger live box stays dark. Boston look-only next, then named disk inventory. No deploy.
2. DESIGN-CX PR 1 opened as tervory-tisan #59 (`design/app-hero-doors-20261007` `8cd834b`). Hero now names the five doors. Live Tisan stays `recovery/owner-instruct-lane-20261006` `3f6eae9`. Do not deploy. Do not edit the live checkout.
3. Tervory AI CLI is **customized Cline**. Hard lock: Market Lab is Perplexity only. Every other face AUTO-picks from Tank: what is available and what the task needs (a database check does not get Astra High). Current `clineTankSelection` still rejects `auto`/`default` and requires an explicit model id — that contract has to change. Do not invent a second CLI. Do not edit Radix `bin/tervory`.
4. Each door opens that studio scoped to its box
5. Delete dead hash offices (`html-overview`, unwired `#tab` MC) after the studio is the only home

Live Worker stays `f1c47879` until a named deploy.
