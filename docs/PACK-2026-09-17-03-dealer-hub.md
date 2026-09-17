# Pack — Signals hub on List stock / Shop request — 17 Sep 2026 ~03:10 SAST

Status: **on git.** Do not ask him to click.

Listed stock had been stamping `WAREHOUSE_CODE` FP-AZ-01 even after a Florida customer signal wrote FP-FL-01. Shop employees could not say where the boxes sit.

## What landed

- `insertShopRow` accepts `warehouseCode`, validates against `NETWORK_WAREHOUSES`, defaults to FP-AZ-01.
- POST `/api/dealer/signals` allows `warehouseCode` on OFFER and NEED.
- GET returns `warehouses[]` so the desk does not call the consumer warehouses route.
- Signals desk: Hub select on the existing SKU + boxes row. List stock / Post shop request send it.
- TAKE mapping unchanged: CUSTOMER_SEARCH → RESERVED, everything else → TAKEN.
- Guard test: buy-desk.tsx must stay a full desk (PLACEHOLDER incident 5cea0db).

## Shop-employee truth

Hub is where those boxes sit at your shop. Not a Four Peaks allocation. Not a sale to AmmoSync. Customers never see this board. Payment is not live.

Place order / Vault / Buy desk / Tervory were not edited.

Default remains Arizona if a client omits the hub. Old listed rows stay FP-AZ-01.
