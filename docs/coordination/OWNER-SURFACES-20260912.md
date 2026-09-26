# Owner product surfaces — architecture slice (2026-09-12)

**Status:** coding slice in progress. No apex DNS. No PublicDemoExperience work.

## Auth
- Sole owner gate: Google session via `requireOwnerUser` (`lib/owner-user.ts`).
- Dual-read OAI fallback remains available until soak proves Google alone.
- Research/provider owner APIs use `requireOwnerResearchMember`.

## Routes (Ops Web ownership)
| Route | Purpose |
| --- | --- |
| `/operations` | Owner hub (Google required) |
| `/operations/research-capture` | Feed the engine — first-class capture UI |
| `/operations/provider-tests` | Provider diagnostics |
| `/tervory`, `/tervory/map` | Owner Tervory UI (engines on VPS) |
| `/dealer-map/claim` | Claim flow |
| `/auth/sign-in|callback|sign-out` | Google OAuth |

## Boundaries
- Cloudflare Worker + D1/R2: site edge only (`wrangler.jsonc` sole bindings owner).
- Tervory / Market Lab / Tiger learning engines: ZA VPS. Not the AmmoSync product deploy. Worker may proxy, not absorb. See `docs/COMPANY.md`.
