# Pack — Desk model speed — 17 Sep 2026 ~10:20 SAST

Status: **on git.** Do not ask him to click.

Signed-in desks felt clunky because GET /api/model ran seven D1 reads one after another, and the vault math used a correlated subquery per custody row. Client desks also double-fetched the same GET in React Strict Mode.

## What landed

- `getDeskModel` reads positions, orders, balances, buybacks, listings, trades, consignments in `Promise.all`.
- Opening-balance subtraction is a member-scoped LEFT JOIN. Same `MAX(0, sealed - opening)` math.
- Balance INSERT OR IGNORE still runs after the parallel reads if no row exists.
- `/api/model` no longer calls `ensureDefaultConsumerAccount` before `resolvePurchasingContext` (that function already seeds).
- `readJson` dedupes in-flight GET by path, including query string. POST/PUT are not deduped.
- Model response stays `private, no-store`.

Place order / Vault / consumer Buy desk / Signals TAKE / Tervory / firearms were not edited.
Pay-the-shop and nearest-shop routing are still not live.
