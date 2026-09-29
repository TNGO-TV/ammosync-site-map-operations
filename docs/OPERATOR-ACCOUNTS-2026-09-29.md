# Operator desk — what to get (29 Sep 2026)

Not a spawn. Isolation: Cline workspace = Tisan only. DeerFlow = Market Lab only. Tank keys stay in Tank; BYOK copies for one companion are still one vendor account, never a shared Hermes home.

## Already on the boxes (do not open a second account)

| Vendor | Where it already lives |
| --- | --- |
| DeepSeek (Flash + V4 Pro) | Tank registers + `DEEPSEEK_API_KEY` in ZA `hermes-providers.env` |
| Perplexity | `PERPLEXITY_API_KEY` in the same file (Market Lab only) |
| Gemini / Google | Tank / `GEMINI_API_KEY` |
| OpenAI | Tank + `OPENAI_API_KEY` |
| xAI | `XAI_API_KEY` |
| Brave Search | ZA `brave_api_key` |
| GitHub | `zenascapetown-code` |
| Cloudflare | existing token |
| Google (tervory.com owner) | `zenas.capetown@gmail.com` |
| Context.dev | ZA `context_dev_api_key` |

## Get on your laptop (no new vendor account)

1. **VSCodium** — https://vscodium.com/ — download for your OS. No signup. Do not install Microsoft VS Code unless you want their marketplace.
2. **SSH onto Boston and ZA** from that machine (the hop key you already use). VSCodium Remote-SSH from Microsoft often **does not** work on VSCodium; use the terminal, or the Open VSX extension **Open Remote SSH** (`jeanp413.open-remote-ssh`).
3. **Cline** — prefer **CLI + BYOK**, not ClinePass. Extension from [Open VSX Cline](https://open-vsx.org/) or Cline’s GitHub `.vsix`. Sign-in at https://app.cline.bot is **optional**; skip it if you paste DeepSeek into Cline settings (OpenAI-compatible, `https://api.deepseek.com`).
4. **DeerFlow** — no SaaS account. Clone https://github.com/ByteDance/deer-flow with the GitHub you already have. First admin is `{your-deploy}/setup`. Later, after go, ZA only, Market Lab only.

## Log in and check credit (existing accounts)

Do not open a second key. Do not approve $100 “test” authorisations. See `docs/TANK-MODELS-RECOMMEND-2026-09-29.md`.

- https://platform.deepseek.com/ — **empty today** (Tisan Cline `Insufficient Balance`). Off-peak + Cline BYOK
- Perplexity API dashboard — Market Lab only
- https://aistudio.google.com/ — Gemini / Google AI (one key; Vertex off)
- https://platform.openai.com/ — API seats (set a low monthly cap). ChatGPT/Codex OAuth is the ChatGPT plan, not a second API key
- https://console.x.ai/ — Grok OAuth + API. Prepaid only; no connection-test holds
- GitHub — already in
- Cloudflare — already in

## Do not create

- A second DeepSeek / OpenAI / xAI / Gemini key “for Cline” unless Tank’s key is retired. One vendor account; isolation is **which box** sees the files.
- Cline subscription / ClinePass
- Cursor as the product shell
- Void (archived)
- Euro VPS (December 2026)
- Anthropic, unless you later want it in Tank on purpose

## Later, not this week

- Hugging Face or Groq only if you add a Llama-class OCR route for **Tiger’s box**
- Euro host (Hetzner/OVH/etc.) for Shot Bonus Europe
