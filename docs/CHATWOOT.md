# Chatwoot — Shop inbox (Dealer Portal `/dealer`)

Host `https://chat.ammosync.com` (AmmoSync Boston, CE 4.18). Shop inbox **2**. Spec of record: Thread 5 `WIDGET-INTEGRATION.md`.

## Gate — OFF by default

`CHATWOOT_WIDGET_ENABLED` must be exactly `true` for the SDK to load. Default (unset / `false`): the identity route returns `{ enabled: false }`, no `chat.ammosync.com` script is injected, and dealer Help is inert. **Command sets the flag to `true` only after GO + Figma approval.** Do not flip it in a PR.

## Scope

| Surface | Widget |
| --- | --- |
| Signed-in `/dealer` (Dealer Portal shell) | Chatwoot Shop, role `DEALER`, Help pill opens it (default bubble hidden) |
| `/app` | Intercom `CONSUMER` stays. Client Chatwoot widget is Thread 1 — not this repo. |
| `/`, `/news`, `/offers`, `/dealer-map`, `/operations` | None |

## Env names (values never in git, PRs, Figma, or chat)

| Name | Where | Notes |
| --- | --- | --- |
| `CHATWOOT_WIDGET_ENABLED` | Worker var | Flag, default off |
| `CHATWOOT_WEBSITE_TOKEN_SHOP` | Worker var/secret | Public website token, returned only from the auth-gated route |
| `CHATWOOT_HMAC_SHOP` | Worker secret (`wrangler secret put`) | Identity validation key. Server only — never in the browser bundle |

## Code

| File | Role |
| --- | --- |
| `lib/chatwoot.ts` | Base URL, SDK src, flag check, `identifier_hash = hex(HMAC_SHA256(secret, identifier))`, payload builder (fails closed). |
| `app/api/dealer/chatwoot-identity/route.ts` | POST, same-origin JSON. 401 no session, 403 no DEALER membership. Identifier bound from session member id (body ignored). `no-store`. Generic 500 `Misconfigured` if flag on but secrets missing. Runs inside the Cloudflare Worker (vinext). |
| `app/chatwoot-shop-messenger.tsx` | Help button (`[data-chatwoot-help]`), SDK inject only when enabled, `setUser` + `setCustomAttributes({ role: 'DEALER' })` on `chatwoot:ready`, `$chatwoot.reset()` on Log out. |
| `app/portal-dashboard-shell.tsx` | Mounts the above only for `shellKind === "dealer"`. Operations gets nothing. |

## CSP

The site sends no Content-Security-Policy today, so nothing blocks the widget. If a CSP is added, scope to `/dealer`: `script-src`/`frame-src`/`img-src`/`style-src https://chat.ammosync.com`, `connect-src https://chat.ammosync.com wss://chat.ammosync.com`. No `unsafe-eval`, no wildcards.

Skin/branding (Figma 41:2) is HOLD — do not restyle the widget. Money/capture stays off.
