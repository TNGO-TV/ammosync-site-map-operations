# PaymentCo

PaymentCo is an independent processor. Separate company from its clients.
Tervory owns PaymentCo. AmmoSync does not.
Rivals: Payroc, Tactical Payments, Gearfire Payments. We do not board at them.
Available to **every legal industry**, not a 2A-only boutique.
AmmoSync is the **first client**. It does not own or control PaymentCo.

This Worker is the merchant app. It calls PaymentCo. It is not PaymentCo.

## Who is who

| Party | Role |
| --- | --- |
| Tervory | Owner of PaymentCo. The product surface the processor is offered on |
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

## Tervory and the charter

Tervory owns the processor and offers it on Tervory. That is the use. A client on Tervory, AmmoSync included, sells its own goods and PaymentCo acquires that sale.

The charter refuses one flow: a payment for goods or services that Tervory itself, or a company Tervory controls, is being paid for. Tervory's own consumer checkout stays on the rented BIN. A processing fee Tervory charges a client for acquiring is not that flow. The rule says a fee for the acquiring service is not self-acquiring.

If Tervory also controls AmmoSync, AmmoSync's sales become the owner's sales and they stay on the rented BIN too. AmmoSync is a client, so that is not the structure. The processor on Tervory is for clients. It is not an empty company that can only sell to strangers.

## Fees

While the BIN is rented, the sponsor prices the charge and that price lands on the client. AmmoSync's first MID is AmmoSync's, so the bank's merchant rate is what the first client pays. PaymentCo does not set that rate.

The published high-risk range in the 17 Sep 2026 research is roughly 3.25% to 3.99%, against about 2.5% to 2.9% for ordinary retail. Two different things sit in that gap.

The part that stays is the card-network cost of the sale: interchange, assessments, and disputes. A firearm or ammunition charge is a poor return, often card-not-present, and the loss cannot be undone the way a pair of shoes can. The Georgia rules price that directly. Risk capital is twice average monthly chargebacks. Owning the charter does not make this sale cost what a grocery sale costs.

The part that can come off is the scarcity spread. Few banks will take the category, so the ones that will, and the ISOs in front of them, keep a fatter margin and often a rolling reserve. Independence is PaymentCo setting the margin and the reserve, instead of paying a sponsor's margin and accepting the sponsor's holdback.

A thin book can go the other way. The charter ties up at least $3 million and a Georgia staff. Until volume covers that, a rented BIN can be the cheaper way to clear a single client. The fee win shows up when the book is large enough that the sponsor's spread cost more than the charter.
