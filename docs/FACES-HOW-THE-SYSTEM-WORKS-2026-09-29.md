# How each Tervory face works — 29 September 2026

Hard save `2026-09-29-23`. Isolation does not change: faces never share memory, history, keys, or a live skill. The only legal path is **Skala → Teach → one named box**. Tank is fuel. The laptop is glass.

This is how the system actually works today, not a wish list.

## Shared machinery (all faces)

**Tank** holds provider seats. Default for Tisan / Base / Radix / Tiger is Codex OAuth (`openai-codex` → `gpt-6-sol`). AUTO is off. If a named seat has no funds or does not connect, Tank takes the next seat on that face’s list. Market Lab is Perplexity only.

**Skala** is the method store (R2 binding `SKALA`, bucket still physically `skills-library` until Cloudflare rename; ZA disk `/srv/tervory/skala`). Teach copies one method onto one box. The other four never see that copy.

**tervory.com** is Cloudflare Worker `tervory-site` (id `8480b801af654c6fb20b4a34c86dd1f5`, live version `c1bfa388-c590-4021-9ec6-bf6c827dbf01` from Tisan git `cursor/site-instruct-0407` `dfb9cf3`). Owner login is **Google**, not Tank. Signed-in `/app` is the control room: ZA bash PTY, instruct queue, Boston/ZA radios, Market Lab Upload+Go, Learning Centre.

**Instruct** is `POST /api/instruct` → KV `hermes-mission/v1/turn/{id}` and `…/inbox/{worker}`. ZA unit `tervory-instruct-puller.service` polls with `HERMES_BRIDGE_TOKEN` and `docker exec`s a **running** container only. Tiger is `tiger_locked`. Exited Hermes is not started. The Worker does not invent a reply.

**Geography (intent, not a spawn order):** Boston = Base, Tiger, Shot Bonus, AmmoSync, TNGo. ZA = Market Lab, Radix, Tisan, Custom Nation, LOKD. African Edition Base/Tiger spawn on ZA only when named. Euro VPS is December 2026.

---

## Tisan (ZA) — the site builder and owner desk face

Tisan is the face that builds and hosts the public product. Its closed box is `/srv/tervory/workspaces/tisan`. Git is `cursor/site-instruct-0407` at `dfb9cf3`. Hermes home is that tree’s `hermes/data` bind-mounted to container `/opt/data` (`HERMES_HOME`). `hermes-tisan` has been Up since `2026-09-29T11:34:48Z` and was not restarted for this save.

**How work reaches it.** The owner types English on `/app` with worker **Tisan**. The Worker queues a turn. The ZA puller sees the inbox, runs `hermes -z` with Codex inside `hermes-tisan`, and posts `/api/hermes/mission-reply`. Proven 29 Sep: reply `Tisan desk is live.`

**How the site is edited.** Change GitHub `zenascapetown-code/tervory-tisan`, then `npx wrangler deploy --name tervory-site` from the ZA checkout with the token file. `tervory deploy tisan` still dies. Do not deploy from archived `mc-notes`.

**Companions.** Cline on ZA is `cline-tisan` only (`-P deepseek`, cwd Tisan, isolated data dir). DeepSeek wallet was empty last check. VSCodium Remote-SSH opens the ZA Tisan workspace; the laptop does not hold the tree.

**What Tisan is not.** It is not Base harvest. It is not Tiger. It is not Market Lab research memory. It does not absorb FFL rows.

---

## Base (Boston home) — national picture and owned-first harvest

Base’s job is the remainder board and owned-first discovery of FFL / own-site truth. **Data** (dealer rows, board JSON) is an AmmoSync/Base field of study, not a Tervory skill. Methods (how to run owned-first) may go to Skala, then Teach onto **this** Base only.

**Live harvest.** Boston `tervory-base-search.service` (the looping Idaho ladder) stays **stopped**. Do not start it. Owned-first after Idaho leftover 0 belongs on Boston (`/srv/ammosync/workspaces/tervory-engine`). Utah is sealed. `nationalDbWrite` is false. Brave off. Places off.

**Hermes.** `hermes-base` is exited on ZA. Do not start it from this note. A Base instruct from `/app` with box=za is refused (`base_lives_on_boston`). Boston instruct/exec from the Worker is `boston_desk_unavailable` until a Worker-reachable HTTPS edge exists.

**Local Boston desk.** User unit `tervory-web-cli-pty.service` listens on `127.0.0.1:8780`. Bearer is the job-snapshot token. Default cwd is `tervory-engine`. This is a real Boston bash, not a ZA copy. The public Worker cannot reach it yet (no :443).

**Board.** Canonical JSON is ZA `/srv/tervory/runtime/scorecards/remainder-board.json`, also on R2 and the job-snapshot edge. Not Postgres.

---

## Tiger (Boston home) — price / mission runner

Tiger’s job is priced watches and mission work for ammo. **Do not signal Tiger from helpers.** A real shell on Boston may if the owner types it.

**Live.** Boston `hermes-tiger` is Exited. ZA `hermes-tiger` is Up (already was; not started this save). There is **no ZA Tiger mission-tank**. Instruct with worker tiger is `tiger_locked` (403).

**Runner.** Boston has historically had `tervory-mission-runner-tiger.service`. Session files must be re-read on SSH before claiming an active job. This save does not start or stop that unit.

**Skills.** Empty until Teach from Skala. Do not copy Tisan or Base Hermes homes onto Tiger.

---

## Market Lab (ZA) — research ingest and homework

Market Lab reads owner-supplied material and produces research for the case studies. Fuel is **Perplexity only**.

**Ingest.** Same 19 Sep Upload+Go. `/app` posts `/api/market-lab/upload` then `/api/market-lab/jobs/:id/go`. Files and notes store in R2 `UPLOADS` (32 MiB). Go writes `handoff/{jobId}.json` for the ZA puller (`pnpm market-lab:learn`). The Worker does not crawl the open web. Proven 29 Sep: job `ml-20260929t224316z-c5599971` **handoff pending**.

**Drive collector.** Pin `/srv/tervory/workspaces/market-lab-ingest` `38bd815`. Do not overlay. Collector/observer stay on that pin.

**DeerFlow.** Compose stack on ZA (`deer-flow-*`) is Market Lab only. Do not attach it to Tisan or Base.

**Hermes.** `hermes-market-lab` is exited. Do not start it from this note. File-type readers were Taught onto Market Lab only (`/app?trained=readers`).

**Git.** `/srv/tervory/workspaces/market-lab` `main` `b2f7adc`.

---

## Radix (ZA) — computers and operator CLI

Radix is the hidden product: computers per agent, spawn ledger, `tervory` CLI home.

**CLI.** Live file `/srv/tervory/workspaces/radix/bin/tervory`. Pull/send/teach/deploy require a face name. `pull` without a face dies. `computers spawn` dies. African/Euro are not spawned.

**Hermes.** `hermes-radix` is exited. Connector / browser / exam-canary for Radix stay up as they were.

**What Radix is not.** It does not hold AmmoSync dealer rows. It does not host tervory.com (that is Tisan’s Worker).

---

## Ventures (not faces)

| Venture | Home box | What it is |
| --- | --- | --- |
| AmmoSync | Boston | FFL / price **data**. Site Tervory slots `nationalDbWrites: forbidden`. |
| Shot Bonus | Boston | Deploy home on Boston. ZA is backup/rollback. |
| TNGo | Boston | Media / Odoo integration trees on Boston. |
| Custom Nation | ZA | D1 + Worker. `hermes-cn` Up. Coming Soon stays on unless the owner flips it. |
| LOKD | ZA | Security case study. Not dual-copied in this hard save. |

---

## What isolation looks like in practice

1. Owner adds a method in Skala (or Begin file-type training writes the six readers).
2. Teach names **one** worker. A copy lands in that box only.
3. Instruct names **one** worker. The puller execs **that** running container only.
4. Cline-tisan cannot open another face’s `hermes/data`.
5. Tank keys stay in `/srv/tervory/secrets`. They are never committed. Faces do not copy logins onto each other (`tank save` is one face).
