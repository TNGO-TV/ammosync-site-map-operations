# Cloudflare staging ownership — 2026-09-12

**Status:** authoritative for `ammosync-site-map-operations` staging Worker.

## Rule (Jonathan)
No workarounds or dual half-alive configs. One owner per concern.

## Binding ownership
- **Sole deploy source:** root `wrangler.jsonc` declares Worker name, account_id, D1 `DB`, R2 `RESEARCH_EVIDENCE`, `workers_dev`.
- **Vite / vinext:** `vite.config.ts` must point the Cloudflare plugin at that file via `configPath: "./wrangler.jsonc"`. It must not inject a second `d1_databases` / `r2_buckets` list.
- **Abandoned:** ChatGPT Sites project in `.openai/hosting.json` (no `project_id`, no Sites publish path). Binding *names* may remain for documentation; they do not drive deploy.

## Why
Workers Builds runs `npx wrangler deploy` against generated `dist/server/wrangler.json` merged with user `wrangler.jsonc`. Duplicate `DB` / `RESEARCH_EVIDENCE` entries fail deploy.

## Out of lane
Tervory Base / Tiger / Market Lab stay on the ZA VPS. That box is not AmmoSync HQ. This repo is AmmoSync only: build in Africa/ZA, finished product on the US box. The site edge stays on Cloudflare. Do not rename the live Worker `ammosync-site-staging`. See `docs/COMPANY.md`.
