# Codex OAuth live — 29 September 2026

ChatGPT Pro Codex OAuth (`openai-codex` / Tank seat `codex-oauth` → `gpt-6-sol`) is Tank fuel on ZA and is the **default** Hermes/Tank seat. This is **not** Tervory.com Google login and **not** a paid Grok smoke.

## What was wrong

`/srv/tervory/secrets/hermes-auth.json` already held `openai-codex` (ChatGPT Pro, last refresh 2026-09-22, JWT unexpired). Tisan `hermes-tisan` `/root/.hermes/auth.json` and Tiger `hermes-tiger` `/root/.hermes/auth.json` already had the same pair (`openai-codex` + `xai-oauth`).

Host Hermes CLI (`/home/ammosync/.hermes/auth.json`) had **empty** `providers` and no `credential_pool.openai-codex`. Naming the Codex seat from the host CLI could not see the OAuth tokens. After the merge, `active_provider` and `config.yaml` still defaulted to xAI / DeepSeek until the owner named Codex as default.

Live ChatGPT Codex catalog (GET `.../codex/models?client_version=99.0.0`) no longer lists `gpt-5.4`. Hermes static defaults lead with `gpt-6-sol`.

## What this pass did

1. Merge `providers.openai-codex` and `credential_pool.openai-codex` from Tank secrets into host `~/.hermes/auth.json`. Backup first. Do **not** overwrite copilot / deepseek / xai-oauth pool rows.
2. Owner default: `active_provider` is `openai-codex`. Host `config.yaml` `model.default` is `gpt-6-sol`, `provider` is `openai-codex`, `base_url` is the Codex backend. Tisan/Tiger running containers match. Tank `defaultSeat` is `codex-oauth` first on Tisan/Base/Radix/Tiger. Market Lab stays Perplexity. AUTO stays off (no rotation). `pick_seat` / unnamed Tisan jobs use Codex.
3. Catalog GET only. No chat/completions. No $100 connection-test.

Boston `hermes-auth.json` still has `active_provider: openai-codex` with no provider payloads. Do not fix Boston from this note. Cline-tisan stays pinned to DeepSeek (`-P deepseek`).

## Proof (29 Sep 2026 21:57Z merge; 22:11Z default)

- Host `active_provider` is `openai-codex`. Config `default: "gpt-6-sol"`, `provider: "openai-codex"`, Codex `base_url`.
- Tisan and Tiger containers `active_provider` are `openai-codex` (not restarted). Tisan/Base/Radix mission tanks restarted onto the new catalog with no active jobs. Market Lab tank not restarted.
- Tank `defaultSeat` `codex-oauth` first on Tisan/Base/Radix/Tiger. Market Lab first seat remains `perplexity-sonar`.
- JWT not expired (`2026-10-02T12:01:41Z`), ChatGPT plan `pro`. Catalog GET HTTP 200, `gpt-6-sol` present.
- `hermes auth status openai-codex` → `logged in`.
- Drive ingest pin still `38bd815`. Boston harvest ladder unit still inactive. No Tiger signal. No paid completion.

## Run on ZA

```bash
# from unpacked ops tree
bash ops/za/tank/install-codex-oauth-za.sh /path/to/ops-tree
```

Do not overlay Drive ingest pin `38bd815`. Do not restart Boston `tervory-base-search.service`. Do not start idle Hermes containers. Do not signal Tiger.
