# AmmoSync site staging (Cloudflare Workers)

Worker name: `ammosync-site-staging`
Build: `npm ci && npm run build`
Deploy (Workers Builds / Import Git): use repo root.

## Bindings (single source: `wrangler.jsonc`)
- D1 `DB` → `ammosync-site-staging` (`9367c43f-35fd-43bd-8f2a-60f70178237d`)
- R2 `RESEARCH_EVIDENCE` → `ammosync-site-staging-evidence`
- `vite.config.ts` uses `configPath: "./wrangler.jsonc"` so vinext does not emit a second copy of these bindings at deploy.

## Secrets to set in Cloudflare Worker settings (names only)
- GOOGLE_CLIENT_ID
- GOOGLE_CLIENT_SECRET
- AUTH_SECRET
- AMMOSYNC_OWNER_EMAILS (optional; default zenas.capetown@gmail.com)
- AMMOSYNC_OWNER_AUTH_OAI_FALLBACK (optional; use ENABLED during soak)

Google OAuth redirect: https://ammosync.co.za/auth/callback (and staging workers.dev URL /auth/callback during soak)

## Public demo on staging
Anonymous `/` on `ammosync-site-staging.zenas-capetown.workers.dev` is treated as isolated public preview (same rule as `ammosync.co.za`). Allowlisted Google owners still get the private Working Model after `/auth/sign-in`.
