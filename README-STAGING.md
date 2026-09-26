# AmmoSync site staging (Cloudflare Workers)

Worker name: `ammosync-site-staging`
Build: `npm ci && npm run build`
Deploy: Cloudflare Workers Builds on GitHub `main` (this repo).

## Ownership (single source of truth)

| Concern | Owner |
| --- | --- |
| Worker name, account, D1, R2, `workers_dev` | `wrangler.jsonc` only |
| Cloudflare Vite plugin config | `vite.config.ts` → `configPath: "./wrangler.jsonc"` |
| Google owner auth routes / session | `app/auth/*`, `lib/owner-*` |
| Engine runtimes (Tervory / Market Lab / Tiger) | ZA VPS — not this Worker, and not the AmmoSync product deploy |
| AmmoSync | Build in Africa/ZA. Finished product deploys to US Hostinger `ammosync-us-boston` (`2.25.250.28`), `/srv/ammosync/` — see `docs/COMPANY.md` |
| ChatGPT Sites / `.openai/hosting.json` project | **Abandoned** — binding names kept for docs only; no Sites deploy |

Do not re-introduce D1/R2 into a second config file. Workers Builds merges configs and fails on duplicate binding names.

## Staging resources
- D1 `DB` → `ammosync-site-staging` (`9367c43f-35fd-43bd-8f2a-60f70178237d`)
- R2 `RESEARCH_EVIDENCE` → `ammosync-site-staging-evidence`
- Staging URL (when workers.dev enabled): `https://ammosync-site-staging.zenas-capetown.workers.dev`

## Secrets (Worker settings — names only)
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `AUTH_SECRET`
- `AMMOSYNC_OWNER_EMAILS` (use `zenas.capetown@gmail.com`)
- `AMMOSYNC_OWNER_AUTH_OAI_FALLBACK` (default **DISABLED** / unset; ChatGPT Sites + OAI dual-read retired — only honor explicit `ENABLED`)

Values live at `/srv/ammosync/private-data/owner-auth.env` on the US deploy box in `docs/COMPANY.md`. The ZA Tervory box is not HQ. Card key names only: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AMMOSYNC_AUTH_SECRET`. Never paste secrets into chat.

Google OAuth redirect for soak: `https://ammosync-site-staging.zenas-capetown.workers.dev/auth/callback`
(also keep `https://ammosync.co.za/auth/callback` for later apex — no DNS cut until Jonathan OK).

### M29 portal hosts — Authorized redirect URI to ADD (keep existing)

When Custom Domain `clients.ammosync.com` is attached to Worker `ammosync-site-staging`, add this Google OAuth redirect URI (callback path `/auth/callback`, origin-derived in `lib/owner-google-oauth.ts`):

- `https://clients.ammosync.com/auth/callback` *(ADD — clients portal first)*

Keep existing (do not remove):

- `https://ammosync-site-staging.zenas-capetown.workers.dev/auth/callback`
- `https://ammosync.co.za/auth/callback`
- any already-added `https://ammosync.com/auth/callback` / `https://www.ammosync.com/auth/callback`

**M36:** Owner auth is Google OAuth only; ChatGPT Sites + OAI dual-read retired (`AMMOSYNC_OWNER_AUTH_OAI_FALLBACK` defaults DISABLED). `.openai/hosting.json` remains abandoned binding-name metadata only.

**Portal host map (code):** `clients.ammosync.com` → `/app`; `dealers.ammosync.com` → `/dealer` (wire); `operations.ammosync.com` → `/operations` (wire). Marketing hosts unchanged. Anonymous `/` on a portal host redirects into the gated shell (not MarketingLanding).

## Public surface on staging
Anonymous `/` on `ammosync-site-staging.zenas-capetown.workers.dev` is treated as isolated public preview (same rule as `ammosync.co.za`) and serves the marketing landing. Allowlisted Google owners still get the private Working Model after `/auth/sign-in`.
