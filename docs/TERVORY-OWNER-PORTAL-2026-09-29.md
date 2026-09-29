# Tervory owner portal + backend — 29 September 2026

Owner go. This is the **Tervory operator portal**, not the AmmoSync client/dealer portal in this ops repo.

Laptop is the interface only (`docs/LAPTOP-INTERFACE-2026-09-29.md`). VSCodium Remote-SSH is how you sit at the desk. Do not start Browser/Artisan from this note.

## Two products (do not mix)

| Product | URL | Who | What it is |
| --- | --- | --- | --- |
| **Tervory owner portal** | `https://tervory.com/app` | You | Mission Control. Scoreboard, Skala, Base / Tiger / Market Lab desks, Data centre. |
| **Tervory public site** | `https://tervory.com` | Public | Landing. Owner sign-in is the bottom-right door into `/app`. |
| **AmmoSync portals** | `clients.ammosync.com`, `dealers.ammosync.com` | Customers / dealers | Case-study product. FFL/price **data** stays in AmmoSync. Not this pass. |

Radix and Tisan stay industry-neutral. They do not absorb AmmoSync dealer rows.

## Backend (where truth lives)

The Worker is the door. The boxes are the house.

| Piece | Where | Job |
| --- | --- | --- |
| Cloudflare Worker `tervory-site` | Edge | Public pages, owner session, `/app` shell, Skala R2 list/get/put |
| Remainder board API | `https://tervory-api.ammosync.co.za/job-snapshot` | National picture JSON. `nationalDbWrite` stays **false**. |
| Tank | ZA | Fuel. AUTO off. Named seat; next on the list if no funds / no connect. Market Lab = Perplexity only. |
| Hermes | One Docker box per face | Closed learning. Never share `hermes/data`. |
| Skala | ZA `/srv/tervory/skala` + R2 `SKALA` | Methods. **Skala → Teach → one named box.** |
| Cline | ZA Tisan only | Engineering companion. Wrapper `/srv/tervory/workspaces/radix/bin/cline-tisan`. |
| DeerFlow | ZA Market Lab only | `127.0.0.1:2026`. Perplexity from Tank. |
| VSCodium | Laptop app + Remote-SSH server on the VPS | Window. Files stay on the box you opened. |

## Signed-in `/app`

Live Worker (version `a86f2cd4-cd63-487c-a1b1-dd73886e3224`) is the standing-truth scoreboard on exact `/app`. Tickets/studio 404.

Tisan git `cursor/slim-app-0407` PR **#44** intercepts exact `/app` as Harvest / Tanks / Market Lab / Skala / Laptop. ZA `/srv/tervory/workspaces/tisan` matches that branch and is the public Worker. Do not wrangler-deploy from the archived `mc-notes` tree. `docs/SITE-DEPLOY-2026-09-29.md`.

Desks that already exist and stay:

| Path | Desk |
| --- | --- |
| `/app/skala` | Skala. Teach one named box. |
| `/app/base` | Base. Do not take Idaho harvest. |
| `/app/tiger` | Tiger. Do not signal. |
| `/app/market-lab` | Market Lab. Perplexity / DeerFlow. |
| `/app/data-centre` | Remainder board + FFL CSV. Honest empty when empty. |

Do not rebuild the Grok ticket desk.

## How you work it

1. VSCodium on the laptop → Remote-SSH `za` or `boston` (`docs/VSCODIUM-DESK-2026-09-29.md`).
2. Open **one** `/srv/…` workspace. Tisan/Cline: ZA `/srv/tervory/workspaces/tisan`.
3. Site edits: GitHub `zenascapetown-code/tervory-tisan` while SSH’d — not a laptop clone.
4. Teach: Skala on ZA, then Teach onto one named box.

## Not this note

Browser, Artisan, African/Euro spawn, wrangler deploy, taking harvest, signalling Tiger, AmmoSync dealer checkout.
