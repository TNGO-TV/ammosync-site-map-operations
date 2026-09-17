# Pack — Shop-employee trainer copy — 17 Sep 2026 ~10:00 SAST

Status: **on git.** Do not ask him to click.

A shop clerk who is not the owner was still able to read Buy, Bulk Batch, Consign, and the dealer home cards as if pay-the-shop, multi-hub locker pickup, or shop on-hand were live.

## What landed

- Dealer home Signals card names Hub: where those boxes sit at your shop — not a sale and not a Four Peaks allocation.
- Dealer home Consign card: AmmoSync inspects. Payment to you is not live. Customers never see this.
- Dealer Buy: Four Peaks Arizona locker today. Hub pick on this desk is not live. On-hand is network shelf, not the shop counter. Money does not pay the shop.
- Bulk Batch lede: dropped the consumer Group Buy assumption. Confirm does not pay your shop.
- Consign: sell-to-us. AmmoSync inspects. Payment not live. Trainer label on Inspection complete.
- Guard strings added to `tests/ops-m28-dealer-finish.test.mjs`.

Place order / Vault / consumer Buy desk / Signals TAKE mapping / Tervory / firearms were not edited.
Pay-the-shop and nearest-shop routing are still not live.
No dealer Deliver page.
