# PaymentCo

PaymentCo is **our own Stripe**. Standalone processor. Built from the ground up.
Not a wrapper. Not Gearfire. Not a shop merchant-account product.

AmmoSync is **merchant one** on PaymentCo.
This Worker is the merchant app. It calls PaymentCo. It is not PaymentCo.

## Split

| | PaymentCo | AmmoSync |
| --- | --- | --- |
| What it is | Processor. Gateway, ledger, capture, refund, payout rails | First merchant. Custody, shelf, Signals, vault |
| Who the customer pays | PaymentCo settles to the merchant | The customer is buying from AmmoSync |
| Shop Rescue | Later: payout instruction from the merchant | ACCRUED row only until a PaymentCo payout exists |
| Other merchants | Yes, later | No. AmmoSync stays AmmoSync |

## Start from the bottom

Do not skin Stripe and call it done.
Bottom-up order (research, then keys, then code — not tonight):
1. Sponsor bank / acquiring relationship that will touch ammunition
2. Processor + ledger (authorize, capture, refund, reject)
3. Gateway the merchant app calls (`pc_` references stop being `_test_` when this is live)
4. Payout rail for ACCRUED shop rows and buyback cash
5. Other merchants after AmmoSync is boringly correct

`lib/commerce.ts` already names the method `PAYMENTCO`. Those `pc_test_*` refs are the stub of this split. They are not live acquiring.

## Law

- Customer pays AmmoSync (the merchant). PaymentCo is the pipe.
- No Stripe Connect to a shop.
- ACCRUED is not PAID.
- Proven Place order / Group Buy / Vault paths stay until PaymentCo capture replaces `pc_test_` on purpose.
- TNGOTV may become a later merchant. Not this stage.
