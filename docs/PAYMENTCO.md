# PaymentCo

PaymentCo is an independent processor. Separate company. Separate ownership.
Rivals: Payroc, Tactical Payments, Gearfire Payments. We do not board at them.
Available to **every legal industry**, not a 2A-only boutique.
AmmoSync is the **first client**. It does not own or control PaymentCo.

This Worker is the merchant app. It calls PaymentCo. It is not PaymentCo.

## Who is who

| Party | Role |
| --- | --- |
| PaymentCo | Processor we are building. Gateway, ledger, boarding, capture, refund, payout |
| AmmoSync | First client. Not an owner |
| Payroc / Tactical / Gearfire | Competitors. Same layer. Not vendors |
| Old Glory Bank | Possible operating bank and 2A-friendly deposit home. Not the processor |
| Commercial Bank of California / other sponsor banks | Possible acquiring sponsor underneath PaymentCo. Conversation, not a brand we wear |
| Akurateco-class software | Possible white-label engine PaymentCo runs. Still our brand |
| Visa / Mastercard | Rails. They do not underwrite the merchant |

## Law

- Customer of AmmoSync pays AmmoSync. PaymentCo is the pipe.
- We do not become an ISO of a rival.
- We do not restrict to firearms. Legal commerce is in. Illegal is out.
- Shop Rescue on AmmoSync stays ACCRUED until PaymentCo can pay that shop on AmmoSync's instruction.
- No Stripe Connect theatre.

## Sequence

Build the whole processor. The first live phase rents one thing: a sponsor bank's BIN and settlement. PaymentCo's API, ledger, routes, and name are ours while that rent is in place. AmmoSync is the first client on that pipe.

Independence is the same build with the rent retired. The Georgia charter is how PaymentCo becomes the acquirer, so a later charge settles on PaymentCo's own BIN. Charter work can run at the same time. AmmoSync's first charge still settles through the rented bank pipe.

What we do not rent: a rival's gateway, a PayFac platform, or a token vault we cannot leave. Those choose the client book. The sponsor bank settles. It does not become the system of record.
