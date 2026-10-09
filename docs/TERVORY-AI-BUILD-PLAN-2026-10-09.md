# Tervory AI — build plan (reseller, every agent, client login, Radix browser)

Date: 2026-10-09. This is the plan. It is not a deploy and it does not start Tiger scrape, harvest, or Teach until the gate that names them.

AmmoSync is one client, a case-study bench. Case studies remain. Cursor leftover on `/app` is not the product. Radix is the **browser**. There is no sixth face.

**Rule against endless cycles:** each gate has one acceptance test. Fail → fix that test. Do not start the next gate. Do not write another status essay onto the site.

Live this morning (SSH): `hermes-tisan` Up; `hermes-cn` Up; `hermes-tiger` / `hermes-base` / `hermes-market-lab` / `hermes-radix` Exited. ZA `tervory-browser.service` inactive. Boston `tervory-browser` healthy 12 days. Instruct + handoff pullers active. `tervory-ai` on ZA. Harvest inactive. `nationalDbWrite` stays false.

---

## 1. Register with AI companies — you start this now

Tervory does **not** hand clients a provider key. Tervory buys models. Clients buy Tervory. Tank meters usage. AUTO picks the model. Market Lab stays Perplexity only.

Most providers do not let a random API key be “resold” as raw ChatGPT. The legal product is Tervory (hosted application). Official partner/reseller programmes are extra: better rates, invoices, the right to say you resell. Apply in parallel with the build. Do not wait for the UI.

### This week (you, no code)

1. Confirm the billing entity (company name, directors, VAT/tax number, country, bank, invoice address). Tank and every provider account use that entity.
2. Write two sentences for applications: *Tervory AI is a hosted agent product. Clients sign in, we run models and tools on our computers, they never receive provider keys. We meter usage and bill Tervory prices.*
3. Open a sheet: provider, account email, application date, status, list price, Tervory retail, resale allowed (yes / application / usage-only).
4. Create accounts and submit partner forms below. Put keys only in Radix vault / Worker secrets. Do not paste keys into chat.

### Where to apply

| Provider | What you open | Why Tervory needs it | Resale reality |
| --- | --- | --- | --- |
| **Perplexity** | [docs.perplexity.ai](https://docs.perplexity.ai) API console + sales. AWS Marketplace credits from $1,000 if procurement needs it. | Market Lab hard lock. Sonar retires 2026-09-27; Agent API is the live surface. | Buy API, include in Tervory. Ask sales for a written reseller / pass-through if you want their name on a client invoice. |
| **OpenAI** | [platform.openai.com](https://platform.openai.com) billing. Partner: [openai.com/business/partners](https://openai.com/business/partners) (Partner Network, Select / Advanced / Elite). | Default coding / Tisan site-app. | Services Agreement allows purchase via an **authorized** reseller. You are not authorized until they say so. Until then: usage inside Tervory only, no “we resell ChatGPT.” |
| **Anthropic** | [console.anthropic.com](https://console.anthropic.com). Partner: [claude.com/partners](https://claude.com/partners) (Claude Partner Network; apply free). | Heavy reasoning. | They are standing up a global reseller programme (direct + AWS/GCP/Azure). Apply now. Until approved: same as OpenAI — Tervory product, not raw Claude resale. |
| **xAI / Grok** | [console.x.ai](https://console.x.ai) — credits + API key (`https://api.x.ai/v1`). | Fast / coding class. AUTO may pick it. Do not burn paid Grok on a “hello” test. | Usage inside Tervory. Ask their sales for a commercial / reseller letter if you will print Grok on a rate card. |
| **Google Gemini** | AI Studio for a key; Vertex / Gemini Enterprise when you want invoices and quotas. | Light / standard class, images later. | Vertex is the enterprise paper. Partner / marketplace if you need to resell Google-branded access. |
| **Optional multiplexer** | OpenRouter or Together, only if you want one bill while partner apps are pending. | Temporary Tank backend. | Disclose in the sheet. Do not build the client UI around OpenRouter. |

Skip Groq / DeepSeek / Mistral until the five above have accounts. Do not paid-ping every model to “refresh.” A $0 balance or a 401 on a **non-production** probe is enough to mark the row.

### Pricing you will sell

Clients see **Tervory** prices, not a model picker.

| Tervory meter | What Tank uses | How you price |
| --- | --- | --- |
| Light | Cheap / fast (Gemini flash class, etc.) | Included in a starter plan, or cents per job. |
| Standard | Default chat / files / GitHub | Included in the business plan, overage per 1k tokens. |
| Heavy | Hard reasoning | Quoted or a high overage. Never for a database check. |
| Research | Perplexity only (Market Lab) | Per research job. No other provider. |

Formula, on the sheet: `provider_cost × (1 + margin) + Tervory_compute`. Margin starts as a number you pick (example 40%) and changes when a partner discount lands. Client invoice line is `Tervory usage`, not `gpt-…`.

### Done for §1

- Five provider accounts exist under the Tervory entity (Perplexity, OpenAI, Anthropic, xAI, Google).
- Partner applications submitted where a form exists (OpenAI, Anthropic; others via sales email).
- Sheet has list price and a draft Tervory retail.
- Keys are in the vault, not in the repo.

You can finish §1 while §2–§4 are built. Do not block the build on Elite partner status.

---

## 2. Every agent working — exact point, no cycles

An agent is **working** when a client job reaches that computer, the computer does the job, and the result is visible in the same thread. Not “unit active.” Not “page explains why it is off.”

| Computer | Live now | Working means | Start when |
| --- | --- | --- | --- |
| **Tisan** | `hermes-tisan` Up. Instruct puller active. `/app` is mock. | Brief in → files / site URL out, same thread. | Gate A (already closest). |
| **Radix** | `hermes-radix` Exited. ZA browser unit inactive. Boston `tervory-browser` healthy. | Browser tool: open URL, see page, return snapshot / extract. Client never SSH. | Gate B. |
| **Market Lab** | Hermes Exited. Perplexity lock in source. | Research job for the client’s industry, Perplexity only, citations in thread. | Gate C. |
| **Base** | Hermes Exited. Harvest off. | Search / enrich for **that client**, not the ATF 76k write. | Gate D. |
| **Tiger** | Hermes Exited. Locked. Boston task3 browsers up. | Field pass for **that client** (their competitors / their pages), through Radix browser. Not an AmmoSeek scrape. Not `nationalDbWrite`. | Gate E. |
| **Teach** | Off. One method → one box. | Copy one named skill onto one named computer after the five work. | Gate G, last. |

`hermes-cn` stays as-is (Custom Nation is a case study, not a Tervory computer).

### Gate A — Tisan loop (no SSH)

1. Strip mock from `/app` (kill list in the product plan). Case study rail stays.
2. Owner (then a case-study user) types on Tisan. Reply in the same thread. AUTO. Leave, reopen, same thread.
3. If puller down: page says Tervory is down.

**Test:** one message, one reply, reopen. No Refresh models. No mock review.

### Gate B — Radix browser attached

Radix is the browser. Four weeks already taught what not to do (see §4). Attach the existing Boston `tervory-browser` (healthy) as the tool Tisan/others call. Do not invent a new compose stack. Do not recreate `workspaces/tervory-infra`.

**Test:** instruct “open example.com and quote the title.” Thread shows a snapshot or the title. No laptop, no SSH.

### Gate C — Market Lab

Start `hermes-market-lab` only after A and B pass. Perplexity key from §1. One research job on a case-study client.

**Test:** question in → cited notes out. Any non-Perplexity model is a fail.

### Gate D — Base

Start `hermes-base` after C. Search / enrich the **client’s** market. Harvest unit stays inactive. `nationalDbWrite` stays false.

**Test:** “who are the three obvious competitors for {client}?” → a list with sources in the thread.

### Gate E — Tiger

Unlock Tiger **for client field jobs**, not for a national ammo scrape. Start `hermes-tiger` after D. It uses Radix browser. No Teach. No harvest.

**Test:** “open this competitor URL and tell me the offer.” Result in thread. If it writes a national DB, fail.

### Gate F — All five on one brief

One case-study intake (AmmoSync or another named bench). All five computers receive a job. All five post a result. Tisan’s result includes a preview URL or an honest fail.

**Test:** five results, one thread. Any computer silent is a fail.

### Gate G — Teach (last)

One method, one named box, one case study. If it copies to two boxes, fail.

### Do not

- Start E before B (Tiger without a browser is the old circus).
- Flip `nationalDbWrite`.
- Restart leftover ticket PRs.
- Rewrite `bin/tervory`.
- Overlay Drive pin `38bd815`.
- Add a sixth face.

---

## 3. Client interface — “here is my business, help me”

The business client does not get a CLI and does not get 150 pastes. They sign up in a browser. Ops may keep `tervory-ai` (Cline) for you. That is not the product the entrepreneur downloads.

### What they do

1. Sign up (Google or email). They are a **client**, not owner.
2. One form: business name, idea, industry, city / country, what they sell, what they have (site, repo, Drive, nothing). Paste as much as they want. Attach files.
3. They hit **Go**. They do not pick a model, a computer, or Teach.
4. Tervory creates a tenant + a case-study slot if they are a bench, or a normal tenant if they are paying.
5. All working computers get a job from that brief (only computers that have passed their gate).
6. Tisan builds a **preview site or app** (Cloudflare Worker / Pages from a Tervory template). Minutes, not a design agency. First cut: one landing + contact + the facts they typed. Later: their GitHub if they connected it.
7. They see one thread: progress, the preview URL, research, field notes. They can leave and reopen.

### What they never see

Tank, Refresh models, mock review, Hermes, puller, Boston/ZA, VSCodium, Cline, `nationalDbWrite`, hop keys.

### Screens (only these)

| Screen | Does |
| --- | --- |
| Sign in | Google / email. |
| New business | The form above. |
| Home | Their thread + preview URL + “connect GitHub” + “connect domain.” |
| Case studies | Owner / benches only. Rail stays. Not on the client home. |
| Ops `/app` | You. Computers + case studies + connections. |

No first-run tour. No scoreboard. Empty home is allowed if Go has not been pressed.

### Tisan “website / app in minutes”

- Templates live on the Tisan computer, not in AmmoSync’s repo.
- Brief → generate → deploy preview under `*.tervory.com` (or workers.dev until a client domain is connected).
- GitHub Connect (from the product plan) is how a later edit becomes a PR on **their** repo.
- If generate fails, the thread says failed + why. No mock “prepare review.”

### CLI

- Client: none required. Optional later: `tervory` login for people who want a terminal. Not this plan’s gate.
- You: existing `tervory-ai` on ZA. Keep it. Do not make the entrepreneur install Cline.

### Acceptance (the only one that matters)

A stranger can: sign up → fill the form → see a preview URL and at least one computer result **without** you pasting a command. First stranger may be you wearing a case-study client. Then a real bench (AmmoSync or another named client).

---

## 4. Radix is the browser — four weeks of what not to do

Radix is not a sixth “infra” face and not a leftover ticket pile. Radix **drives the browser** so every other computer can see the web. Boxes, keys, and deploy stay Radix chores; they are not the product name.

### Already true

- Boston `tervory-browser` is healthy (12 days). Task3 tiger/base browsers are up. Leave them up.
- Browser-host files already live at `/srv/tervory/runtime/browser-host`. Do not put them back under `workspaces/tervory-infra`.
- ZA browser unit is inactive and pointed at the missions-backend release compose. Fix ownership under Radix; do not invent a new tree.

### What the four weeks already taught — do not repeat

1. Do not SSH and copy-paste as the product.
2. Do not ship “Open agent browser — unverified” buttons.
3. Do not point units at deleted leftover trees.
4. Do not merge leftover Radix ticket PRs. Do not rewrite `bin/tervory`.
5. Do not create `tervory-infra` again.
6. Do not dump Cursor essays onto `/app`.
7. Do not start a second browser stack while Boston is already healthy.
8. Do not give the client compose paths, hostnames, or hop keys.
9. Do not use Tiger’s field scrape to write a national DB.
10. Do not “refresh models” as a browser action.

### What Radix must do

- One browser tool: `open`, `click`, `type`, `snapshot`, `extract`. Called by Tisan / Base / Tiger / Market Lab.
- Sessions scoped to the client job. No cross-client cookies.
- Result is a screenshot + text in the thread.
- ZA browser comes up only as a Radix-owned unit on the release compose, after Gate B’s Boston path is proven.

**Test:** same as Gate B. If a human had to SSH, Radix failed.

---

## Build order (one line)

You register providers (§1) **in parallel**.

A Tisan loop → B Radix browser → C Market Lab → D Base → E Tiger → F all five on one brief → client signup form + Tisan preview (§3) → G Teach.

Case studies stay the benches. First F and first §3 acceptance run on a case-study client, not on a new fake brand.

## What “done” is

A business client signs up, types name / idea / industry, and Tervory’s computers work — including Tisan putting a preview URL in the thread in minutes, Radix looking at the web, Market Lab researching, Base enriching, Tiger doing a field pass. You are not on a hop box. Apollo does not get a talk page. The market sees that result on a case study when it is real.
