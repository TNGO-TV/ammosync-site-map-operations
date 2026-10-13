# PaymentCo platform

Apps, security, scale, and where the processor sits. The phase list stays in `docs/PAYMENTCO-BUILD.md`. This note says what those phases are made of and where they run.

Tervory owns PaymentCo. AmmoSync is the first client. The first live charges rent a US sponsor BIN. The Georgia charter later acquires client sales.

## Where it has to be

The company that acquires a US merchant is a US acquirer. An EU payment license does not acquire US merchant outlets.

Visa Core Rules, section 1.5.1.1, edition April 2026: an acquirer accepts transactions only from a merchant outlet in the acquirer's country of domicile, unless Visa approves an exception. The published US exception is narrow. A US acquirer may take Canadian ecommerce and mail or phone orders from US cardholders in US dollars, and a Canadian acquirer may take US ecommerce and mail or phone orders from Canadian cardholders in Canadian dollars. EU passporting is stated for the Europe region. It is not a path into US acquiring.

Mastercard licenses a customer for an Area of Use, the country or countries on that license. An EU area of use is not a US acquiring license.

Georgia's charter, when it is the acquirer, is tighter still. Rule 80-12-4-.01: acquiring only for activity originating in the United States, with a merchant that has a US place of business. Rule 80-12-4-.04: fifty Georgia residents doing acquiring work within a year of opening. Merchant funds sit at a federally insured bank authorized to do business in Georgia.

US ACH is the same kind of fact. The file is originated by a US depository institution. An EU company does not become that institution by hosting software in Frankfurt.

What that leaves:

| Piece | Where |
| --- | --- |
| Legal acquirer of US clients | United States. A US sponsor bank during the rental. A Georgia MALPB when that charter is open |
| Tervory, the owner | Wherever Tervory is formed. Ownership is not the acquiring license |
| Merchant outlets | United States, for this book |
| Card data, ledger, switch, scheme lines | United States. Two metros. Not an EU production region |
| People on the charter | Fifty Georgia residents once the charter is open. Engineering can sit elsewhere. Production access to card numbers is a US-controlled path |

A US holding company can be owned from outside the United States. The MID, the settlement account, the BIN, and the cardholder data environment are still here. Running the production book from an EU processor, or from a server in the EU that holds card numbers, does not create a US acquiring license and it puts the same data under a second regulator.

## Cloud and metal

The AmmoSync Worker is the client app. PaymentCo does not run on it.

Phases 0 through 6 hold no card numbers. The sponsor's hosted fields do. Those phases run in one US cloud, two availability zones, with a second US region holding encrypted backups and a warm copy of the API and Postgres. Pick one cloud and stay there until the switch exists. TigerBeetle replicas stay inside one region. Stretching the money cluster across continents misses the auth budget.

The public API is not fronted by a single content-policy CDN. Two regional load balancers in the US. A firewall in front is fine. The firewall vendor does not get a veto over the client book.

When the vault, the HSM, and the scheme line exist, they leave the general cloud network. A cage in Atlanta and a second US metro (Ashburn or Dallas) holds the HSM and the switch. The cloud keeps the merchant API, the dashboard, webhooks, and the ops console. The cloud calls the cage. The cage does not call the public internet with a card number.

Atlanta is the charter city and the card-network operations city. The second metro is there so one building is not the company.

## Apps

One API. Several faces. AmmoSync does not get a private fork.

| App | Who uses it | Phase | What it does |
| --- | --- | --- | --- |
| API and webhooks | Tervory, AmmoSync, later clients | 0 | Authorize, capture, void, refund, status. Idempotency. Signed webhooks. The contract already in `lib/integrations/payment-gateway.ts` |
| Hosted checkout | Cardholder on a client site | 3 | PaymentCo-branded page or fields. Card numbers hit the sponsor first, then our vault. AmmoSync replaces `pc_test_` |
| Merchant dashboard | Client | 5 | Sales, refunds, disputes, reserves, payouts, API keys, webhook endpoints. Web first |
| Onboarding | Applicant and our reviewer | 5 | Application and documents. The approve or decline decision is entered by us. It is not a call to a vendor policy API |
| Ops console | PaymentCo staff | 2, then always | Breaks, routes, merchant status, settlement close. Separate login from the merchant dashboard |
| Payout desk | AmmoSync, then any client that instructs a payee | 6 | Releases an accrued shop payment. PaymentCo pays it by ACH when the instruction is funded |
| Virtual terminal | Client, mail and phone | After 5 | Keyed sale on the same API. Same ledger |
| Terminal app | Counter | 10 | Semi-integrated. The device returns a cryptogram. We do not build a POS |
| Tervory surface | Clients inside Tervory | As each app ships | Embeds checkout, dashboard, and onboarding. Tervory does not get a second processor |

No consumer wallet. No cardholder mobile app. The cardholder sees checkout. The client sees the dashboard.

## Security

Stage A, while the sponsor holds the card number, is the smallest scope: the page that loads their fields, our API, and no card number in our logs. The scope jumps when we vault.

| Control | When |
| --- | --- |
| Idempotency on every money call. Signed webhooks. Replay returns the same result | Phase 0 |
| Separate networks for the API, the ledger, and later the card data environment. Card numbers never in Postgres, logs, or traces | Phase 1, enforced again at the vault |
| Merchant dashboard and ops console on different identities. Ops actions that move money or turn a client off require two people | Phase 5 |
| ACH file leaves only after a second person releases it | Phase 6 |
| Envelope encryption. Keys in an HSM we operate. Dual control on the ceremony. No key in an environment variable. No key that exists only in one cloud account | Phase 7 |
| 3-D Secure server we host. Our rule decides the step-up. The rule is stored on the attempt | Phase 8 |
| Dispute evidence stored with the case. A chargeback posts a contra. It does not edit the original transfer | Phase 9 |
| P2PE on terminals. The device encrypts before the counter PC sees the card | Phase 10 |
| Switch stores the raw ISO message in the card data environment, linked to the attempt. A timeout sends a reversal | Phase 11 |
| Release is signed. Production credentials are not in the AmmoSync Worker. A penetration test is done before the vault takes a live card number | Before phase 7 is live |

Fraud feeds are signals. The yes or no stays in our rules. A vendor that can void a category is not the fraud engine.

## Scale

Design the records for many clients now. Run the capacity of one client until the second adapter is live. The thing that breaks first on this book is a sponsor host or a close that does not tie, not CPU.

| Target | Number | Why |
| --- | --- | --- |
| Auth overhead, our side | Under 150ms at p99 before the sponsor or scheme | Their timeout is the real clock. We reverse rather than guess |
| Sustained auths | 50 per second on the first production shape | About four million auths a day. Past any near-term book. The API is stateless. TigerBeetle is the money path |
| TigerBeetle | One cluster, replicas in one US region, three then six | Replicas need to be close. A second region gets a standby and backups, not a stretched quorum |
| Close | America/Phoenix business day | Matches AmmoSync. The day stays open while a cent is unexplained |
| Regions | One live region through phase 6. Two US regions at phase 13 | Active-active across continents is not the availability plan. A tested failover is |

Add the second region when a game day can kill the first region and a sale still posts once. Add the cage when card numbers arrive. Do not add an EU region to grow the US book.
