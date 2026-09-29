# Tank models — what to add (29 Sep 2026)

Owner asked before phase two (Market Lab / DeerFlow). **No paid probe.** Grok already burned a $100 card authorisation on Sunday to “test” a connection. This note is disk inventory plus a buy/top-up list. It is not a live wallet check except DeepSeek, which already returned `Insufficient Balance` from the Tisan Cline turn.

**Wiring (this pass, funds are not a blocker):** Market Lab → Perplexity only. Tisan, Base, Radix, Tiger → every Tank model. AUTO stays off. If a selected model has no funds or does not connect, Tank switches to the next model on the list. No paid probe.

## Already on ZA (do not open a second account)

| You named | On disk | Catalog seats today |
| --- | --- | --- |
| xAI OAuth | `hermes-auth.json` provider `xai-oauth` (tokens present, last refresh 2026-09-22) | `grok-oauth` → `grok-4.20-beta-latest` |
| xAI API key | `XAI_API_KEY` + `/srv/tervory/hermes/secrets/xai_api_key` | `grok-api` → same model |
| Codex OAuth | `hermes-auth.json` provider `openai-codex` (tokens present). Host Hermes CLI also holds the same provider after the 29 Sep merge. | `codex-oauth` → `gpt-6-sol` (live ChatGPT catalog; `gpt-5.4` is gone) |
| Codex / OpenAI API | `OPENAI_API_KEY` (no separate `CODEX_API_KEY` file; this **is** the API path) | `openai-api` `gpt-4o`; `openai-gpt-4.1`; `openai-gpt-4.1-mini`; `openai-gpt-5-mini` |
| Gemini + Google AI | `GEMINI_API_KEY` and `GOOGLE_API_KEY` are the **same** AI Studio key. Vertex is off. | `gemini` `gemini-2.5-pro` (stale label “not configured” — key is there); `gemini-flash` (`gemini-3.8-flash` on the Tisan runner; `gemini-2.5-flash` on operational tank) |
| DeepSeek | `DEEPSEEK_API_KEY` | `deepseek-flash`, `deepseek-v4-pro` |
| Perplexity | `PERPLEXITY_API_KEY` | `perplexity-sonar` → `sonar` |

Brave Search and Context.dev are tools, not Tank chat seats. Leave them.

OAuth on ZA is a week old. Re-login **yourself** in the vendor UI if ChatGPT/xAI say expired. Do not pay an agent to “test OAuth”.

Boston `hermes-auth.json` lists `active_provider: openai-codex` but **no** provider payloads. Do not fix Boston from this note.

## Add = credit on those same accounts

No new vendors. Top up in this order:

1. **DeepSeek** — https://platform.deepseek.com/ — **must.** Tisan Cline already hit `Insufficient Balance` (`3baf0a39-c6bf-40a6-adb0-d7a2d8b49b79`). Flash (off-peak / Cline) + V4 Pro (harder code). Prepaid, small, you control it.
2. **Perplexity** — API dashboard — **must for Market Lab.** Same key. Market Lab will not get Grok/OpenAI/Gemini/DeepSeek.
3. **Google AI Studio** — https://aistudio.google.com/ — **must.** On the Tisan runner today the only `routing_enabled: true` seat is Gemini Flash. Pay-as-you-go on that one key.
4. **OpenAI platform** — https://platform.openai.com/ — **must for API seats** (4.1 / 4.1-mini / 5-mini / 4o). This is not ChatGPT Plus. Set a **low monthly cap** so nothing can $100-authorise a “test”.
5. **ChatGPT / Codex OAuth** — no extra key. Confirm the ChatGPT plan that owns Codex is still paid. Re-login on ZA when you are at the machine.
6. **xAI** — https://console.x.ai/ — OAuth + API already there. Add prepaid credit **you** set. Do not approve another $100 connection-test hold. I will not send a Grok smoke.

## Same-key seats I will turn on in phase two (not new accounts)

**Market Lab only**

- Keep `sonar`.
- Add `sonar-pro` (and `sonar-reasoning` if the dashboard still lists it) on the **same** Perplexity key.

**Tisan, Base, Radix, Tiger (all Tank models)**

- DeepSeek Flash + V4 Pro
- Gemini Flash (live id) + Gemini Pro
- OpenAI API: 4.1-mini (cheap code), 4.1, 5-mini, 4o
- Codex OAuth `gpt-6-sol`
- Grok OAuth + Grok API (`grok-4.20-beta-latest`)

AUTO stays **off** until you say AUTO. Off-peak enrichment prefers DeepSeek Flash. If a **selected** model has no funds or does not connect, Tank switches to the next model on that face’s list.

## Do not add

- A second DeepSeek / OpenAI / xAI / Gemini / Perplexity key
- Anthropic
- ClinePass / Cline subscription
- Groq or Hugging Face this week (Tiger OCR later, Tiger’s box only)
- Vertex AI
- Nous Portal paid (Hermes still warns it is not logged into Nous; Tank is fuel)
- Any vendor “test transaction” or $100 auth hold

## How phase two treats money

I will not call a paid chat/completions URL to prove a model is connected. Proof is: key present, catalog seat named, **you** see credit on the vendor dashboard. DeepSeek is the one exception already on record from the Cline turn. Connections are in place without waiting for wallets. You load funds when you are happy.
