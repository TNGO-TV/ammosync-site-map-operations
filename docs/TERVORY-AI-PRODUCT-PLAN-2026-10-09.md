# Tervory AI — product plan

Date: 2026-10-09. Owner screenshots of live `tervory.com/app` are the evidence. This is a plan, not a deploy.

AmmoSync is **one client**. It is not Tervory. Tervory does not contain that client’s desks, stamps, maps, or commerce. Shot Bonus, TNGo, Custom Nation, LOKD are other clients, later.

**Case studies remain.** They are the benches Tervory tests ideas on. AmmoSync is one of those benches — one client — not Tervory. Apollo AI talks to the market. A case study is where an idea either ships a result or fails in the open.

Cursor is already in this site. Cloud Agent sessions (this one included) wrote the mock `/app`: refresh models, confirm mock, scoreboard essays, VSCodium-unverified. That is Cursor talk dumped onto Tervory. The plan is to keep the case-study rail and make those pages do work, not to delete them or write another Cursor essay.

## Verdict

`/app` is not a portal. It is Cursor-written constraint copy: mock review, refresh models, Teach-not-ready, Boston 401, scoreboard essays, VSCodium-unverified. The CASE STUDY list is not that problem. The empty buttons on those pages are.

The operating loop is still SSH to ZA and Boston, then copy-paste. That is not a shell. Integrations exist as report pages and PTY folder labels, not as Connect → the agent uses it.

## What Tervory is

Tervory AI is its own system. A person at a client opens it: chat, files, tools, connections, leave and reopen. It is not a Cursor skin and it is not more Cursor copy on `tervory.com`.

| Piece | What it is | What it is not |
| --- | --- | --- |
| Tervory AI | The product. Chat, files, tools, connections on named computers. | Any client’s website or trade. |
| Client | A tenant. First tenant today is AmmoSync. | Tervory. A computer. |
| Case study | A named client used as a bench to test a Tervory idea. Rail stays. | Tervory itself. A computer. Apollo copy. |
| Five computers | Tisan, Base, Tiger, Market Lab, Radix. Tervory’s machines. | Client brands. |
| Radix | The browser. Also holds box/keys/deploy so there is no sixth face. | `tervory-infra`. A leftover ticket PR. |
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

Tervory is not a Cursor skin. Cursor already wrote enough of this site. The loop has to run on Tervory’s computers and be proven on a case study, or it is more talk.

The client’s market stays on the client’s own site. Tervory never ships their catalog, their map, or their checkout.

## Case studies remain

They sit on the rail: AmmoSync, Custom Nation, TNGo, LOKD (Shot Bonus when you name it). That list stays. It is not decoration and it is not a computer.

A case study is the place you **test an idea**:

1. Pick the client on the CASE STUDY rail.
2. Run the idea on a Tervory computer (Tisan / Base / Tiger / Market Lab / Radix).
3. The client’s own tools are connected (GitHub first), not hardcoded into Tervory.
4. Either a real result lands, or the idea is marked failed. No “next on that page.”

Apollo AI talks to the market. Tervory uses case studies so an idea is tried on a real client before anyone talks. Live routes already exist (`/app/base/cases`, `/app/base/cases/ammosync`). Keep them. Strip the mock copy on those pages. Do not invent a second case-study product.

AmmoSync is the first bench because it is the first client. It is still not Tervory.

## Two portals

Split `tervory.com/app`. You can open both. A client user cannot open Ops.

### Ops — Tervory

URL: `/app`

You. One screen, three panes:

1. **Chat** on one named computer (default Tisan). AUTO model. Market Lab is Perplexity with no picker.
2. **Work** — current job, files on that box, last reply. Leave and reopen here, not in `localStorage`.
3. **Connections** — GitHub, Cloudflare, Drive, then whatever that tenant connected. Connect is one click. Not a report.

Computers are one picker. Case studies are the other. Teach, Tiger signal, and harvest stay off the chrome until you name them.

### Client — a tenant on a case study

URL: existing case routes (`/app/base/cases/{id}` until a cleaner `/app/cases/{id}` is named).

That tenant’s operators. They see their threads, their jobs, and their results. Cline, Hermes, and Deep Research do the work. They should not see mock review or hop keys.

Empty state is allowed. Fake results are not. The page is Tervory running a case study, not the client’s company.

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
| Cursor leftover on `/app` (mock review, unverified editor, tour essays) | This site was written through Cursor. That copy is the bullshit. Case studies stay; the leftover goes. |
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

Do not start Tiger, harvest, or Teach in this plan. Do not rewrite `bin/tervory`. Do not move the live Tisan pin until you name it. Do not overlay Drive. Do not build a client’s industry into Tervory. Do not remove the CASE STUDY rail. Do not add more Cursor copy.

### 1. Strip `/app`

One Ops chat. Computers + case studies stay on the rail. Kill the mock table above. Empty case page is honest. Deploy from the Tisan clone when you name it.

### 2. One loop with no SSH

Type on Tisan. Reply in the same thread. AUTO. If the puller is down, the page says Tervory is down. Prove: send, leave, reopen, see the reply.

### 3. GitHub Connect

App + grant + one agent-opened PR on a **Tervory** repo. That is the first integration that is real.

### 4. Files in the pane

`tervory-ai --files` over the existing job-snapshot HTTPS, rendered in Ops. Leave/reopen is server-side (`~/.tervory-ai/sessions` on ZA). Stop advertising CLI flags as the product.

### 5. Case study pages do the loop

Keep AmmoSync / Custom Nation / TNGo / LOKD. Each page: thread + job result for that client. No industry widgets. First idea to test is the no-SSH loop + GitHub Connect on AmmoSync.

### 6. Cloudflare as Deploy

One Ops action: deploy named Tervory Worker from the clone. Receipt on the job.

### 7. Next idea on the same benches

Another idea gets a case-study run after one idea has a real result on one client. Another client gets added to the rail when you name it.

## What “done” looks like

You open `tervory.com/app`. You are in chat on Tisan. The agent uses GitHub and the box. You see a PR or a job result, not “confirm mock only.” You do not SSH unless Radix is on fire.

A case study page runs that same loop against one client. Their company is on the CASE STUDY rail, not on the computer rail.

The market sees a result that happened on a case study. Not Apollo talk. Not more Cursor copy.

## Evidence

Owner screenshots 2026-10-09 of `tervory.com/app`: Instruct + expired models + Refresh models; scoreboard + Teach-not-ready + Boston 401; Prepare mock review; Editor/Browser unverified; computers + CASE STUDY rail (AmmoSync and the others). The rail stays. The mock copy is Cursor leftover. Live unsigned `/app` is Google OAuth. Instruct queue and ZA puller are real. Computer review, scoreboard, and studio file list are not.
