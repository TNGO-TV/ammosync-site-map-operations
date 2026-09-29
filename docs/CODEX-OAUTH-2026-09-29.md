# Codex OAuth live — 29 September 2026

ChatGPT Pro Codex OAuth (`openai-codex` / Tank seat `codex-oauth`) is Tank fuel on ZA. This is **not** Tervory.com Google login and **not** a paid Grok smoke.

## What was wrong

`/srv/tervory/secrets/hermes-auth.json` already held `openai-codex` (ChatGPT Pro, last refresh 2026-09-22, JWT unexpired). Tisan `hermes-tisan` `/root/.hermes/auth.json` and Tiger `hermes-tiger` `/root/.hermes/auth.json` already had the same pair (`openai-codex` + `xai-oauth`, active `xai-oauth`).

Host Hermes CLI (`/home/ammosync/.hermes/auth.json`) had **empty** `providers` and no `credential_pool.openai-codex`. Naming the Codex seat from the host CLI could not see the OAuth tokens.

Live ChatGPT Codex catalog (GET `.../codex/models?client_version=99.0.0`) no longer lists `gpt-5.4`. Hermes static defaults now lead with `gpt-6-sol`. Tank still named `gpt-5.4`.

## What this pass did

1. Merge `providers.openai-codex` and `credential_pool.openai-codex` from Tank secrets into host `~/.hermes/auth.json`. Backup first. Do **not** change `active_provider` (stays `xai-oauth`). Do **not** overwrite copilot / deepseek / xai-oauth pool rows.
2. Point Tank seat `codex-oauth` at live catalog slug `gpt-6-sol` (Hermes default that the account catalog still lists). AUTO stays off. `pick_seat` still does not auto-pick Codex.
3. Catalog GET only. No chat/completions. No $100 connection-test.

Boston `hermes-auth.json` still has `active_provider: openai-codex` with no provider payloads. Do not fix Boston from this note.

## Proof (29 Sep 2026 21:57Z, catalog GET only)

- Host `~/.hermes/auth.json` 2688 → 7205 bytes, mode 600. Backup `auth.json.bak-pre-codex-20260929T215742Z`.
- `providers` includes `openai-codex`. Pool still has copilot, deepseek, xai-oauth, plus openai-codex.
- `active_provider` still `xai-oauth`. Host Hermes default model still `deepseek-v4-pro`.
- JWT not expired (`2026-10-02T12:01:41Z`), ChatGPT plan `pro`.
- Catalog GET HTTP 200, 10 slugs including `gpt-6-sol`. `gpt-5.4` absent.
- `hermes auth status openai-codex` → `logged in`. `hermes auth list` shows Codex `oauth` `device_code` alongside copilot, deepseek, xai-oauth.
- Tisan and Tiger containers still list `openai-codex` + `xai-oauth` (not restarted).
- Live Tank catalogs + radix CLI seat model patched to `gpt-6-sol`.
- Drive ingest pin still `38bd815`. Boston harvest ladder unit still inactive. No Tiger signal. No paid completion.

## Run on ZA

```bash
# from unpacked ops tree
bash ops/za/tank/install-codex-oauth-za.sh /path/to/ops-tree
```

Do not overlay Drive ingest pin `38bd815`. Do not restart Boston `tervory-base-search.service`. Do not start idle Hermes containers. Do not signal Tiger.
