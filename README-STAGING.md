# AmmoSync site staging (Cloudflare Workers)

Worker name: `ammosync-site-staging`
Build: `npm ci && npm run build`
Deploy (Workers Builds / Import Git): use repo root.

## Secrets to set in Cloudflare Worker settings (names only)
- GOOGLE_CLIENT_ID
- GOOGLE_CLIENT_SECRET
- AUTH_SECRET
- AMMOSYNC_OWNER_EMAILS (optional; default zenas.capetown@gmail.com)
- AMMOSYNC_OWNER_AUTH_OAI_FALLBACK (optional; use ENABLED during soak)

Google OAuth redirect: https://ammosync.co.za/auth/callback (and staging workers.dev URL /auth/callback during soak)
