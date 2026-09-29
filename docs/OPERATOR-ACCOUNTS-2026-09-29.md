# Operator desk — what to get (29 Sep 2026)

Not a spawn. Isolation: Cline workspace = Tisan only. DeerFlow = Market Lab only. Tank keys stay in Tank; BYOK copies for one companion are still one vendor account, never a shared Hermes home.

**Laptop is the interface.** VSCodium draws the window. Source, Cline sessions, Skala, secrets, and runs live on the VPS you opened. See `docs/LAPTOP-INTERFACE-2026-09-29.md`.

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

## Get on your laptop (interface only — no Tervory files)

1. **VSCodium** — https://vscodium.com/ — the window. No signup. Do not install Microsoft VS Code unless you want their marketplace. Do not `git clone` Tervory onto the laptop.
2. **Open Remote SSH** — Open VSX extension `jeanp413.open-remote-ssh` (Microsoft Remote-SSH often fails on VSCodium). Connect to **Boston** or **ZA**. Laptop config example: `ops/laptop/ssh-config.example`. Bottom-left must read `SSH: …`. Then open a `/srv/…` folder **on that box**. Tisan/Cline: ZA `/srv/tervory/workspaces/tisan`. See `docs/VSCODIUM-DESK-2026-09-29.md`.
3. **Cline** — run **on ZA**, not as a laptop store. Remote terminal: `/srv/tervory/workspaces/radix/bin/cline-tisan`. If you install the Cline extension, install it **on the SSH host**. Skip ClinePass / https://app.cline.bot. DeepSeek BYOK is Tank’s key (`https://api.deepseek.com`).
4. **DeerFlow** — clone on **ZA**, Market Lab only. Never clone it onto the laptop. Live: `/srv/tervory/workspaces/market-lab/deer-flow`.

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
