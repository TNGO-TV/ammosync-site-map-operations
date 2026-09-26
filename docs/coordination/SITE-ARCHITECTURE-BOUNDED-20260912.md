# AmmoSync site architecture — bounded plan (2026-09-12)

**Status:** plan for Jonathan approval. No apex DNS cut in this document.
**Owner:** Ops Web (site + Cloudflare + VPS layout only). Does **not** own Tervory Base / Tiger / Market Lab learning engines.
**Home (current):** [`docs/COMPANY.md`](../COMPANY.md). Build in Africa/ZA. The finished AmmoSync product deploys to US Hostinger `ammosync-us-boston` (`2.25.250.28`), `/srv/ammosync/`. `41.222.36.225` below is the ZA Tervory box. It is not AmmoSync HQ. Tervory does not own AmmoSync. Do not rename live `ammosync-site-staging`.

## Goal
One Cloudflare Worker edge for the AmmoSync website, with app-owned Google owner login, public demo isolated from live money. Tervory / Tiger / Market Lab stay on the ZA VPS. That box is not the AmmoSync product deploy.

## Three layers (do not blur)

### 1. Public demo (anonymous)
- Surfaces: home working-model demo, public dealer-map preview, dummy commerce under fail-closed `DEMO`.
- Gate: public-preview isolation (`PUBLIC_PREVIEW_ISOLATED` / related flags) so APIs do not expose live engines or regulated writes.
- Host today: staging Worker `ammosync-site-staging` on workers.dev.
- Host later (Jonathan OK only): `ammosync.co.za` → same Worker; `ammosync.com` reserved for US production.

### 2. Owner tools (Google allowlist)
- Auth: `/auth/sign-in` → Google → `/auth/callback` → HMAC session cookie.
- Allowlist: `AMMOSYNC_OWNER_EMAILS` (default `zenas.capetown@gmail.com`).
- Ops Web M36: ChatGPT Sites + OAI dual-read **retired**. `AMMOSYNC_OWNER_AUTH_OAI_FALLBACK` defaults DISABLED (honor explicit ENABLED only). Owner gates are Google OAuth only (no SIWC revival).
- Owner surfaces: `/operations/provider-tests`, research-capture / Market Lab owner UI, dealer claim/manage, `/tervory` (+ map), operations console bits that require owner.
- Binding/secrets ownership: Worker secrets + `wrangler.jsonc` only (see `CF-STAGING-OWNERSHIP-20260912.md`).

### 3. Engines (VPS — other pillars own implementation)
- The 2026-09-12 plan named Linux VPS `41.222.36.225` under `/srv/ammosync/...` as the engine host. That address is the ZA Tervory box, not the AmmoSync product deploy. Build stays in Africa/ZA. Current home: [`docs/COMPANY.md`](../COMPANY.md). **Never** Jonathan’s laptop.
- Site Worker may **proxy** bounded, authenticated requests to VPS engines; it must not absorb Tervory/Tiger/Market Lab learning work.
- Known services (Ops observes, does not rewrite): tervory-api / worker / https, market-lab observer/collector; Tiger unit may be absent.

## Data on the edge
- D1 `DB` — site commerce / Tervory registry tables used by the Worker.
- R2 `RESEARCH_EVIDENCE` — evidence / capture objects.
- Staging resources are dedicated (`ammosync-site-staging` / `ammosync-site-staging-evidence`); do not point staging at Sites production D1/R2 without an explicit restore plan.

## Cutover sequence (locked)
1. **Now:** staging workers.dev + Google soak + secrets. No apex change.
2. **After soak proof:** disable OAI fallback; keep Google as sole owner auth.
3. **Hosting exit (later):** restore/migrate D1/R2 as needed; point `ammosync.co.za` at Jonathan’s Worker; retire ChatGPT Sites.
4. **Production hostname (later):** `ammosync.com` when US production is ready.

Cloudflare Access remains a **later** edge option after Jonathan owns the Worker gateway — not a substitute for Google soak on staging.

## Out of scope for Ops Web
- Tervory Base ≥1000 AZ / trading-name learning work (Tervory pillar).
- Tiger capture pipelines; Market Lab ingestion/analysis learning loops.
- Any workload on AMMOSYNC Windows laptop.

## Success for this milestone
- Staging URL serves public demo + `/auth/*`.
- Jonathan completes Google login soak on owner pages.
- Architecture ownership above is agreed; next mutate only what Jonathan approves (usually apex cutover prep).
