# PaymentCo technical build

PaymentCo is an independent processor. Tervory owns it. AmmoSync is the first client and does not. This Worker calls PaymentCo. It does not own PaymentCo.
Licensing, charters, and counsel stay outside this note. The machine is the subject.

A vendor is allowed only when dropping them, or them dropping a vertical, does not take the book offline and does not choose which legal merchants we board. One ISO portal is never the system of record.

Rivals stay rivals. We do not board at Payroc, Tactical Payments, Gearfire, Elite 2A Pay, or 2APay.

The build proceeds in full. The first live phase rents a sponsor bank's BIN and settlement only. API, ledger, routes, and the PaymentCo name are ours during that rent. The Georgia charter runs at the same time and is how that rent is retired for client sales. AmmoSync's first charge settles through the rented bank pipe. A checkout where Tervory itself is the merchant stays on a rented BIN after the charter too. Client sales on Tervory move to the charter.

Apps, security, scale, and the US location of the acquirer are in `docs/PAYMENTCO-PLATFORM.md`.

## What can still say no

Visa and Mastercard can. So can Discover and American Express if we turn them on. That is the rail, and it stays.

After the schemes, the machine is ours to choose: gateway, ledger, routes, vault, fraud decision, terminals, and which legal merchant we are willing to board. No ISO, rented gateway, PayFac platform, or fraud vendor gets a switch that can turn a category off.

Four parties besides the schemes can still stop money. Foolproof does not apply to them. Redundancy applies.

| Party | What they can stop | What we do about it |
| --- | --- | --- |
| Sponsor bank | A merchant, or a whole category, on that bank's BIN | Two or more sponsor adapters. One bank's exit moves the route. The last willing bank is still a hard stop |
| That bank's card processor (Fiserv, TSYS, and the same class), until we connect to the schemes ourselves | The same category, even when the bank is willing, if their host refuses it | Treat the host as part of the adapter. Direct scheme connectivity removes the host. It does not remove the bank |
| ODFI that originates ACH | Payouts and pay-the-shop. Card auth can still be up | Two ODFIs in the model. A payout file is portable |
| Bank that holds operating deposits | Where settlement lands | A second deposit account before the first bank is the only place cash sits |

Until the vault phase, the first sponsor's hosted fields hold the tokens. That window is a single point of control. It ends when the PAN is in our HSM and a token from one adapter works on another.

The PaymentCo API does not sit behind a single CDN whose content rules can drop the category. Apple Pay and Google Pay, if enabled, bring their own merchant rules and stay optional.

The line that is foolproof, once the vault and the second adapter are live: anyone who is not a card network, and not a bank that actually settles or pays out, cannot choose our merchants.

## What we already have

| In this repo | What it is | What it is not |
| --- | --- | --- |
| `lib/integrations/payment-gateway.ts` | The call AmmoSync will make: authorize, capture, void, refund, status, signed webhooks. Integer cents. USD. | A processor |
| `pc_test_*` in `lib/commerce.ts` | Stub references for PAYMENTCO | Live auth |
| Custody ledger | Boxes and cost basis | Card funds |
| Payout liability | Accrued shop and seller amounts | A payout rail |
| Reconciliation gate | `PROVIDER_CLOSE_ATTESTATION_IMPLEMENTED` is false until a real statement import exists | PaymentCo's books |

Shop Rescue stays ACCRUED until PaymentCo can pay that shop on AmmoSync's instruction. No Connect product.

## The machine

PaymentCo is a VPC service. It does not run inside the Cloudflare Worker. The Worker is the merchant app. Persistent scheme links, HSMs, and the cardholder data environment do not belong on the edge.

| Layer | Owner | Notes |
| --- | --- | --- |
| Public API and webhooks | Us | Matches the gateway interface already in this repo |
| Idempotency, state machine, outbox | Us | One attempt, one ledger posting, replay-safe webhooks |
| Ledger | Us | TigerBeetle for pending and posted money. Postgres for everything else |
| Routing | Us | Merchant, channel, amount, health. Failover on timeout, never a second auth after a decline |
| Merchant master, reserves, disputes, statements | Us | Status changes are our events |
| Vault | Us, after stage A | Stage A may use the sponsor's hosted fields. Tokens move into our vault before merchant two on a second pipe |
| Fraud decision | Us | Bought feeds are signals. They do not approve or void a vertical |
| 3-D Secure server | Licensed software we host | Netcetera or GPayments. Not a PayFac |
| HSM | Appliance we operate | Thales payShield or Futurex. Keys are not an ISO's |
| Acquirer adapter | Us, talking to a sponsor bank | The bank settles. The adapter is replaceable |
| ISO 8583 switch | Us, stage C | jPOS under a commercial license. Java process, hard boundary |
| Card networks | Membership, not software | Direct connectivity is the last pipe, not the first sprint |
| Terminals | Certified hardware | P2PE into our host. We do not build a POS |

Language: Go for the API, ledger client, recon, and ACH. Java only inside the switch process. TypeScript stays in AmmoSync. TigerBeetle's client can be called from Go.

Data stores: Postgres for merchants, attempts, events, webhook deliveries, settlement lines, disputes, payout files. TigerBeetle (Apache 2.0, self-hosted cluster) for balances and two-phase transfers. Do not put the hot money path in Postgres row locks. Do not put PAN, track, or CVV in either store. Logs and traces get tokens and attempt ids only.

## Ledger

Every auth, capture, void, refund, fee, reserve, chargeback, and payout is a transfer. Pending on authorize. Post on capture. Void expires the pending. Refund is a new posted transfer, not an edit.

| Account | Holds |
| --- | --- |
| Scheme receivable | What the network owes on captured sales |
| Merchant payable | What we owe the merchant after fees and reserves |
| Reserve held | Rolling reserve, released by rule |
| Interchange and assessments | Expense, tied to the clearing file |
| Fee income | Our spread, computed by us |
| Chargeback contra | Disputes, including ones that arrive after payout |
| Payout clearing | ACH file in flight |
| Instruction payable | AmmoSync "pay the shop" once the instruction is funded |

AmmoSync's custody ledger is not this chart. Nightly, AmmoSync imports PaymentCo's settlement attestation. That is the provider-close gate this repo is waiting on.

## Open source

Use means we run it. Copy the idea means we write a small version. Reject means it recenters us on someone else's processor or the wrong domain.

| Project | License | Decision |
| --- | --- | --- |
| TigerBeetle | Apache 2.0 | Use. Self-host. Skip their managed cloud so a host AUP never sits on the balances |
| Formance Ledger | MIT for the ledger | Do not also run it. Numscript is attractive and the wrong second books. Formance enterprise modules are proprietary |
| Blnk | Apache 2.0 | Capable ledger. TigerBeetle is the stricter money primitive. One ledger |
| moov-io/ach | Apache 2.0 | Use as a library to build NACHA files. Do not expose their HTTP server |
| moov-io/iso8583 | Apache 2.0 | Use in tests and adapter fixtures. It is a codec, not a switch |
| jPOS | AGPL core, commercial license from Transactility | Use at the switch stage, on the commercial license. AGPL on the processor is the wrong default |
| Isopace | AGPL | Reject for production. Young, uncertified, same copyleft problem |
| Hyperswitch | Apache 2.0; decision-engine is AGPL | Reject as the core. It is a router onto Stripe, Adyen, and other PSPs. That is the dependency we are leaving. Steal the connector shape and the idempotency model |
| Kill Bill, Lago | Apache 2.0 / AGPL | Reject. Billing. Recurring ammo is AmmoSync calling authorize on a schedule |
| Apache Fineract, Mojaloop | Apache 2.0 | Reject. Core banking and account-to-account. Not Visa/Mastercard acquiring |
| Midaz | Elastic License 2.0 from v3.6 | Reject. Not a clean open-source ledger for a hosted processor |
| GitHub "Stripe clones" | Various | Reject. Toys with no PCI story |

There is no open-source 3-D Secure server and no open-source PCI vault worth betting the CDE on. Those are licensed or built.

## Buy, without handing over the book

Buy the physics and the certified component. The contract has to say they process data or license software, and that they have no acceptable-use veto over a legal merchant category.

| Buy | Why it does not choose our merchants |
| --- | --- |
| HSM (Thales payShield or Futurex) in our colo, dual control | Encrypts and wraps keys. No merchant list |
| AWS Payment Cryptography only as a bridge, keys non-exportable, exit plan written | Key operations. Leave it before it is the only copy of a key |
| 3DS Server license, we host (Netcetera or GPayments) | Protocol. We decide when to step up |
| P2PE terminals (PAX or Ingenico) certified to our host | Device crypto. We are the processor on the certification |
| EMV and scheme test-lab time | A lab slot, not an underwriter |
| Ethoca, Verifi, and network fraud reports as data feeds | Signals into our rules |
| Colocation and ordinary cloud compute, two regions | Runs our binaries. Multi-provider so one cloud ToS is not the company |
| Mail and SMS delivery | Notifications |

## Do not buy

These products are the business. Taking them means they can close a vertical, hold the tokens, or be the only auth path.

| Do not buy | Why |
| --- | --- |
| Payroc, Gearfire, Tactical Payments, Elite 2A Pay, 2APay, PaymentCloud | They are the rivals. Boarding there makes us their merchant or their agent |
| Stripe, Adyen, Checkout.com, Square, PayPal, Braintree | Vertical bans, and they are the system of record if we integrate them |
| Finix, Payrix, Stripe Connect, Infinicept-as-underwriter | PayFac-as-a-service. Their policy is the book |
| NMI, Authorize.net, USAePay as the gateway of record | Tactical Payments' stack. The gateway vendor can strand every token |
| Akurateco hosted PSP | A hosted control plane can suspend the gateway. A self-hosted license is only acceptable with source escrow and no merchant-category veto, and even then the ledger and routes stay in our database. Prefer the thin gateway. The API is already specified |
| Sift, Riskified, Kount, Forter as the decision | Their AUP becomes our AUP. Feeds are fine. The yes/no is ours |
| Basis Theory, VGS, Skyflow, TokenEx unless the contract names legal firearms and ammunition as allowed and tokens are exportable | Otherwise the vault is a hostage. Build the vault |
| Modern Treasury, Stripe Treasury, Mercury, Brex, Revolut as the payout rail | Wrong layer, and several restrict weapons. ACH files to our ODFI |

Akurateco was the software candidate in the 17 Sep 2026 research. This note supersedes that for the control plane. Sponsor banks remain the settlement partners. Software we do not operate is not a partner.

## Competitors

Public sites describe merchant accounts, terminals, and "we will not shut you off." None of them publish a processor API, a ledger, multi-acquirer failover that the merchant can see, or a marketplace payout. Treat the marketing as the product surface, not as proof of scheme membership.

### 2APay (2apay.com)

Boca Raton. Public pitch: $0 processing, 50% of profits shared quarterly on the site, 25% in a directory listing, US phone support. No API docs, no gateway, no settlement description. "$0 processing" in this industry is cash-discount or surcharge pricing on someone else's MID, not a switch. If their upstream bank or ISO drops the vertical, every merchant on the residual drops with it. There is no technical moat to outgrow. We do not answer with a profit-share ISO.

### Elite 2A Pay (elite2apay.com)

Different company from the 2apay.com pitch, often confused with it. Plano. Elite Merchant Solutions is the parent, firearms-only for the last several years, Adam Yaras and Paul Rasidakis. They sell merchant accounts, WooCommerce and BigCommerce plugins, ACH, terminals, tokenization, and "2A-friendly banks," and they say they want more than one bank so a policy change does not freeze the book. That last sentence is the right idea. They implement it as an ISO desk. We implement it as routing records we control. They will not be a processor for every legal industry. Their integrations stop at carts and POS plugins. They have no programmable split ledger, so they cannot pay a shop on AmmoSync's instruction.

### Gearfire Payments

This is the Gearup in the request. Gearfire, Scottsdale, payments line 800-925-8841. GearUp Systems (gearupsystems.com) is a text-to-pay tool for service businesses and is not this rival.

Gearfire's site: no firearms restriction including Class III, no early termination fee, in-store, ecommerce, mobile, mail and phone, countertop and wireless terminals, WooCommerce, Magento, GunBroker, Guns America. Over 2,000 shooting-sports merchants. Payments are integrated into Gearfire ecommerce, AXIS, and their POS, with FastBound beside it.

That is a dealer software suite with an acquiring relationship attached. The lock-in is the POS, the website, and the bound-book workflow, not a processor platform. They do not publish payout timing, ACH origination, chargeback handling, or split payments. They pay the MID. They do not run AmmoSync's custody book. We do not build their POS. We beat the payments half by being the rail any retail system can call, including a shop that wants to keep Gearfire's register.

### Payroc

The serious one. Registered ISO, payment facilitator, and merchant service provider of Fifth Third, PNC, Wells Fargo, Citizens, Merrick, Woodforest, KeyBank, and Peoples Trust. In-house US underwriting. Firearms since 2003. They tell agents they are building their own front-end gateway and back end. Same sponsor names already on our bank list. We want the bank, not Payroc's agent program.

Payroc can put a MID under a gun shop. Payroc does not expose a network ledger that accrues a shop payout and releases it on the marketplace's instruction. Their firearms motion is partner and agent pages. Appetite can change, and a merchant who lives in Payroc's gateway moves only by re-integrating. Our adapter boundary is how we use the same banks without becoming their ISO.

### Tactical Payments (tacticalpay.com)

ISO for FFLs. Public stack is Authorize.net, NMI, and USAePay, plus POS and GunBroker. They underwrite in the US and want an FFL for dealers. Approval speed is their product. The gateway vendors are the technical control point: tokens, recurring, and the virtual terminal sit in NMI or Authorize. We never put those in the path as the system of record.

### The rest of the ISO bench

PaymentCloud, Host Merchant Services, 2A Payment Solutions, Patriot Bankcard. Same shape: a sales desk, a sponsor they may or may not name, a rented gateway, a residual. Patriot Bankcard is not Patriot National Bank. Do not promote any of them from rival to vendor.

## How the tech wins

1. System of record is ours. Attempts, ledger, routes, disputes, payout files. A rival's portal is not the book.
2. The API AmmoSync already stubs is the product API. Idempotency keys. Signed webhooks. No simulated success once live.
3. Two sponsor adapters exist in the data model before the second one is live. Adding a bank is a credential and a mapping, not a rewrite.
4. Failover is drilled. Killing adapter one still authorizes on adapter two and posts one pending transfer.
5. Tokens are exportable from anything we do not own, and then they live in our vault. A hosted-field stage is temporary and written down as debt.
6. Fees, interchange, and assessments are computed from clearing files and posted. We do not trust an ISO PDF as the general ledger.
7. Reserves, refunds, and chargebacks after payout are ledger accounts with an exception queue.
8. Shop payment is an instruction AmmoSync sends when it releases an accrual. PaymentCo pays from funded merchant payable. It is not a connected account.
9. Card-present uses the same API and the same ledger as ecommerce. Terminals are P2PE devices, not a second processor.
10. The switch speaks ISO 8583 to a processor host first and can be pointed at a scheme link later without AmmoSync changing a call.
11. Honest MCC sits on the merchant record and in the auth message. We do not hide the category to borrow a cheaper code. Routing uses it. It is not a side spreadsheet.
12. We stay a processor for legal commerce, not a firearms-only boutique. A one-vertical book is easier for a bank to cap and drop.

## Build order

Each phase is shippable. Later phases do not reopen the API.

| Phase | Build | Done when |
| --- | --- | --- |
| 0 | PaymentCo repo. Service boundary. Go API matching authorize, capture, void, refund, status. Idempotency. Outbox. No PAN | AmmoSync can call a sandbox that declines and approves on purpose. A replay returns the same result |
| 1 | Postgres plus TigerBeetle. State machine posts pending, posted, void, refund | Every test payment ties to transfers. A bug that would double-capture fails the posting |
| 2 | Sponsor adapter one. Map their codes onto our statuses. Store raw refs. Settlement file parser. Daily recon and an exception queue | A sandbox capture ties out to a settlement line and to the ledger |
| 3 | Hosted fields or hosted page under the PaymentCo name. AmmoSync replaces `pc_test_` on Place order, Group Buy, and Vault | One live sale settles to the AmmoSync operating account. Shop Rescue still ACCRUED. This is Stage A |
| 4 | Adapter two. Routing table. Health checks. Failover drill | Adapter one hard-down. The sale completes once on adapter two |
| 5 | Merchant master. MID, reserve rule, payout destination, status events. Underwriting approve or decline is an input we record, not a call to a vendor policy API | AmmoSync is the first client. A second test client can be disabled by our status, and auth stops |
| 6 | ACH origination with moov-io/ach to our ODFI. Reserves. Instruction payout for pay-the-shop | A funded instruction creates a payout file, a clearing transfer, and a paid acknowledgment AmmoSync can import |
| 7 | Vault in the CDE. Envelope encryption. HSM. Token format distinct from `pc_test_` | PAN is absent from Postgres, logs, and traces. A token from adapter one can be used on adapter two |
| 8 | 3DS server we host. Our step-up rules. Network alert feeds | An ecommerce auth can return frictionless or challenge, and the rule that forced it is stored on the attempt |
| 9 | Disputes. Case, evidence, representment deadlines, ledger contra | A chargeback file opens a case and moves money. It does not edit history |
| 10 | P2PE terminals on the same API | A card-present capture posts the same accounts as an ecommerce capture |
| 11 | jPOS switch on a commercial license. Reversals, STAN, RRN, raw message store. Point it at the sponsor host | A reversed timeout does not leave a dangling pending transfer |
| 12 | Clearing math. Interchange and assessments from the file, tied to fee income | A business day closes with zero unexplained cents, or the day stays open in the exception queue |
| 13 | Two regions. Auth-path overhead budget 150ms before the sponsor. Game day: adapter down, duplicate webhook, late capture, partial refund, chargeback after payout, ledger node loss | The drill log is kept. A failed drill blocks the next phase |

Direct scheme connectivity, when the membership work is ready, is a new adapter behind phase 11. It is not a rewrite of phases 0 through 6. AmmoSync's calls do not change.

## Explicit non-goals

- A POS, bound book, or distributor catalog. That is Gearfire's product.
- Card issuing.
- A Stripe-compatible facade as the first API. Our contract is the gateway interface we already wrote.
- Crypto rails.
- Running the processor on the AmmoSync Worker.

## Operate

Auth path: our overhead stays under 150ms at p99 before the sponsor or scheme timeout. Scheme and sponsor timeouts stay inside their windows so we send a reversal rather than a second guess.

Webhook delivery: outbox, signature, retry, dead letter. Receivers replay by idempotency key.

Close: a business day in America/Phoenix closes only when settlement, ledger, and payout files tie. The AmmoSync reconciliation snapshot can then take a real provider attestation.

Keys: dual control, ceremony written down, no key in an environment variable, no key only in one cloud account.

On call: the switch, the adapters, and the ledger are the paging services. The marketing site is not.
