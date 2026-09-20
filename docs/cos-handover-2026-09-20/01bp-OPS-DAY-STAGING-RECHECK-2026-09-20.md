# Ops Day STOP — Staging workers.dev recheck — PASS — 2026-09-20 ~09:42 PT

## Milestone
Unsigned staging parity after resume. HOLD merges. No Jonathan.

## Result
| URL | Status | Location |
|---|---|---|
| `https://ammosync-site-staging.zenas-capetown.workers.dev/` | 200 | `-` |
| `https://ammosync-site-staging.zenas-capetown.workers.dev/offers` | 200 | `-` |
| `https://ammosync-site-staging.zenas-capetown.workers.dev/news` | 200 | `-` |
| `https://ammosync-site-staging.zenas-capetown.workers.dev/dealers` | 200 | `-` |
| `https://ammosync-site-staging.zenas-capetown.workers.dev/dealer-map` | 200 | `-` |
| `https://ammosync-site-staging.zenas-capetown.workers.dev/robots.txt` | 200 | `-` |
| `https://ammosync-site-staging.zenas-capetown.workers.dev/favicon.ico` | 404 | `-` |
| `https://ammosync-site-staging.zenas-capetown.workers.dev/favicon.svg` | 200 | `-` |
| `https://ammosync-site-staging.zenas-capetown.workers.dev/sitemap.xml` | 200 | `-` |
| `https://ammosync-site-staging.zenas-capetown.workers.dev/app` | 307 | `location: https://ammosync-site-staging.zenas-capetown.workers.dev/auth/sign-in?return_to=` |
| `https://ammosync-site-staging.zenas-capetown.workers.dev/auth/sign-in` | 302 | `location: https://accounts.google.com/o/oauth2/v2/auth?client_id=280467506422-6bff9inqc1sc` |

## Notes
Staging still lacks #59 robots/favicon until that PR deploys. Auth shape still 302/307 Google (#55 branded).

## Evidence
`staging-recheck-2026-09-20/results.tsv`
