# Parking lot — infra map — 17 Sep 2026

Product stays parked until named. This file is the plug board for later APIs.

| Parked | Code chokepoint today | Do not do until named |
| --- | --- | --- |
| Place order hub pick | `WAREHOUSE_CODE` + `listHubInventory().allocationWarehouse` + `completeDemoVaultOrder` writes `FP-AZ-01` | Do not spend `inventory_hub_balances` as live stock |
| Nearest-shop routing | Signals hub is shop location, not Four Peaks allocation | Do not route Place order to FL/WY/GA/CA |
| Pay the shop | Dealer Buy / Signals copy | Do not move money to a shop |
| Freight at checkout | Group Buy copy: quoted when address exists | Do not invent a rate |
| Dealer Deliver page | Pickup is `/app/deliver` | Do not add `/dealer/deliver` |
| Tervory | `lib/tervory/` + worker path gated | Do not start harvest |
| Firearms | No SKU path | 12-month target |

Operator only (not git):
- VPS `ammosync@dev` GitHub key
- Drive bundle
- Tag `save/2026-09-17-00` on `fe586eb` if still missing
