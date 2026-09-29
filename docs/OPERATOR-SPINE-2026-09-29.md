# Operator spine — 29 September 2026

Work the numbered list in order. Isolation: faces never share memory, history, keys, or a live skill. **Skala → Teach → one named box.** Tank is fuel.

Hard locks still hold: do not signal Tiger; do not write `nationalDbWrite`; do not reseal Utah; do not print or commit secrets; do not wrangler-deploy `tervory-site` from the archived `mc-notes` tree; do not start Browser/Artisan; do not spawn African or Euro editions. The laptop is the interface only — work and store on the chosen VPS (`docs/LAPTOP-INTERFACE-2026-09-29.md`). ZA Tisan git is `cursor/slim-app-0407`; the dirty `mc-notes-2026-09-21` tree is archived (`ops/za/tisan/STALE-TREE-REMOVED.md`). Live Worker is this checkout (`docs/SITE-DEPLOY-2026-09-29.md`).

## List

| # | Task | Status |
| --- | --- | --- |
| 1 | Tisan Hermes up, learning in its box only | **Done 2026-09-29T11:34:48Z** |
| 2 | Cline CLI on ZA, Tisan workspace only, DeepSeek via Tank | **This pass** |
| 3 | `tervory` CLI requires a face name; refuse pull-all | **This pass** |
| 3b | Rename Skills Library → **Skala** everywhere | **This pass** |
| 4 | DeerFlow under Market Lab only | **This pass** |
| 5 | Base 5+5 school | **Prepared** — harvest still Idaho’s. Curriculum pin only. |
| 6 | Radix computers for spawn | **Ledger written** — `tervory computers` read-only; no African/Euro spawn |
| 7 | Slim `/app` to a scoreboard | **Live** Worker `tervory-site` `a86f2cd4` from `cursor/slim-app-0407` `8be13c9`. PR **#44** still draft. |

## 1 — Tisan Hermes

- `docker start hermes-tisan` on ZA only. Started `2026-09-29T11:34:48Z`, `unless-stopped`, listen `127.0.0.1:8646`.
- One bind: `/srv/tervory/workspaces/tisan/hermes/data` → `/opt/data`. Isolation check exit 0. No other Hermes home mounted.
- Left stopped: `hermes-base`, `hermes-radix`, `hermes-market-lab`. Boston `hermes-tiger` still exited. ZA `hermes-tiger` and `hermes-cn` were already up and were **not** started by this pass.
- Learning flags in Tisan `config.yaml`: `memory.memory_enabled: true`, `user_profile_enabled: true`, `skills.creation_nudge_interval: 15`. `/opt/data/memories/` mode 700 (`MEMORY.md`, `USER.md`). `/opt/data/skills/` present (12 bundled dirs). `.env` mode 600.
- Gateway inside the container: `GET /health` → `{"status":"ok","platform":"hermes-agent","version":"0.21.5"}`. `session_store` ok, `active_agents` 0 (idle until a **Tisan** job is sent). Host `127.0.0.1:8646/health` currently RSTs; tank talks to this face via the Tisan adapter, not a new start.
- Tisan tank runner PID 3797589 still up. Adapter has `tisan.enabled: true` and other faces `enabled: false`. `active` job is null.
- Nous Portal warnings in the gateway log mean Hermes is **not** logged into Nous. Fuel is Tank (`GEMINI_API_KEY` / `OPENAI_API_KEY` in the container env; DeepSeek lives in `/srv/tervory/secrets/hermes-providers.env` for Cline/Tank). No mission was sent.

## 2 — Cline (Tisan only)

- Binary already on ZA: `/srv/tervory/tools/cline` (Cline CLI 3.0.65).
- Shared ClinePass state at `/srv/tervory/tools/cline-cli/state` is **not** the Tisan operator path. Do not use ClinePass for this companion.
- Tisan wrapper: `/srv/tervory/workspaces/radix/bin/cline-tisan` (git: `ops/za/bin/cline-tisan`).
  - `--cwd /srv/tervory/workspaces/tisan`
  - `--data-dir /srv/tervory/runtime/cline-tisan` (mode 700)
  - `-P deepseek`
  - Refuses `hermes/data` and other face trees.
- Ignore file: `/srv/tervory/workspaces/tisan/.clineignore` (not a Tisan git commit).
- DeepSeek BYOK from existing Tank `DEEPSEEK_API_KEY`. Official `cline auth -p deepseek -m deepseek-flash` into the isolated dir succeeded (`Provider configured: deepseek`). Isolated state has DeepSeek only — no ClinePass.
- Live check: wrapper reached DeepSeek (`Insufficient Balance`, request `3baf0a39-c6bf-40a6-adb0-d7a2d8b49b79`). The key is accepted. The DeepSeek wallet needs credit before Cline can run turns. Do not open a second vendor account.
- Invoke on ZA: `/srv/tervory/workspaces/radix/bin/cline-tisan` (optional `-i` for TUI). Credit: https://platform.deepseek.com/

## 3 — `tervory` CLI

Live file: `/srv/tervory/workspaces/radix/bin/tervory` (git: `ops/za/bin/tervory`).

- `pull`, `jobs`, `log`, `send`, `teach`, `open`, `deploy`, `tank save` require a worker.
- `pull` without a face **dies**. It no longer git-pulls all five.
- `deploy` dies even with `tisan`: live site is Cloudflare Worker `tervory-site` from GitHub `zenascapetown-code/tervory-tisan`. Use `npx wrangler deploy` from that checkout with the token file. `docs/SITE-DEPLOY-2026-09-29.md`.
- `tank save <worker>` copies that face's Hermes login into Tank only. It no longer writes that login onto the other four boxes.
- `status` with no face is a **read-only** list. `status tisan` is one box.
- `computers` is **read-only**. It prints `ops/za/radix/computers.json` (live: `/srv/tervory/workspaces/radix/runtime/computers.json`). `tervory computers spawn` dies. African/Euro stay not-spawned.
- `desk` prints the VSCodium map. `desk check` refuses a Hermes home cwd.

## 7 — Slim `/app`

Tisan git `cursor/slim-app-0407` PR **#44**. Exact `/app` is a standing-truth scoreboard. Live Worker version `a86f2cd4-cd63-487c-a1b1-dd73886e3224` (`docs/SITE-DEPLOY-2026-09-29.md`).

## Observed, not acted on (Boston)

`tervory-base-search.service` on Boston (Idaho ladder) is **stopped** — empty extract, `EXTRACTION_FAILED`. Harvest is ZA `owned-first` (`docs/BASE-OWNED-FIRST-2026-09-29.md`). Tiger runner is not signalled. **No Base 5+5 school run.** Curriculum is prepared in `docs/BASE-5PLUS5-SCHOOL-2026-09-29.md`.

## Tank (phase two — funds not a blocker)

Market Lab → Perplexity only. Tisan/Base/Radix/Tiger → all Tank models. AUTO off. If a selected model has no funds or does not connect, next on the list. Detail: `docs/TANK-MODELS-RECOMMEND-2026-09-29.md` and `docs/PHASE-TWO-2026-09-29.md`.

## Not this pass

African/Euro spawn, wrangler deploy from ZA Tisan, Browser/Artisan, sending Tisan a paid job to “test” a connection, taking Idaho’s harvest, signalling Tiger.

Owner portal + VSCodium desk: `docs/TERVORY-OWNER-PORTAL-2026-09-29.md` and `docs/VSCODIUM-DESK-2026-09-29.md`.
