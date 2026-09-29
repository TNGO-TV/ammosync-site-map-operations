# HANDOVER — full hard save 29 September 2026 23:00Z

Paste this file into a new thread. It supersedes `docs/HANDOVER-2026-09-29.md` for **where we froze**, not for every older harvest paragraph. Older locks still hold.

**Git freeze (this ops repo):** branch `cursor/hard-save-0407` at `9381e0e`. Older backup branches stay. Do not delete them.

**VPS copies:** `/srv/tervory/runtime/notes/` on both boxes. Re-hash after you copy: `sha256sum /srv/tervory/runtime/notes/HANDOVER-2026-09-29-23-HARD-SAVE.md`

**VPS freeze:** `/srv/tervory/backups/hard-save-2026-09-29-23-{boston,za}` on the home box, plus cross copies `hard-save-2026-09-29-23-from-{boston,za}` on the other box. Secrets dirs mode 0700. Values not printed. Closed Hermes `data/` homes were **not** readable by `ammosync` (mode 700); Tisan `/opt/data` was tarred via `docker exec hermes-tisan` (tar rc=1 because files changed while reading — archive is non-empty).

| Tree | Size | Secrets files (names+sizes only) |
| --- | --- | --- |
| Boston origin | 6.7M source + 72K secrets | 15 |
| ZA origin | 1.8G source + 276K secrets | 43 |
| Boston has ZA copy | 1.8G | — |
| ZA has Boston copy | 6.7M | — |

Script: `ops/backup/hard-save.sh`. Excludes `node_modules`, `hermes/data` (unreadable), `models_dev_cache.json`. Does not start harvest. Does not signal Tiger.

**Companion reports in this pack**

- How each face works: `docs/FACES-HOW-THE-SYSTEM-WORKS-2026-09-29.md`
- One-pager map: `docs/ONE-PAGER-WHERE-THINGS-SIT-2026-09-29.md`
- Next 10 tasks: `docs/NEXT-10-TASKS-2026-09-29.md`
- Site five proof: `docs/SITE-FIVE-2026-09-29.md`

---

## Hard locks (unchanged)

- Do **not** signal Tiger.
- Do **not** restart Boston `tervory-base-search.service`.
- Do **not** reseal Utah.
- `nationalDbWrite` is **false**.
- Do not start a ZA Tiger mission-tank.
- Do not start exited Hermes (`hermes-base`, `hermes-radix`, `hermes-market-lab`, Boston `hermes-tiger`).
- Do not overlay Drive pin `38bd815`.
- Do not merge leftover Tisan ticket-studio PRs (#42 #41 #40 #39 #14 #5 #3 #2 #1).
- Do not merge Tisan **#48** until the owner names it. Live Worker is already that branch via wrangler-deploy.
- Do not set `JOB_SNAPSHOT_BOSTON_BASE_URL` until a real Worker-reachable HTTPS URL exists.
- Do not paid Grok/Codex “connection test.” Catalog GET is allowed. Product instruct already ran.
- AUTO stays off. Cline-tisan stays DeepSeek. Market Lab stays Perplexity.
- Laptop is the interface only.
- Faces never share live skills. **Skala → Teach → one box.**
- Do not spawn African or Euro editions from this note.

---

## Live edge

| | |
| --- | --- |
| Worker | `tervory-site` `8480b801af654c6fb20b4a34c86dd1f5` |
| Version | `c1bfa388-c590-4021-9ec6-bf6c827dbf01` |
| Source | Tisan `cursor/site-instruct-0407` `dfb9cf3` (draft PR **#48**) |
| `main` land | PR **#47** `83416f0` |
| Health | `https://tervory.com/healthz` → `{"ok":true,"service":"tervory-site","uploadUi":true}` |
| Owner login | Google → `/app` |
| Drive pin | `38bd815` |

Signed-in `/app` proven 29 Sep: instruct Tisan replied; Boston radio 503 `boston_desk_unavailable`; Upload+Go job `ml-20260929t224316z-c5599971` handoff pending; `?trained=readers` taught six readers onto Market Lab only.

---

## Two boxes

| Box | SSH | Home of |
| --- | --- | --- |
| Boston `ammosync-us-boston` | `ammosync@2.25.250.28` | Base, Tiger, Shot Bonus, AmmoSync, TNGo |
| ZA `dev.ammosync.co.za` | `ammosync@41.222.36.225` | Market Lab, Radix, Tisan, Custom Nation, LOKD |

Hop Boston→ZA with `IdentitiesOnly=yes` `ControlMaster=no` key `/home/ammosync/.ssh/ammosync_vps_box_ed25519`. This Cloud Agent hops that way. Direct ZA SSH from the pod is publickey-denied.

---

## What is running (do not “help”)

**Boston**

- `tervory-web-cli-pty.service` active — `127.0.0.1:8780`, `box=boston`
- `tervory-base-search.service` **inactive**
- `hermes-tiger` Exited
- `tervory-browser` Up
- No public :443

**ZA**

- `hermes-tisan` Up since `2026-09-29T11:34:48Z`
- `hermes-tiger` Up (pre-existing; not a new signal)
- `hermes-cn` Up
- `hermes-base` / `hermes-radix` / `hermes-market-lab` Exited
- `tervory-instruct-puller.service` active
- DeerFlow compose Up (Market Lab only)
- Connectors, private browsers, exam-canaries Up as they were
- Drive ingest pin `38bd815`

---

## Git checkouts that matter

| Tree | Ref |
| --- | --- |
| Ops (this repo) | `cursor/hard-save-0407` |
| Tisan (live Worker) | `cursor/site-instruct-0407` `dfb9cf3` |
| Tisan `main` | `83416f0` (PR #47) |
| Market Lab | `main` `b2f7adc` |
| Drive ingest | `38bd815` |
| Base GitHub `main` | `692a43f` — **not** the Idaho harvest binary |

---

## Tank / Codex

Host and Tisan `HERMES_HOME` have Codex OAuth. Default model `gpt-6-sol`. JWT was unexpired through `2026-10-02T12:01:41Z` at last check. Re-login yourself in ChatGPT if it expires. Do not pay an agent to test it.

DeepSeek wallet was empty (Cline). Perplexity must stay funded for Market Lab. No new vendor accounts.

---

## First checks for the next SSH agent

1. Both boxes: `du -sh /srv/tervory/backups/hard-save-2026-09-29-23-*`
2. Boston harvest unit still inactive.
3. Do not signal Tiger. Confirm instruct cannot select tiger (403).
4. Drive pin still `38bd815`.
5. `https://tervory.com/healthz` 200.
6. Token-read remainder board only if needed; `nationalDbWrite` must stay false.

## AmmoSync Site (this repo)

Tervory adapters stay planned. They do not write a national DB. Do not attach live engines to the AmmoSync Worker from this handover.
