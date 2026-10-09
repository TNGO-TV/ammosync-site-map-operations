# Tervory AI — AmmoSync is client one

Date: 2026-10-09. Owner screenshots of live `tervory.com/app` are the evidence. This is a plan, not a deploy.

## Verdict

`/app` is not a portal. It is a wall of parked constraints: mock review, refresh models, Teach-not-ready, Boston 401, scoreboard essays, VSCodium-unverified. That is why it feels like someone dumped words on a page and called it Tervory.

The operating loop is still SSH to ZA and Boston, then copy-paste. That is not a shell. Integrations exist as report pages and PTY folder labels, not as Connect → agent uses it.

Tervory AI is the product. AmmoSync is the first client. Other names on the left rail (Shot Bonus, TNGo, Custom Nation, LOKD) are later clients, not Tervory computers.

## Mindset

| Role | What it is | What it is not |
| --- | --- | --- |
| Tervory AI | The company. Chat, files, tools, and connections on named computers. Owner: you. | An AmmoSync page. A Cline skin. A scoreboard of leftovers. |
| AmmoSync | Client one. Exact-lot ammo commerce: find, buy, vault, hub-move, dealer fill. | A Tervory face. A case-study nav item next to Tiger. |
| Five computers | Tisan, Base, Tiger, Market Lab, Radix. They work *for* a client. | The client portal. |
| Radix | Infra. Deploy, keys, GitHub, boxes. | A sixth face named `tervory-infra`. |
| ammosync.com | AmmoSync customer and dealer product. | Tervory Mission Control. |

If a control is something only you do in SSH today, it does not belong on the AmmoSync-facing page. If a sentence explains why a button is fake, delete the button.

## How Tervory makes AmmoSync dominate

AmmoSeek and the index sites rent clicks. Box retailers rent shipping. AmmoVault stores a pile, not a lot. AmmoSync wins only if it **owns the exact lot and the shop network**.

The AmmoSync loop:

1. Find an exact lot (AE9AP 124 GR FMJ), not a retailer listing.
2. Buy cheaper on a roster, not a flash sale.
3. Hold that sealed lot in vault across Four Peaks hubs.
4. Move it hub-to-hub when one market is short.
5. Fill leftover demand through FFL shops (Signals: Flare / Rescue), not 273 storefronts.

Tervory is the brain that makes that loop faster and tighter than anyone who only indexes:

| Computer | AmmoSync outcome | Why that is dominance |
| --- | --- | --- |
| Market Lab | `CHAIN NOTE`, `POWDER WATCH`, `HUB SHORT`, `HUB MOVE` on real SKUs | AmmoSync moves custody before the index notices. Perplexity only. |
| Tiger | `THE PRINT`, `DINGER`, `ON PRINT`, `OVER PRINT`, `SWAP LOT` | AmmoSync prices against the live going rate, not AmmoSeek CPC. Locked until you name a scrape. |
| Base | ATF file → grey/green dealer map, enrich, harvest when named | AmmoSync owns the 76k shop graph. `nationalDbWrite` stays false until you name it. |
| Radix | GitHub, deploy, keys, box health | You stop living in SSH. Infra is this computer. |
| Tisan | One control room: talk, see work, ship | The product face. Not a tour of what is off. |

Tervory does not become AmmoSeek. It does not dump `/dealer` onto `tervory.com`. Results land on AmmoSync desks (`/app/buy`, `/dealer/signals`, hub tags). Tervory is where the work is done.

## Two portals

Split `tervory.com/app`. One signed-in owner can open both. Clients cannot open Ops.

### Client portal — AmmoSync

URL: `/app/clients/ammosync`

Who: you wearing the AmmoSync hat, later AmmoSync operators. Shooters and FFL clerks stay on `ammosync.com`.

They see only outcomes:

- Jobs in progress (research, enrich, price, deploy)
- Last stamps that landed (hub short, print, map claim)
- A thread: “what should AmmoSync do next”
- Open on AmmoSync (deep link to the shelf, signals, or map)

They never see: Tank, refresh models, Teach, mock review, `nationalDbWrite`, Boston 401, VSCodium, Hermes, puller, Cline.

Empty state is allowed. Fake stamps are not.

### Ops portal — Tervory

URL: `/app`

Who: you wearing the Tervory owner hat.

One screen, three panes, like this Cloud Agent session:

1. **Chat** on one named computer (default Tisan). AUTO model. Market Lab is Perplexity with no picker.
2. **Work** — the current job, files on that box, last reply. Leave and reopen here, not in `localStorage` theatre.
3. **Connections** — GitHub, Cloudflare, Drive, AmmoSync API. Connected or not. Connect is one click. Not a report.

Computers are a picker, not a five-door essay. Clients are a picker (AmmoSync first). Teach, Tiger signal, and harvest stay off the chrome until you name them.

## Kill list (the circus)

Remove from the first screen until the thing is real. Do not replace with a longer explanation.

| Kill | Why |
| --- | --- |
| Prepare mock review / Confirm mock only | `POST /app/computer-review` returns `buildComputerReview()` with `diff: not_fetched`, `tests: not_run`, `dispatched: false`. |
| Refresh models | AUTO is already the rule. A stale-availability button is not a product. |
| Scoreboard standing-truth cards | Worker does not probe boxes. Idaho leftover / Deerflow `127.0.0.1` is leftover copy. |
| First-run tour + Hide tour | Status essays. Ops chat is the tour. |
| Teach — not ready on `/app` | Teach is skill-copy, later, one method → one box. Not a landing control. |
| Agent computers mock isolation (2026-10-03) | `liveStatus: not_probed`. Show live or hide. |
| Upload + Go as the only path | Queue is real; the ritual is not. Chat can attach a file. |
| Case-study rail (AmmoSync / TNGo / LOKD next to Tiger) | Clients are not computers. |
| On-site editor unavailable / Open agent browser unverified | Dead buttons. |
| SSH + copy-paste as the way work happens | That is the failure. Integrations replace it. |

Keep, but hide the plumbing: Google auth, `POST /api/instruct` → KV → ZA puller, `tervory-ai` on the box, wrangler deploy from the clone, five computer workspaces.

## Integrations

A connection is: provider + account + scopes + which client + which computers may use it.

Install once. The agent uses it. No “connections report” that explains itself. No paid provider pings to prove a button.

### Order

1. **GitHub** — first real integration. Replaces copy-paste of diffs, PRs, and leftover-branch work.
2. **Cloudflare** — already deploys the Worker. Expose as “Deploy Tervory site” and later “Deploy AmmoSync site,” not a wrangler SSH recipe.
3. **Google Drive** — Market Lab ingest only. Pin `38bd815` stays. Do not overlay.
4. **AmmoSync API** — first-party connector into this repo’s desks (read first: shelf, signals, map). Writes stay behind the existing launch fence (`AMMOSYNC_RUNTIME_MODE`, Arizona flags, `nationalDbWrite`).
5. Later, when named: Slack/email notify, PaymentCo (still parked).

### GitHub, how it is added

Not a mock review form. Not `gh` pasted from a laptop.

1. Create a GitHub App named Tervory (owner: `zenascapetown-code`). Contents read/write, PRs, issues. No admin.
2. Owner connects once on `/app` → Connections → GitHub. Token stays on the Worker / Radix vault, never in the browser.
3. Grant per client:
   - Tervory computers: `tervory-tisan`, `tervory-base`, `tervory-tiger`, `tervory-radix`, `tervory-market-lab`
   - AmmoSync: `ammosync-site-map-operations` (this repo)
4. Agent tools, same shape as this session: read file, list PRs, open PR, comment. Radix may deploy after a named green check. The Worker does not invent a second git.
5. “Review” means a real PR URL on GitHub. If git is not connected, the control is absent.

### Rule for every later integration

- One Connect button.
- One Disconnect.
- One “used by” list (client + computer).
- Agent tools appear only when connected.
- Client portal never shows the token or the provider name unless the outcome needs it (“Posted to AmmoSync signals”).

## Build order

Do not start Tiger, harvest, or Teach in this plan. Do not rewrite `bin/tervory`. Do not move the live Tisan pin until you name it. Do not overlay Drive.

### 1. Strip `/app`

One Ops chat. One client picker (AmmoSync). Kill the table above. Empty client pane is honest. Deploy from `/home/ammosync/src/tisan-cx` when you name it.

### 2. One loop with no SSH

Type on Tisan. Reply in the same thread. AUTO. If the puller is down, the page says Tervory is down — not a tour. Prove: send, leave, reopen, see the reply.

### 3. GitHub Connect

App + grant + one agent-opened PR on `tervory-tisan` *or* this repo. That is the first integration that is real.

### 4. Files in the pane

`tervory-ai --files` over the existing job-snapshot HTTPS, rendered in Ops. Leave/reopen is server-side (`~/.tervory-ai/sessions` already exists on ZA). Stop advertising CLI flags as the product.

### 5. AmmoSync outcomes, read-only

Market Lab job result → client pane as a stamp draft (no live headline invention). Base map read. Deep link to `ammosync.com` desks. Tiger still locked.

### 6. Cloudflare as Deploy

One Ops action: deploy named Worker from the clone. Receipt on the job. No laptop wrangler.

### 7. AmmoSync write fence (only when you name it)

Same launch contract already in `docs/launch-readiness.md`. Tervory may queue a stamp. AmmoSync applies it only when mode + flags + you say so.

### 8. Next client

Shot Bonus / TNGo get a client slot after AmmoSync’s pane shows a real job and a real stamp. Not a new left-rail essay.

## What “done” looks like

You open `tervory.com/app`. You are in chat on Tisan. You say what AmmoSync needs. The agent uses GitHub and the box. You see a PR or a stamp, not “confirm mock only.” You do not SSH unless Radix is on fire.

AmmoSync.com still sells ammo. Tervory is how AmmoSync gets smarter than the index.

## Evidence this plan is answering

Owner screenshots 2026-10-09 of `tervory.com/app`: Instruct + expired models + Refresh models; scoreboard + Teach-not-ready + Boston 401; Prepare mock review; Editor/Browser unverified; Base computer + Case study rail. Live unsigned `/app` is Google OAuth. Instruct queue and ZA puller are real. Computer review, scoreboard, and studio file list are not.
