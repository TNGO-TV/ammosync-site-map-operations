# HANDOVER-2026-09-17-10-audience-split

Full handover. No hidden notes. Source is on git.

## Law

- Consumer functions ≠ dealer functions.
- Group Buy = consumer only. API `/api/group-buys` 403 for DEALER.
- Bulk Batch = FFL name for volume. API `/api/bulk-batch` 403 unless DEALER.
- `/dealer/group-buy` redirects to `/dealer/bulk-batch`.

## Signals (Uber model — named, not live)

Intended: customer searches a SKU → signal → nearest licensed shops first → expand until claimed.
Live today: one `CUSTOMER_SEARCH` row on a shared dealer board. First Reserve wins (`RESERVED`). Shop-to-shop is `TAKEN`. No lat/lng. No radius wave. Copy says nearest routing is not live.

## Still not live

Pay-the-shop, freight, Tervory, firearms, dealer Deliver page, nearest-shop fan-out.
Place order still allocates FP-AZ-01.
