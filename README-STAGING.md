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
| Engine runtimes (Tervory / Market Lab / Tiger) | Linux VPS — not this Worker |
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
- `AMMOSYNC_OWNER_AUTH_OAI_FALLBACK` (`ENABLED` during soak)

Source of truth for values: VPS `/srv/ammosync/private-data/owner-auth.env` (and box-secrets card keys `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AMMOSYNC_AUTH_SECRET`). Never paste secrets into chat.

Google OAuth redirect for soak: `https://ammosync-site-staging.zenas-capetown.workers.dev/auth/callback`
(also keep `https://ammosync.co.za/auth/callback` for later apex — no DNS cut until Jonathan OK).

### M29/M30/M31/M32/M33/M34/M35 portal hosts — Authorized redirect URIs to ADD (keep existing)

When portal Custom Domains are attached to Worker `ammosync-site-staging`, add these Google OAuth redirect URIs (callback path `/auth/callback`, origin-derived in `lib/owner-google-oauth.ts`):

- `https://clients.ammosync.com/auth/callback` *(ADD — client portal)*
- `https://dealers.ammosync.com/auth/callback` *(ADD — dealer portal host)*
- `https://operations.ammosync.com/auth/callback` *(ADD — operations portal host)*

Keep existing (do not remove):

- `https://ammosync-site-staging.zenas-capetown.workers.dev/auth/callback`
- `https://ammosync.co.za/auth/callback`
- any already-added `https://ammosync.com/auth/callback` / `https://www.ammosync.com/auth/callback`

**Portal host map (code):** `clients.ammosync.com` → `/app` (M30 member desk when signed in); `dealers.ammosync.com` → `/dealer` (M31 dealer desk when signed in); `operations.ammosync.com` → `/operations` (M32 operations desk when signed in). **M33:** host-aware nav — on portal hosts, “Marketing site” uses absolute `https://ammosync.com` (relative `/` is not marketing). Marketing CTAs use absolute client/dealer portal origins. **M34:** marketing home type-scale/CTA polish + join/dealers flow clarity; portal-host mappings unchanged. **M35:** Inter font loads via Google Fonts in `app/layout.tsx`; Worker cron `* * * * *` declared in `wrangler.jsonc` `triggers` (keeps live CF schedule across deploys). OAuth portal redirect URI confirm/ADD still needed; portal-host mappings unchanged. Marketing hosts unchanged. Anonymous `/` on a portal host redirects into the gated shell (not MarketingLanding).

## Public surface on staging
Anonymous `/` on `ammosync-site-staging.zenas-capetown.workers.dev` is treated as isolated public preview (same rule as `ammosync.co.za`) and serves the marketing landing. Allowlisted Google owners still get the private Working Model after `/auth/sign-in`.
