# PaymentCo — open 17 Sep 2026

PaymentCo is the **named rail** in `lib/commerce.ts`.
Method: `PAYMENTCO` | `AMMOSYNC_CREDIT`.
References today: `pc_test_auth_` / `pc_test_cap_` / `pc_test_buyback_` / `pc_test_exchange_`.
Merchant: Four Peaks LLC (`mrc_0001`).

This is not a shop processor. This is not Stripe Connect.

## Law that does not move

1. Customer pays AmmoSync only.
2. Shop Rescue writes `shop_payouts` **ACCRUED**. That is not a transfer.
3. ACCRUED → PAID needs an outbound transfer record. Do not flip the flag without one.
4. Place order / Group Buy / Vault proofs stay. Do not invent a second capture path beside them.
5. Buyback cash sits 14 days (`CASH_PAYOUT_DELAY_DAYS`).
6. Quote TTL is 10 minutes.
7. Freight, when live, is on our invoice. Not the shop's.
8. A Flare is not a charge to the shop.

## Who pays whom

| Event | Who pays | Who is owed |
| --- | --- | --- |
| Place order / Group Buy | Customer → AmmoSync | Four Peaks holds the lot |
| Dealer buy | Dealer → AmmoSync | Wholesale locker pickup |
| Rescue of a customer Flare | Customer still pays AmmoSync | Shop row ACCRUED |
| Buyback credit | AmmoSync credit to member | Immediate ledger |
| Buyback cash | AmmoSync cash to member | After 14-day hold |
| Consign | Not live | — |

## Open questions for the founder

1. Is PaymentCo **our name** for the existing rail (`pc_test_*` going live), or an **external** processor with keys we do not have in this repo?
2. Capture moment: authorize at quote, capture at place order, or capture at pickup?
3. Refund: if custody reverses, does the money reverse in the same step?
4. First slice you want on git: **ops ledger** (see every INTENT / CAPTURED / REFUNDED / ACCRUED) or **live keys**?

No money moves until those four have answers.
