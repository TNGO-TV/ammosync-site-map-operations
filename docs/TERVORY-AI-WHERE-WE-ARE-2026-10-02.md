# Tervory AI — where we are and where the files are

**2 October 2026 20:40Z.** Owner report. Paste this file into a new thread.

This is the map of the live system: the public edge, the two boxes, the five faces, harvest, keys (names only), git, and ventures. It is **not** a deploy order and **not** a harvest start.

This Cloud Agent **could not SSH** Boston or ZA. Hostname `boston` does not resolve here. `ammosync@2.25.250.28` returns `Permission denied (publickey)`. There is no `/srv/tervory` on this pod and no connected self-hosted worker. Live public endpoints and Cloudflare Worker metadata were re-checked today. Box units, harvest PIDs, and secret-file listings are last SSH-proven facts, dated in each section.

**This checkout is older.** The git copy of this report sits on `cursor/tervory-ai-report-0407` (branched from `cursor/handover-2026-09-29-0407` at `7a3ffea`). The latest harvest and hard-save docs live on GitHub `cursor/base-owned-next-0407` at `bc9792e` and `cursor/hard-save-0407`. Read those branches for the receipts this checkout does not hold.

---

## Snapshot (today)

| Surface | State today |
| --- | --- |
| Public site | `https://tervory.com/healthz` → `{"ok":true,"service":"tervory-site","uploadUi":true}` (HTTP 200, 2026-10-02T20:40:18Z) |
| Apex | `https://tervory.com/` HTTP **200** |
| Owner desk | `https://tervory.com/app` HTTP **302** → `/auth/sign-in?return_to=%2Fapp` (Google login) |
| Public `/where-we-are` | HTTP **404** (still not shipped) |
| Remainder board as a public path | `https://tervory.com/board/remainder-board.json` HTTP **404** (R2 object is not a public site path) |
| Worker | `tervory-site` id `8480b801af654c6fb20b4a34c86dd1f5`, last Cloudflare modify **2026-09-29T22:42:45Z** |
| Live version (last SSH/deploy) | `c1bfa388-c590-4021-9ec6-bf6c827dbf01` from Tisan `cursor/site-instruct-0407` `dfb9cf3` (draft PR **#48**) |
| Tisan `main` | `83416f0` (merged PR **#47**). GitHub `main` still does **not** match the live Worker. |
| Shot Bonus | `https://shotbonus.com/` HTTP **200**. Worker `shot-bonus` id `1e2a25f2be7348f2af5191f52f7eca30`, last CF modify **2026-10-01T15:27:03Z** |
| Custom Nation | Worker `custom-nation` id `1979d6bf15254e95b1051d9324077337`, last CF modify **2026-10-02T20:38:07Z**. Cause not inspected from this pod. |
| Harvest | Last SSH proof **30 Sep 22:18Z**: Arizona owned-first **started** (~12 / 2580). **Do not claim AZ finished.** |
| Boston harvest unit | Last known **inactive**. Do not start it. |
| Codex JWT | Last known expiry `2026-10-02T12:01:41Z`. Treat as **expired** unless the owner re-logins ChatGPT. Do not pay an agent to test it. |
| This agent | No SSH. Did not signal Tiger. Did not start harvest. Did not print secret values. |

Customer-facing today: Google sign-in → `https://tervory.com/app`. That is the owner desk. Public FFL-dealer launch is planned **April 2027**.

---

## Hard locks (still in force)

- Do **not** signal Tiger. Instruct with worker tiger is `tiger_locked` (403).
- Do **not** restart Boston `tervory-base-search.service` (the looping Idaho ladder).
- Do **not** reseal Utah. UT leftover unique keys already hit 0; the board row was patched.
- `nationalDbWrite` is **false**. AmmoSync Site Tervory slots stay `nationalDbWrites: "forbidden"`.
- Do not start a ZA Tiger mission-tank.
- Do not start exited Hermes (`hermes-base`, `hermes-radix`, `hermes-market-lab`, Boston `hermes-tiger`).
- Do not overlay Drive ingest pin `38bd815`.
- Do not merge leftover Tisan ticket-studio PRs (#42 #41 #40 #39 #14 #5 #3 #2 #1).
- Do not merge Tisan **#48** until the owner names it. Live Worker is already that branch via wrangler-deploy.
- Do not set `JOB_SNAPSHOT_BOSTON_BASE_URL` until a real Worker-reachable HTTPS URL exists.
- Do not paid Grok/Codex “connection test.” Catalog GET is allowed.
- AUTO stays off. Cline-tisan stays DeepSeek. Market Lab stays Perplexity.
- Laptop is glass. Faces never share live skills. **Skala → Teach → one named box.**
- Do not spawn African or Euro editions from this note.
- Do not copy keys, private learning, or histories between faces.
- Earlier full archive (credentials included) remains https://github.com/zenascapetown-code/tervory-tisan/releases/tag/full-handover-20260928. Do not republish it. Do not extract it into this repo.

---

## Two boxes

| Box | Host | SSH | Home of |
| --- | --- | --- | --- |
| Boston | `ammosync-us-boston.hstgr.cloud` | `ammosync@2.25.250.28` | Base, Tiger, Shot Bonus, AmmoSync, TNGo |
| ZA | `dev.ammosync.co.za` | `ammosync@41.222.36.225` | Market Lab, Radix, Tisan, Custom Nation, LOKD |

Hop Boston→ZA with `IdentitiesOnly=yes` `ControlMaster=no` key `/home/ammosync/.ssh/ammosync_vps_box_ed25519`. This Cloud Agent cannot hop. Direct ZA SSH from this pod is publickey-denied.

Boston copies of worker trees are **not** git repos unless a later SSH note says otherwise. Public HTML stays on Cloudflare Workers. Do not point `ammosync.com` or `tervory.com` at VPS nginx. Boston nginx was last known inactive. Boston has no public `:443`.

---

## Live edge — tervory.com

| | |
| --- | --- |
| Worker | `tervory-site` `8480b801af654c6fb20b4a34c86dd1f5` |
| Version (last deploy) | `c1bfa388-c590-4021-9ec6-bf6c827dbf01` |
| Source | Tisan `cursor/site-instruct-0407` `dfb9cf3` (draft PR **#48**) |
| `main` land | PR **#47** `83416f0`, earlier wrangler version `b8ad3930` |
| Deploy command | From the **ZA** Tisan checkout: `npx wrangler deploy --name tervory-site` |
| Owner login | **Google**, not Tank (`src/auth.ts`) |
| Drive pin | `38bd815` |

Signed-in `/app` last proven **29 Sep**: instruct Tisan replied `Tisan desk is live.`; Boston radio 503 `boston_desk_unavailable`; Upload+Go job `ml-20260929t224316z-c5599971` handoff pending; `?trained=readers` taught six readers onto Market Lab only.

Workers Builds for `tervory-site` is empty (0 builds). Deploys were wrangler from ZA, not Cloudflare Builds.

### Owner desk routes

| Path | What it is |
| --- | --- |
| `/app` | Control room: standing-truth tiles, ZA bash PTY, instruct, box choice, Upload+Go, Learning Centre |
| `/app/data-centre` | Remainder board UI (owner-gated) |
| `/app/market-lab` and `/app/market-lab/new` | Market Lab ingest |
| `/app/skala` (`/app/skills` alias) | Method store desk |
| `/api/instruct` | Queue a turn → KV → ZA puller |
| `/api/cli/pty` | ZA real bash WebSocket |
| `/api/cli/run` | One-shot CLI |
| `/api/market-lab/upload` then `/api/market-lab/jobs/:id/go` | Upload+Go |
| `/auth/sign-in` | Google |

Board API `https://tervory-api.ammosync.co.za/job-snapshot/api/board/remainder` is token-gated (unsigned GET 401). Do not treat a 401 as a missing board.

---

## The five faces

Isolation does not change: faces never share memory, history, keys, or a live skill. The only legal path is **Skala → Teach → one named box**. Tank is fuel. The laptop is glass.

### Tisan — ZA — site builder and owner desk face

| | |
| --- | --- |
| Job | Build and host tervory.com; answer owner instruct |
| Closed box | ZA `/srv/tervory/workspaces/tisan` |
| Git | https://github.com/zenascapetown-code/tervory-tisan |
| Live checkout ref | `cursor/site-instruct-0407` `dfb9cf3` |
| `main` | `83416f0` |
| Hermes | `hermes-tisan` Up since `2026-09-29T11:34:48Z` (last known; do not restart) |
| Hermes home | that tree’s `hermes/data` → container `/opt/data` (`HERMES_HOME`) |
| Cline | ZA `cline-tisan` only (`-P deepseek`, cwd Tisan, isolated data dir) |
| VSCodium | Remote-SSH ZA Tisan workspace. Laptop does not hold the tree. |
| Not | Base harvest, Tiger, Market Lab memory, FFL rows |

How work reaches it: owner types English on `/app` with worker **Tisan**. Worker queues KV `hermes-mission/v1/turn/{id}` and `…/inbox/{worker}`. ZA `tervory-instruct-puller.service` polls and `docker exec`s **running** `hermes-tisan` only. Proven 29 Sep: reply `Tisan desk is live.` (~56s).

`tervory deploy tisan` still dies. Do not deploy from archived `mc-notes`.

### Base — Boston home — national picture and owned-first harvest

| | |
| --- | --- |
| Job | Remainder board + owned-first FFL / own-site discovery |
| Engine | Boston `/srv/ammosync/workspaces/tervory-engine` |
| GitHub `main` | https://github.com/zenascapetown-code/tervory-base `692a43f` — **not** the live harvest binary |
| CLI | `/srv/tervory/workspaces/radix/bin/base-owned-first` (ops git: `ops/za/bin/base-owned-first`, helper `ops/za/lib/base-owned-first.py`) |
| Engine file | Boston `owned-first.mjs` (ops git: `ops/boston/engine/owned-first.mjs`) |
| LEARN trail | `/srv/tervory/runtime/base-owned-first/LEARN.md` |
| Looping unit | `tervory-base-search.service` **inactive**. Do not start it. |
| Hermes | `hermes-base` exited. Instruct `box=za` is `base_lives_on_boston`. |
| Local desk | Boston `tervory-web-cli-pty.service` `127.0.0.1:8780`, cwd `tervory-engine`. Worker cannot reach it (no :443) → `boston_desk_unavailable`. |
| Brave / Places | off / off |
| National DB | `nationalDbWrite` **false** |

Data (dealer rows, board JSON) is an AmmoSync/Base field of study, not a Tervory skill. Methods may go to Skala, then Teach onto **this** Base only.

### Tiger — Boston home — price / mission runner

| | |
| --- | --- |
| Job | Priced watches and mission work |
| Git | https://github.com/zenascapetown-code/tervory-tiger |
| ZA checkout (last known) | `/srv/tervory/workspaces/tervory-tiger` `main` `74d0830` |
| Boston Hermes | `hermes-tiger` Exited |
| ZA Hermes | `hermes-tiger` Up (pre-existing; not a new signal) |
| ZA mission-tank | **None** by design |
| Instruct | `tiger_locked` |
| Runner | Boston has historically had `tervory-mission-runner-tiger.service`. Re-read session `/srv/tervory/runtime/tank-adapter/tiger.json` on SSH before claiming a job. |

Do not signal Tiger from helpers. A real shell on Boston may if the owner types it.

### Market Lab — ZA — research ingest

| | |
| --- | --- |
| Job | Owner-supplied material → research. Fuel is **Perplexity only**. |
| Git | https://github.com/zenascapetown-code/tervory-market-lab `main` `b2f7adc` |
| Live checkout | ZA `/srv/tervory/workspaces/market-lab` |
| Older tree | https://github.com/zenascapetown-code/market-lab at ZA `/srv/ammosync/workspaces/market-lab` |
| Drive collector | `/srv/tervory/workspaces/market-lab-ingest` pin **`38bd815`**. Do not overlay. |
| Collector / observer | last known PIDs 1141 / 1145 from `/srv/tervory/runtime/market-lab-ingest/package/` |
| DeerFlow | ZA compose, Market Lab only |
| Hermes | `hermes-market-lab` exited. Do not start it. |
| Last Upload+Go | `ml-20260929t224316z-c5599971` **handoff pending** |
| Learn | ZA `pnpm market-lab:learn` on the handoff. Worker does not crawl. |

Readers Taught onto Market Lab only: `read-markdown`, `read-pdf`, `read-word`, `read-code`, `read-link`, `read-video`.

### Radix — ZA — computers and operator CLI

| | |
| --- | --- |
| Job | Computers per agent, spawn ledger, `tervory` CLI |
| Git | https://github.com/zenascapetown-code/tervory-radix |
| Live checkout (last known) | ZA `/srv/tervory/workspaces/radix`, branch `infra/hermes-command-puller-2026-09-20` at `05d1af5` |
| CLI file | `/srv/tervory/workspaces/radix/bin/tervory` |
| Hermes | `hermes-radix` exited. Connector / browser / exam-canary stay as they were. |
| Not | AmmoSync dealer rows; tervory.com host (that is Tisan’s Worker) |

`pull` without a face dies. `computers spawn` dies. African/Euro are not spawned.

---

## Shared machinery and where those files sit

### Tank (fuel)

| | |
| --- | --- |
| Secrets dir | `/srv/tervory/secrets` (mode **0700**) on each box |
| Boston count (29 Sep hard save) | **15** files, 72K |
| ZA count (29 Sep hard save) | **43** files, 276K |
| Named file (do not print values) | `/srv/tervory/secrets/hermes-auth.json` |
| Host Hermes auth | `/home/ammosync/.hermes/auth.json` |
| Default seat | `openai-codex` → `gpt-6-sol` on Tisan / Base / Radix / Tiger |
| Market Lab seat | `perplexity-sonar` only |
| AUTO | off |
| Cline | DeepSeek (`-P deepseek`) |

Boston `hermes-auth.json` last known: `active_provider: openai-codex` with no provider payloads. Do not “fix” Boston Tank from a Cloud Agent note. Values are never committed. This report does **not** list a fresh names-only directory because this pod could not `ls` the box. Re-read on SSH: `sudo ls -la /srv/tervory/secrets` — names and sizes only.

### Skala (method store)

| Surface | Path |
| --- | --- |
| ZA host (canonical) | `/srv/tervory/skala` |
| Boston host | `/srv/tervory/skala` |
| CLI | `/srv/tervory/workspaces/radix/bin/skala` |
| Teach revision on a box | `hermes/data/skala/<id>/<sha>/SKILL.md` |
| Live skill on a box | `hermes/data/skills/<id>/SKILL.md` |
| Desk | `/app/skala` |
| R2 binding | `SKALA` (bucket still physically `skills-library` until Cloudflare rename) |

`/srv/tervory/library` is the ops notes dump. It is **not** Skala.

### Instruct

1. `POST /api/instruct` on the Worker.
2. KV `hermes-mission/v1/turn/{id}` and `…/inbox/{worker}`.
3. ZA user unit `tervory-instruct-puller.service` polls with `HERMES_BRIDGE_TOKEN`.
4. `docker exec` a **running** container only. Exited Hermes is not started. Tiger is locked.

Ops git: `ops/za/instruct/`.

### Remainder board

| Copy | Path |
| --- | --- |
| Canonical JSON | ZA `/srv/tervory/runtime/scorecards/remainder-board.json` |
| R2 | `board/remainder-board.json` |
| Edge reader | ZA job-snapshot (last known PID 3662490) `https://tervory-api.ammosync.co.za/job-snapshot/api/board/remainder` |
| Owner UI | `https://tervory.com/app/data-centre` |

Not Postgres. Last SSH-published `builtAt` **`2026-09-30T17:45:17.376Z`** after the Utah leftover-0 patch. 55 ATF premise states on the board. Auto `next` prints `NEXT none` because every ATF premise state is already on the board.

### Hard-save trees (29 Sep 23:00Z freeze)

| Tree | Path | Size (last known) |
| --- | --- | --- |
| Boston origin | `/srv/tervory/backups/hard-save-2026-09-29-23-boston` | 6.7M source + 72K secrets |
| ZA origin | `/srv/tervory/backups/hard-save-2026-09-29-23-za` | 1.8G source + 276K secrets |
| Boston has ZA copy | `/srv/tervory/backups/hard-save-2026-09-29-23-from-za` | 1.8G |
| ZA has Boston copy | `/srv/tervory/backups/hard-save-2026-09-29-23-from-boston` | 6.7M |

Script: `ops/backup/hard-save.sh`. Excludes `node_modules`, unreadable `hermes/data`, `models_dev_cache.json`. Closed Hermes `data/` homes were not readable by `ammosync` (mode 700). Tisan `/opt/data` was tarred via `docker exec hermes-tisan` (tar rc=1 because files changed while reading — archive is non-empty).

VPS notes: `/srv/tervory/runtime/notes/` on both boxes.

### Laptop

The laptop holds the window and the SSH key. It does **not** hold source, Hermes, Tank, or Cline sessions. VSCodium Remote-SSH is the advertised owner IDE.

---

## Harvest — last SSH-proven (30 September 2026)

Boston is the harvest home. `tervory-base-search.service` stays stopped. Brave off. Places off. `nationalDbWrite` false. LEARN keeps harvested URLs, phones, emails, and attempt URLs.

How a state finishes: leftover unique keys **0** → park → CLEAN → patch that state’s remainder-board row (and R2) → only then start a named next state. Do not rebuild the board from ZA checkpoints. Do not drop UT.

| State | Out / park | Result | When |
| --- | --- | --- | --- |
| ID (Idaho) | `/srv/tervory/checkpoints/2026-09-29-base-m23-id-owned-first-parked` | leftover 0 on ZA, then box moved to Boston | 29 Sep |
| AK | `/srv/tervory/checkpoints/2026-09-29-base-m23-ak-owned-first` | started on Boston after the move | 29 Sep |
| WV | `/srv/tervory/checkpoints/2026-09-30-base-m23-wv-owned-first-parked` | leftover 0; own 40 / leads 1 / none 890; 53 states; `builtAt` `2026-09-30T03:47:54.795Z` | 30 Sep |
| DE | `/srv/tervory/checkpoints/2026-09-30-base-m23-de-owned-first` | owner-named start after WV; leftover later 0 (then RI named) | 30 Sep |
| RI | `/srv/tervory/checkpoints/2026-09-30-base-m23-ri-owned-first` | owner-named; 115 rows | 30 Sep |
| UT | `/srv/tervory/checkpoints/2026-09-30-base-m23-ut-owned-first-parked` | leftover 0; patched to **119 / 32 / 1163**; `builtAt` `2026-09-30T17:45:17.376Z` | 30 Sep |
| AZ | `/srv/tervory/checkpoints/2026-09-30-base-m23-az-owned-first` | **started**; 2580 rows; last seen ~**12 / 2580**; watch PID **2044403**, node PID **2044410** | 30 Sep 22:18Z |

WV capture tar: `/srv/tervory/backups/capture-2026-09-30-wv-owned-first.tgz`.

**Arizona is not claimed finished.** This agent did not re-read the watch, the node, or `status.json` today. A next SSH agent should run `base-owned-first status AZ` on Boston before starting anything.

Receipts on GitHub `cursor/base-owned-next-0407`:

- `docs/BASE-OWNED-FIRST-2026-09-29.md`
- `docs/BASE-OWNED-WV-THEN-DE-2026-09-30.md`
- `docs/BASE-OWNED-RI-2026-09-30.md`
- `docs/BASE-OWNED-UT-2026-09-30.md`
- `docs/BASE-OWNED-AZ-2026-09-30.md`
- `docs/BOSTON-HOME-AFTER-IDAHO-2026-09-29.md`

CLI on Boston:

```
base-owned-first status AZ
base-owned-first learn AZ
# only if leftover unique keys are 0:
base-owned-first conclude AZ
```

---

## Keys — names only, never values

| Location | What |
| --- | --- |
| Boston `/srv/tervory/secrets` | Tank + Hermes seats. 15 files at the 29 Sep hard save. Mode 0700. |
| ZA `/srv/tervory/secrets` | Larger Tank (43 files at the 29 Sep hard save). Codex OAuth live here. |
| Hard-save copies | Same dirs inside `/srv/tervory/backups/hard-save-2026-09-29-23-*` |
| Known filename | `hermes-auth.json` (Codex / provider pool). Do not cat it into chat. |
| Owner login for tervory.com | Google OAuth on the Worker. Separate from Tank. |
| Codex | ChatGPT Pro OAuth seat `codex-oauth`. JWT last known expiry `2026-10-02T12:01:41Z`. Re-login yourself in ChatGPT if expired. |
| DeepSeek | Cline-tisan. Wallet was empty last check. Top up the **existing** key. |
| Perplexity | Market Lab. Must stay funded. Pending job `ml-20260929t224316z-c5599971`. |
| Do not | New vendor accounts; commit secrets; copy logins between faces; print values. |

---

## Git map

### Ops (this repo)

https://github.com/zenascapetown-code/ammosync-site-map-operations

| Branch | Tip (when listed) | Holds |
| --- | --- | --- |
| `main` | `88f8679` | Public chrome honesty. **Stale for Tervory live.** |
| `cursor/handover-2026-09-29-0407` | `7a3ffea` | 29 Sep Idaho-era handover (this report’s parent) |
| `cursor/hard-save-0407` | `a3ffa44` | 29 Sep 23:00Z freeze pack |
| `cursor/base-owned-next-0407` | `bc9792e` | **Latest harvest receipts** (WV→DE→RI→UT→AZ start) |
| `cursor/tervory-ai-report-0407` | this file | Oct 2 owner map |

Ops trees that matter on those later branches:

- `ops/backup/hard-save.sh`
- `ops/za/bin/base-owned-first`
- `ops/za/lib/base-owned-first.py`
- `ops/boston/engine/owned-first.mjs`
- `ops/za/instruct/`
- `ops/za/tank/`
- `ops/za/web-cli/`
- `ops/boston/web-cli/`

### Face repos

| Face | Repo | Last known live ref |
| --- | --- | --- |
| Tisan | https://github.com/zenascapetown-code/tervory-tisan | live Worker `dfb9cf3`; `main` `83416f0` |
| Base | https://github.com/zenascapetown-code/tervory-base | GitHub `main` `692a43f` (not the harvest binary) |
| Tiger | https://github.com/zenascapetown-code/tervory-tiger | ZA `main` `74d0830` |
| Radix | https://github.com/zenascapetown-code/tervory-radix | `05d1af5` |
| Market Lab | https://github.com/zenascapetown-code/tervory-market-lab | `main` `b2f7adc` |
| Market Lab older | https://github.com/zenascapetown-code/market-lab | ZA `/srv/ammosync/workspaces/market-lab` |

Tisan leftover PRs stay open and unmerged: #48 (live via wrangler, draft), #42, #41, #40, #39.

### Earlier publication (still true, not current)

- Tree: https://github.com/zenascapetown-code/tervory-tisan/tree/codex/full-handover-20260928/handover/2026-09-28
- Tag: https://github.com/zenascapetown-code/tervory-tisan/releases/tag/full-handover-20260928
- PR: https://github.com/zenascapetown-code/tervory-tisan/pull/39

That 28 Sep note is a missions/acceptance handover. The 29 Sep 23:00Z hard-save pack is the freeze. This 2 Oct note is the owner map plus harvest last-known.

---

## Ventures (not faces)

| Venture | Public origin | Working home | Git / files |
| --- | --- | --- | --- |
| AmmoSync | Cloudflare Worker `ammosync-site-staging` id `153ac76e540a449a87434d6106e7bf69` (last CF modify 2026-09-30T22:20:10Z). Site: this repo. | Site git trees last known on **ZA** `/srv/ammosync/workspaces/ammosync-site*`. **Not moved to Boston.** Engines (harvest) belong on Boston. | https://github.com/zenascapetown-code/ammosync-site-map-operations |
| Shot Bonus | `https://shotbonus.com/` Worker `shot-bonus` id `1e2a25f2be7348f2af5191f52f7eca30` | **Boston** `/srv/ammosync/workspaces/shot-bonus-main-deploy-boston-20260926` (last known pin `0c9dadf`). ZA is backup/rollback. | https://github.com/zenascapetown-code/shot-bonus — start at `SHOT-BONUS-START-HERE.md` |
| TNGo | Workers `tngo-tv` `d9d127e60bd64a3291064132ebd22589`, `tngo-media` `fa84ad25a3f04cfba17ed472f15b1f99` | Boston media / Odoo trees | Boston `/srv/…` (re-read on SSH) |
| Custom Nation | Worker `custom-nation` `1979d6bf15254e95b1051d9324077337` (CF modify **today**) | ZA. `hermes-cn` last known Up. Coming Soon stays on unless the owner flips it. | ZA + D1 |
| LOKD | Workers `lokd-security` `f6bdc64d67fa44a2bf786d122f86d96d`, `lokd-security-pathways` `252e7a6656714c3782b6d0dd70266012` | ZA. Not dual-copied in the 29 Sep hard save. | ZA |

Dev Workers (not the public site): `tervory-tisan-dev`, `tervory-radix-dev`, `tervory-market-lab-dev`, `tervory-tiger-dev`, `tervory-base-dev`, plus `tervory-infra-ops` and `ammosync-agents`.

---

## What is running (last SSH, 29–30 Sep — do not “help”)

**Boston (29 Sep hard save, plus 30 Sep harvest watches)**

- `tervory-web-cli-pty.service` active — `127.0.0.1:8780`, `box=boston`
- `tervory-base-search.service` **inactive**
- `hermes-tiger` Exited
- `tervory-browser` Up
- No public :443
- AZ owned-first watch/node last seen alive 30 Sep (PIDs 2044403 / 2044410). **Re-check before claiming they still are.**

**ZA (29 Sep hard save)**

- `hermes-tisan` Up since `2026-09-29T11:34:48Z`
- `hermes-tiger` Up (pre-existing)
- `hermes-cn` Up
- `hermes-base` / `hermes-radix` / `hermes-market-lab` Exited
- `tervory-instruct-puller.service` active
- DeerFlow compose Up (Market Lab only)
- Connectors, private browsers, exam-canaries Up as they were
- Drive ingest pin `38bd815`
- `tervory-base-search.service` inactive

---

## Next 10 (still standing from the 29 Sep freeze)

From `docs/NEXT-10-TASKS-2026-09-29.md` on `cursor/hard-save-0407`. None of these were finished from this pod.

1. Owner-named merge of Tisan **#48**, then ZA fast-forward + wrangler-deploy so `main` matches Worker `c1bfa388`.
2. Boston HTTPS edge the Worker can fetch (no browser `Origin`). Then set `JOB_SNAPSHOT_BOSTON_BASE_URL`.
3. Owner one-shot on `/app` after that edge (`hostname` must print `ammosync-us-boston`).
4. DeepSeek credit for Cline-tisan on the existing key.
5. Perplexity credit + claim pending ML job `ml-20260929t224316z-c5599971`.
6. Public honest `/where-we-are` (today still 404).
7. First-run `/app` tour.
8. Skala catalog a human can scan. Never multi-teach.
9. VSCodium as the advertised owner IDE.
10. April-2027 dealer preview (counts only, no write, no Tank, no instruct).

Not in the ten: Browser/Artisan, African/Euro spawn, leftover ticket PRs, restarting Boston harvest, signalling Tiger, resealing Utah, writing the national DB, overlaying Drive `38bd815`.

---

## Companion docs (read in this order)

On GitHub `cursor/hard-save-0407` / `cursor/base-owned-next-0407`:

1. `docs/HANDOVER-2026-09-29-23-HARD-SAVE.md` — freeze and locks
2. `docs/FACES-HOW-THE-SYSTEM-WORKS-2026-09-29.md` — how each face actually works
3. `docs/ONE-PAGER-WHERE-THINGS-SIT-2026-09-29.md` — one table of homes
4. `docs/NEXT-10-TASKS-2026-09-29.md` — ordered work
5. `docs/SITE-FIVE-2026-09-29.md` — what was proven on `/app` 29 Sep
6. Harvest receipts listed in the harvest section
7. This file — Oct 2 owner map

Older and superseded for “where we froze”: `docs/HANDOVER-2026-09-29.md` on this checkout still describes Idaho running. Do not treat it as current.

Notion (private / Command Brain; older than this file):

- [Tervory hard save — 29 Sep 2026 23:00Z](https://app.notion.com/p/3eaba7f39662811cb15afff0518c6dca)
- [Tervory AI](https://app.notion.com/p/3e1ba7f3966281b68525f79bbe793d85)
- [Tervory Site](https://app.notion.com/p/3e1ba7f396628177b51ce5eb4e01d039)
- [Market Lab](https://app.notion.com/p/3e1ba7f3966281aba472eb46972428d5)

---

## First checks for the next SSH agent

1. Both boxes: `du -sh /srv/tervory/backups/hard-save-2026-09-29-23-*`
2. Boston: `systemctl --user is-active tervory-base-search.service` must stay inactive.
3. Boston: `base-owned-first status AZ` — record leftover, processed, whether PIDs 2044403 / 2044410 still exist. Do not start a second AZ.
4. Do not signal Tiger. Confirm instruct cannot select tiger (403).
5. Drive pin still `38bd815`.
6. `https://tervory.com/healthz` 200 (re-proven 2 Oct).
7. Token-read remainder board only if needed; `nationalDbWrite` must stay false; UT row must still be 119 / 32 / 1163 unless a later leftover-0 patch landed.
8. Codex: owner re-logins ChatGPT if the JWT is dead. Do not pay to test.
9. Names-only: `sudo ls -la /srv/tervory/secrets` on each box. Do not paste values.

## AmmoSync Site (this repo)

Tervory adapters stay planned. They do not write a national DB. Do not attach live engines to the AmmoSync Worker from this report.

---

## What this Cloud Agent did on 2 Oct

- Re-checked public `healthz`, apex, `/app`, `/where-we-are`, Shot Bonus, remainder-board public path.
- Listed Cloudflare Workers (15) and confirmed `tervory-site` last modify 2026-09-29T22:42:45Z.
- Read the hard-save pack and harvest receipts from GitHub `cursor/hard-save-0407` and `cursor/base-owned-next-0407`.
- Wrote this file. Did **not** SSH, restart units, signal Tiger, start harvest, overlay Drive, or print secrets.

Run: https://cursor.com/agents/bc-010e23c6-a38e-4380-bec3-26be0c4e0407
Owner: Zenas (`zenas.capetown@gmail.com`).
