# Tervory AI — how we actually get this built

9 October 2026

This is a plan, not a launch. AmmoSync is one client and a case study, not Tervory. The case study list stays. Radix is the browser. We are not inventing another department called infra.

I checked the boxes this morning. Tisan’s worker is running. Custom Nation’s worker is running. Tiger, Base, Market Lab and Radix are stopped. The browser in Boston has been healthy for twelve days. The browser unit in South Africa is off. The two pullers that carry instructions are running. Harvest is off, and it stays off.

We finish one step and prove it before we start the next. If a step fails, we fix that step. We do not write another lecture onto the website.

---

## 1. Signing up with the AI companies

You can do this now, while the product is still being built.

Tervory buys access from the model companies. Clients buy Tervory. They never see a provider key, and they never pick a model. We choose the model for the job. Market Lab only ever uses Perplexity.

You cannot simply take an OpenAI key and “resell ChatGPT.” That is not how their contracts work. What you are allowed to sell today is Tervory itself: someone logs in, our computers do the work, we bill them for Tervory. The partner programmes at OpenAI and Anthropic are how you later get better prices and the right to put their names on a rate card. Apply anyway. Do not wait for the website to be pretty.

This week, use the Tervory company name, tax number, and invoice address on every account.

Write two honest sentences for the forms: Tervory AI is a hosted product. Clients sign in. We run the models on our machines. They never receive our keys. We charge Tervory prices.

Keep a simple sheet: who you applied to, the email you used, the date, whether they accepted you, what they charge, and what you intend to charge.

Open these five first.

**Perplexity.** This is Market Lab. Start at [docs.perplexity.ai](https://docs.perplexity.ai). Their older Sonar product ends on 27 September 2026; the live product is their Agent API. If a finance team later needs to buy through Amazon, they sell credits on AWS Marketplace from a thousand dollars.

**OpenAI.** Billing at [platform.openai.com](https://platform.openai.com). Partner application at [openai.com/business/partners](https://openai.com/business/partners). Until they accept you as a reseller, do not tell the market you resell ChatGPT. You sell Tervory, which happens to use OpenAI among others.

**Anthropic.** Console at [console.anthropic.com](https://console.anthropic.com). Partner application at [claude.com/partners](https://claude.com/partners). It is free to apply. They are building a proper reseller programme. Same rule: until they say yes, you sell Tervory, not raw Claude.

**xAI (Grok).** [console.x.ai](https://console.x.ai). Load credits, create a key, put the key in the vault. Do not spend money on a test that only proves the key works.

**Google Gemini.** AI Studio is enough for a key. Vertex is what you want when you need a proper invoice and a quota you can grow.

Skip the long tail (Groq, DeepSeek, Mistral) until those five have accounts. Do not run paid “hello world” calls against every model. If the account exists and the key is in the vault, that row is done.

What the client sees on an invoice is Tervory usage, in four bands: cheap work, ordinary work, hard work, and research. Research is Perplexity only. Hard work is never used for a simple lookup. You pick a margin (forty percent is a reasonable start) and change it when a partner discount arrives.

You are finished with this part when all five accounts exist, the partner forms are in, the sheet has a draft price, and the keys are in the vault rather than in a chat window.

---

## 2. Getting every computer working

A computer is working when a client’s request reaches it, it does the job, and the answer comes back in the same conversation. A green service light is not enough. A page that explains why something is off is not enough.

Right now only Tisan is close.

**First, Tisan.** Take the junk off the control room — the mock review, the refresh-models button, the tour, the sermons. Leave the case studies where they are. You type a message. Tisan answers in the same conversation. You leave and come back, and the conversation is still there. If the puller is down, the page says Tervory is down. That is the whole test.

**Second, Radix, the browser.** We already have a healthy browser in Boston. We attach it so Tisan and the others can say “open this page” and get a picture and the text back. We do not build a second browser. We do not bring back the old infra folder. The test is simple: ask it to open a public page and read the title. Nobody uses SSH to do that.

**Third, Market Lab.** Turn it on only after Tisan and the browser work. One research question about a case-study client. The answer must come from Perplexity and must show its sources. If any other model answers, we failed.

**Fourth, Base.** Turn it on after Market Lab. It looks up the client’s market, not a seventy-six-thousand-shop government file. Harvest stays off. We do not turn on the national write. The test: name three obvious competitors, with sources, in the conversation.

**Fifth, Tiger.** Turn it on after Base, and only for that client’s own field work — their competitors, their pages — through Radix’s browser. This is not a nationwide ammunition scrape. The test: open a competitor’s page and say what they are offering. If it writes a national database, we failed.

**Then all five at once.** Take one case-study client, give them a single brief, and require a result from each computer in one conversation. Tisan’s result is a preview website, or an honest “I could not build it,” with the reason. If one computer stays silent, we failed.

**Teach comes last.** One method, copied onto one named computer, for one case study. If it lands on two computers, we failed.

Do not start Tiger before the browser works. Do not rewrite the Radix box tool. Do not put the Drive pin back. Do not invent a sixth computer.

---

## 3. What the client actually uses

The entrepreneur does not install a terminal. They do not copy and paste thirty commands. That Cline tool on the South African box is yours. It is not what we hand a customer.

They sign up with Google or an email address. They fill in one page: the name of the business, the idea, the industry, the city, what they sell, and everything else they are willing to tell us. They can paste and they can attach files. They press Go. They do not choose a model. They do not choose a computer.

Tervory then puts every computer that already works onto that brief. Tisan builds a first website from a Tervory template — a landing page, a way to get in touch, and the facts they typed — and puts it on a Tervory address within minutes. Later they can connect their own GitHub and their own domain. What they see when they come back is one conversation: how it is going, the preview link, the research, the notes from the field.

They never see model names, mock reviews, Hermes, Boston, Cape Town, or keys.

The only screens that belong in the product are sign in, the new-business form, their home (the conversation and the preview), the case studies (for us, as benches), and your own control room.

If Tisan cannot build the preview, the conversation says so. We do not show a fake “prepare review” button.

This part is done when a stranger can sign up, fill the form, and get a preview link and at least one real result without you being on the call. The first stranger can be you, logged in as a case-study client. Then we run it on a real bench.

---

## 4. Radix is the browser

Radix looks at the web so the other computers do not have to guess. Keys, boxes and deploys can still live with Radix. That does not make it a separate company.

Boston’s browser is already up. Leave it up. The files it needs are in the runtime folder, not in a workspace called infra. South Africa’s browser is off; we turn that on under Radix after Boston has been proven as a tool, not before.

The last four weeks already showed us what not to do. Do not make logging into a box the product. Do not ship a button that says the browser is unverified. Do not point services at folders we have already thrown away. Do not merge the old leftover Radix tickets. Do not rewrite the box command. Do not create “tervory-infra” again. Do not dump another pile of generated prose on the site. Do not stand up a second browser while the first one is healthy. Do not show a client host names or keys. Do not let Tiger write a national database. Do not make anyone refresh a model list in order to look at a web page.

What Radix should do is ordinary: open a page, click, type, take a picture, pull the text. Each job keeps its own cookies. The picture and the text come back in the conversation. If a person had to log into a server to make that happen, Radix is not finished.

---

## The order

You register with the five companies at the same time as we build.

We prove Tisan first, then the browser, then Market Lab, then Base, then Tiger, then all five on one brief, then the sign-up form and the preview site, then Teach.

The first full run is a case study, not a made-up seventh brand.

We are finished when a real business can sign up, tell us who they are, and watch Tervory go to work — a site in minutes, research, a look at the market, a look at a competitor’s page — without you sitting on a server. Apollo can keep talking. We publish that result when it has actually happened.
