# PaymentCo research — 17 Sep 2026

PaymentCo is our own Stripe. Separate company. AmmoSync is merchant one.
This note is research. No live keys. No processor in this Worker.

## 1. Launch levels

Bottom of the stack you cannot skip:

| Level | What it is | Can we own it at launch? |
| --- | --- | --- |
| Card networks | Visa / Mastercard / Discover | No. Membership is a multi-year, capital event |
| Sponsor / acquiring bank | Settles to the merchant, holds the BIN relationship | Partner. This is the real gate |
| Processor | Auth, clear, settle | Own later. Rent first |
| Gateway + ledger | The software PaymentCo sells and AmmoSync calls | Yes. This is the first thing we own |
| PayFac / ISO | Board more merchants under our brand | After AmmoSync is boringly correct |
| Merchant app | AmmoSync | Already exists |

Honest launch stage: **gateway + ledger under the PaymentCo brand, plugged into a US acquirer that already underwrites ammunition.** That is “from the bottom” without pretending we chartered a bank this week.

`pc_test_*` in lib/commerce.ts is the stub of that gateway call.

## 2. Banks and fees

**Patriot Bank vs Patriot Bankcard.** Different firms. Patriot Bankcard is an ISO that says it has acquiring-bank partners for guns. It does not publish the bank. Patriot National Bank (Stamford / PNBK) is a real bank with a fintech-sponsor book. Do not treat the ISO page as the bank.

Names that publicly court FFL / ammo: Tactical Payments, Payroc, Gearfire Payments, PaymentCloud, Elite 2A Pay, Host Merchant Services, 2A Payment Solutions. The **sponsor bank behind each** is the next research list. That name is what matters.

**Are dealer card fees genuine or collusion?** Both things are happening.

Genuine risk that is not politics:
- Higher ticket size
- Returns and chargebacks are ugly (you cannot unwind a firearm like a pair of shoes)
- FFL / NICS / state SKU rules
- Rolling reserves on a thin book of acquirers

Published high-risk quotes sit roughly **3.25%–3.99%** versus **~2.5%–2.9%** for ordinary retail. Part of that gap is interchange and disputes. Part is scarcity: few banks will touch the MCC, so the ISO keeps a fatter spread.

Political layer that is not “just risk”:
- Stripe / Square / PayPal do not price firearms. They **prohibit** them.
- MCC **5723** (guns and ammunition shops) was pushed in 2022 with Amalgamated Bank and a gun-control coalition in the room. California requires it. A block of states ban using it as a registry. That is policy infrastructure, not a chargeback formula.
- Operation Choke Point put legal ammo next to actual crime on a “high-risk” list. That history is why “accept” is not the same as “protect.”

So: some premium is real underwriting. The **refusals** and the **MCC surveillance fight** are political. Scarcity pricing looks like collusion from the dealer’s chair because the club of willing banks is tiny.

## 3. Akurateco

What they actually sell: white-label **gateway / PSP / PayFac-as-a-service**. PCI DSS Level 1. Hundreds of connectors. They pitch “launch a PSP in days” as software.

What they do not sell on the public site: a US ammo acquirer. Firearms is not mentioned.

Fit: PaymentCo’s **software layer** — branded checkout, routing, merchant admin — while a 2A-capable US bank does settlement. Software launch ≠ money launch.

## 4. Mercury / Revolut / Brex

Wrong layer for checkout.

| Stack | Card acquiring for ammo | Operating account |
| --- | --- | --- |
| Brex | No. Weapons and ammunition are restricted | Spend card / treasury, not a processor |
| Revolut | Merchant accounts prohibit weapons | US/UK business lists weapons / defence as unsupported |
| Mercury | Not a 2A acquirer | Fintech deposit account on partner banks. Firearms not on their short public ban list; still not “our Stripe” |

These stop some operational fuckery (a place to hold cash). They do not take the customer’s card on a 9mm sale. Betting PaymentCo on them is a category error.

## Recommended first move when he says go

1. Shortlist three US acquirers that will write ammunition in writing.
2. Put PaymentCo brand on a white-label gateway (Akurateco-class or equivalent).
3. Board AmmoSync as merchant one.
4. Keep shop Rescue at ACCRUED until PaymentCo can pay the shop on AmmoSync’s instruction.
