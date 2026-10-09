# Tervory AI — product plan

Date: 2026-10-09. Owner screenshots of live `tervory.com/app` are the evidence. This is a plan, not a deploy.

AmmoSync is **one client**. It is not Tervory. Tervory does not contain that client’s desks, stamps, maps, or commerce. Shot Bonus, TNGo, Custom Nation, LOKD are other clients, later.

**Case study** is how Tervory proves it does what it says. Apollo AI talks to the market. Tervory talks less and publishes only results that happened. A case study is evidence, not a product feature and not a computer.

## Verdict

`/app` is not a portal. It is a wall of parked constraints: mock review, refresh models, Teach-not-ready, Boston 401, scoreboard essays, VSCodium-unverified, other-company names jammed next to Tiger. That is Apollo-style talk: claims on a page, nothing delivered. Tervory does not win by saying more of that.

The operating loop is still SSH to ZA and Boston, then copy-paste. That is not a shell. Integrations exist as report pages and PTY folder labels, not as Connect → the agent uses it.

## What Tervory is

Tervory AI is a Cursor-like system you own. A person at a client opens it and works the way you work in this session: chat, files, tools, connections, leave and reopen.

| Piece | What it is | What it is not |
| --- | --- | --- |
| Tervory AI | The product. Chat, files, tools, connections on named computers. | Any client’s website or trade. |
| Client | A tenant. First tenant today is AmmoSync. | Tervory. A computer. |
| Case study | Public proof a tenant got a real result from Tervory. | A nav item next to Tiger. A pitch deck. |
| Five computers | Tisan, Base, Tiger, Market Lab, Radix. Tervory’s machines. | Client brands. |
| Radix | Infra. Deploy, keys, GitHub, boxes. | A sixth face named `tervory-infra`. |
| Ops portal | You, running Tervory. | A tour of what is off. |
| Client portal | That tenant’s people, doing their work in Tervory. | The client’s own website. |

If a sentence explains why a button is fake, delete the button. If a control is something only you do in SSH today, it is not a product control until it is a connection or an agent tool.

## How Tervory makes a client dominate their space

Tervory does not become the client’s industry. It gives them a working agent loop so their people stop living in circus ops.

A client dominates when their operators can:

1. Open Tervory.
2. Say what they need, on one named computer.
3. The agent uses **their** connected tools (GitHub first).
4. Files change on the box. A real PR or a real job result appears.
5. They leave and reopen the same thread.

That is this Cloud Agent session, sold as Tervory. The client’s market stays on the client’s own site. Tervory never ships their catalog, their map, or their checkout.

## Case study (proof, not talk)

Apollo AI sells the story. Tervory publishes the receipt.

A case study goes live only when all four are true:

1. A named tenant used Tervory (not SSH, not a mock page).
2. A job finished: thread + files or a GitHub PR.
3. The tenant got a result they can point at on **their** site or repo.
4. The write-up is past tense and numbered. No “next on that page,” no “unverified,” no “we can.”

First proof tenant is AmmoSync — because they are the first client, not because they are Tervory. Later clients get the same slot when they have a receipt.

Public URL: `/case-study/{id}` (or `/where-we-are` once it is receipts, not a status essay). Not on the computer rail. Not inside `/app` as chrome. Ops can link “publish case study” after a job is real. If there is no receipt, the page does not exist.

The live left-rail “CASE STUDY” list (AmmoSync, Custom Nation, TNGo, LOKD next to Tiger) is the opposite: company names as decoration. Kill that rail. Keep the word for the proof page only.

## Two portals

Split `tervory.com/app`. You can open both. A client user cannot open Ops.

### Ops — Tervory

URL: `/app`

You. One screen, three panes:

1. **Chat** on one named computer (default Tisan). AUTO model. Market Lab is Perplexity with no picker.
2. **Work** — current job, files on that box, last reply. Leave and reopen here, not in `localStorage`.
3. **Connections** — GitHub, Cloudflare, Drive, then whatever that tenant connected. Connect is one click. Not a report.

Computers are a picker. Clients are a picker (`/app/clients/{id}`). Teach, Tiger signal, and harvest stay off the chrome until you name them.

### Client — a tenant

URL: `/app/clients/{id}`

That tenant’s operators. They see their threads, their jobs, their results. They never see Tank, Teach, mock review, box geography, Hermes, puller, or Cline.

Empty state is allowed. Fake results are not. The first tenant id can be `ammosync`. The page is still Tervory, not AmmoSync.

## Kill list

Remove from the first screen until the thing is real. Do not replace with a longer explanation.

| Kill | Why |
| --- | --- |
| Prepare mock review / Confirm mock only | `POST /app/computer-review` returns `buildComputerReview()` with `diff: not_fetched`, `tests: not_run`, `dispatched: false`. |
| Refresh models | AUTO is already the rule. |
| Scoreboard standing-truth cards | Worker does not probe boxes. |
| First-run tour + Hide tour | Status essays. Ops chat is the tour. |
| Teach — not ready on `/app` | Skill-copy is later, one method → one box. |
| Agent computers mock isolation (2026-10-03) | `liveStatus: not_probed`. Show live or hide. |
| Upload + Go as the only path | Queue is real; the ritual is not. Chat can attach a file. |
| Other-company names on the computer rail | Tenants are not computers. Case study is a proof page after a receipt, not chrome. |
| On-site editor unavailable / Open agent browser unverified | Dead buttons. |
| SSH + copy-paste as the way work happens | Integrations replace it. |

Keep, but hide the plumbing: Google auth, `POST /api/instruct` → KV → ZA puller, `tervory-ai` on the box, wrangler deploy from the clone, five computer workspaces.

## Integrations

A connection is: provider + account + scopes + which **tenant** + which computers may use it.

Install once. The agent uses it. No paid provider pings to prove a button.

### Order

1. **GitHub** — first real integration. Replaces copy-paste of diffs and PRs.
2. **Cloudflare** — “Deploy Tervory” from Ops. A tenant’s own host is their connection, not a Tervory built-in.
3. **Google Drive** — ingest when a tenant (or Market Lab) needs documents. Existing Market Lab pin `38bd815` stays; do not overlay.
4. **Tenant tools** — Slack, a client API, a shop system. Added per tenant after Connect exists. Not hardcoded as Tervory features.

### GitHub, how it is added

1. GitHub App named Tervory. Contents read/write, PRs, issues. No admin.
2. Owner connects once on Ops → Connections → GitHub. Token stays on the Worker / Radix vault, never in the browser.
3. Tervory’s own repos: `tervory-tisan`, `tervory-base`, `tervory-tiger`, `tervory-radix`, `tervory-market-lab`.
4. A tenant connects **their** repos when they connect GitHub. Tervory does not ship with a client repo baked in.
5. Agent tools: read file, list PRs, open PR, comment. Review means a real PR URL. If git is not connected, the control is absent.

### Rule for every later integration

- One Connect. One Disconnect.
- One “used by” list (tenant + computer).
- Agent tools appear only when connected.

## Build order

Do not start Tiger, harvest, or Teach in this plan. Do not rewrite `bin/tervory`. Do not move the live Tisan pin until you name it. Do not overlay Drive. Do not build a client’s industry into Tervory. Do not publish a case study until there is a receipt.

### 1. Strip `/app`

One Ops chat. One tenant picker. Kill the table above. Empty client pane is honest. Deploy from the Tisan clone when you name it.

### 2. One loop with no SSH

Type on Tisan. Reply in the same thread. AUTO. If the puller is down, the page says Tervory is down. Prove: send, leave, reopen, see the reply.

### 3. GitHub Connect

App + grant + one agent-opened PR on a **Tervory** repo. That is the first integration that is real.

### 4. Files in the pane

`tervory-ai --files` over the existing job-snapshot HTTPS, rendered in Ops. Leave/reopen is server-side (`~/.tervory-ai/sessions` on ZA). Stop advertising CLI flags as the product.

### 5. Tenant slot

`/app/clients/{id}` with threads and job results only. First id may be `ammosync`. No client-industry widgets.

### 6. Cloudflare as Deploy

One Ops action: deploy named Tervory Worker from the clone. Receipt on the job.

### 7. First case study, only after a receipt

One public page: tenant, job, what shipped, link to the PR or the live result. AmmoSync may be that first page. If the loop is still mock, there is no case study.

### 8. Next tenant

Another client gets a slot after one tenant can talk, leave, reopen, and open a GitHub PR from Tervory.

## What “done” looks like

You open `tervory.com/app`. You are in chat on Tisan. The agent uses GitHub and the box. You see a PR or a job result, not “confirm mock only.” You do not SSH unless Radix is on fire.

A client user opens `/app/clients/{id}` and gets the same loop for their work. Their company is not on the Tervory chrome.

The market sees a case study with a receipt. Not a talk page.

## Evidence

Owner screenshots 2026-10-09 of `tervory.com/app`: Instruct + expired models + Refresh models; scoreboard + Teach-not-ready + Boston 401; Prepare mock review; Editor/Browser unverified; Base computer + other-company rail. Live unsigned `/app` is Google OAuth. Instruct queue and ZA puller are real. Computer review, scoreboard, and studio file list are not.
