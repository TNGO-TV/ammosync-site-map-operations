# Portal cycle inventory

Worker `ammosync-site-staging`. Hosts: `clients.ammosync.com` → `/app`, `dealers.ammosync.com` → `/dealer`, `operations.ammosync.com` → `/operations` (`lib/portal-hosts.ts`).

This file records what was already in the repo and what this change adds. Marketing copy and fonts were not changed.

## Live capture switch

No live-capture switch was turned on.

| Switch | Where | State | Turn off before public launch |
| --- | --- | --- | --- |
| `STRIPE_SECRET_KEY` prefix `sk_live_` | `lib/stripe-sandbox.ts` `stripeTestSecret()` | Rejected with `STRIPE_LIVE_KEY_BLOCKED` | Leave the reject in place. Do not set a live secret on the worker. |
| `AMMOSYNC_RUNTIME_MODE` | `lib/integrations/readiness.ts` | Unset means `DEMO`. Non-DEMO `/api/orders/authorize` returns `AUTHORIZE_PLANE_NOT_IN_THIS_PACK`. `assertSimulatedMoneyMovementAllowed` returns `PAYMENT_ADAPTER_REQUIRED`. | Keep the mode unset or `DEMO`. |
| `send_email` binding `EMAIL` | `wrangler.jsonc` | Added so order and help mail can send through Cloudflare Email Workers from `orders@ammosync.com`. | Delete the `send_email` block. |
| `ORDER_CONFIRMATION_MAIL_URL` + `ORDER_CONFIRMATION_MAIL_TOKEN` | `lib/outbound-mail.ts` | Used only when the `EMAIL` binding is absent. HTTPS only. Token shorter than 12 characters, or `placeholder` / `todo` / `example`, is ignored. | Unset both variables. |

If neither mail transport is configured, the order still commits and the mail row is `BLOCKED` / `MAIL_TRANSPORT_NOT_CONFIGURED`. That is not a successful send.

## 1. Client place-order path

Page gate: `app/app/buy/page.tsx` calls `requireAudienceAccess("CONSUMER", "/app/buy")` (Google session, active member, consumer membership or owner).

| Control | Transaction | Security gate | Before | After |
| --- | --- | --- | --- | --- |
| Place order page | none | Audience gate above | Exists | Exists |
| Hub select, quantity, fulfillment select | Browser state only | Same page gate | Exists | Exists |
| Add to cart / cart quantity / Remove | `sessionStorage` key `ammosync.buyCart.v1` | Same page gate | Exists | Exists |
| Release a Flare | `POST /api/signals` → `postCustomerSearchSignal` | `requireSameOriginJson`, `requireActiveMember`, known SKU. Not a purchase. | Exists | Exists |
| Place order | `POST /api/quotes`, then `GET /api/orders/stripe/status`. If Stripe test key is set, `POST /api/orders/stripe/checkout` and return `POST /api/orders/stripe/complete`. Otherwise `POST /api/orders/authorize` with `PAYMENTCO`. | Quotes: same-origin JSON, active member, purchasing account, UUID request, SKU, quantity 1–50, fulfillment storage/pickup, `requireCommerceAuthorization`, lot-backed inventory. Checkout: same-origin, active member, purchasing account, https origin, active quotes. Complete: same-origin, active member, Stripe `payment_status === paid`, test session id `cs_test_…` only. Authorize: same-origin, active member, purchasing account, DEMO only, simulated money allowed for `PAYMENTCO`. | Exists | Exists, and `completeDemoVaultOrder` now dispatches a confirmation email |
| Place order with credit | Quotes, then authorize with `AMMOSYNC_CREDIT`, then `requireDeskCredit` / `spendDeskCredit` | Same authorize gates plus credit balance | Exists | Exists, plus confirmation email |
| Stripe cancel return | Clears the `stripe=cancel` query | Page gate only | Exists | Exists |

Order write: `lib/demo-vault-order.ts` `completeDemoVaultOrder` inserts `commerce_orders`, marks the quote `USED`, writes activity and custody, then calls `dispatchOrderConfirmation`. Replay of the same `clientRequestId` does not create a second order and does not send a second email after `SENT`.

`POST /api/orders/[orderId]/capture` still exists for the older workflow capture command. The buy desk does not call it. It stays fail-closed: same-origin, active member, purchasing account, commerce authorization, and `assertSimulatedMoneyMovementAllowed` (DEMO only).

## 2. Confirmation email

| Piece | Before | After |
| --- | --- | --- |
| Send after a recorded order | Missing. No mailer, no `send_email` binding, notifications adapter not registered. | `dispatchOrderConfirmation` in `lib/outbound-mail.ts`, called from `completeDemoVaultOrder` |
| Transport | Missing | Cloudflare `EmailMessage` on binding `EMAIL`, else HTTPS POST of `{ from, to, subject, text }` |
| From address | Missing | `orders@ammosync.com` |
| Ledger | Missing | `outbound_mail` row keyed by `order-confirmation:{orderId}` with status `SENT`, `BLOCKED`, or `FAILED` |
| Fake success | n/a | A missing transport is `BLOCKED`, not `SENT` |

The buy desk notice includes the mail status (`email SENT` or `email BLOCKED`).

## 3. Help desk

| Piece | Before | After |
| --- | --- | --- |
| Client intake | Missing. `team_feedback` is an internal review board, not a client help desk. | `POST /api/help/tickets` and `/app/help` button **Open ticket** |
| Ticket | Missing | `help_tickets` row, status `OPEN`, optional order id must belong to the member |
| Automated reply | Missing | `AUTOMATION` message on intake, on each member reply, and on `resolved` |
| Member reply loop | Missing | `POST /api/help/tickets/{id}/replies`. `resolved` sets `RESOLVED` and rejects further member replies (`HELP_TICKET_CLOSED`). |
| Operations reply | Missing | `POST /api/operations/help/tickets/{id}/replies` sets `WAITING_ON_MEMBER` and emails that reply |
| Mail of desk replies | Missing | Same outbound mailer, dedupe `help-desk:{messageId}` |
| Client nav | Missing | **Help** on the client portal (`/app/help`) |
| Operations queue | Missing | `/operations/help` with **Refresh queue** and **Send operations reply** |

Help security, fail-closed:

- Page `/app/help`: `requireAudienceAccess("CONSUMER", "/app/help")`.
- Client writes: `requireSameOriginJson`, `requireActiveMember`, allowlisted JSON keys, subject 3–120, body 3–2000, UUID request id.
- A member can read and reply only on their own tickets. Other members get `404`.
- An attached order id that is not on that member returns `404 ORDER_NOT_FOUND`.
- More than 20 unresolved tickets returns `429 HELP_TICKET_LIMIT`.
- Operations queue and staff reply: `requireOperationsMember`. The operations page also requires `requireOwnerUser("/operations/help")`.
- Client replies are stored as `MEMBER`. The client route cannot set `OPERATIONS`.

Dealer portal still has no help-desk page. That is outside the client order cycle.

## 4. Other client controls (`clients.ammosync.com`)

Shell controls on every desk: **Open menu**, **Close menu**, **Collapse / Expand**, **Log out** (`/auth/sign-out`), account chip → `/app/account`. Page gate is the desk’s `requireAudienceAccess("CONSUMER", …)`.

| Control | Transaction | Gate | Status |
| --- | --- | --- | --- |
| Dashboard, Vault, Place order, Group Buy, Trade, Deliver, RangeSync, Buyback, Account, Help | Navigation | Consumer audience on the destination page | Exists. Help added. |
| Deposit Ammo | `POST /api/app/sandbox/deposit` | `requireSameOriginJson`. Sandbox deposit, not live capture. | Exists |
| Request Delivery | `POST /api/app/sandbox/delivery` | `requireSameOriginJson`. Carrier dispatch stays off. | Exists |
| Request Release | Same delivery sandbox route | Same-origin JSON | Exists |
| Hot deal | Opens the buy desk | Consumer page gate | Exists |
| View activity | Scrolls the dashboard activity list | Page gate | Exists |
| Dismiss notice | Clears local notice | None | Exists |
| Group Buy **Commit to roster** | `POST /api/group-buys/{id}/commitments` | Same-origin, active member, purchasing account | Exists |
| Group Buy **Confirm to vault** / **Confirm to deliver** | `POST /api/group-buys/{id}/acceptances` then vault order | Same-origin, active member, purchasing account. Confirm writes an order, so it now also sends the confirmation email. | Exists |
| Trade **Post offer** | `POST /api/exchange/listings` | Same-origin, active member, purchasing account, commerce authorization | Exists |
| Trade **Accept and pay** | `POST /api/exchange/trades` | Same-origin, active member, purchasing account, commerce authorization, simulated money (DEMO only) | Exists |
| Deliver **Request warehouse pickup** / **Confirm handoff** | `POST /api/orders/{id}/handoff` | Same-origin, active member | Exists |
| Buyback **Request buyback** | `POST /api/buybacks` | Same-origin, active member, commerce authorization | Exists |
| Buyback **Accept as credit** / **Accept as cash** | `POST /api/buybacks/{id}/accept` | Same-origin, active member | Exists |
| Buyback **Cancel** | `POST /api/buybacks/{id}/cancel` | Same-origin, active member | Exists |
| Range **Book** | `POST /api/range` | Same-origin, consumer audience | Exists |
| Account **Withdraw available cash** | No request. Sets a local notice that the payout rail is not live. | Button disabled when available cash is 0. | Exists as a fail-closed notice. Payout transaction is missing. |
| Account **Complete 14-day hold** | `POST /api/buybacks/{id}/release` | Same-origin, active member. Release route also checks operations for the ops path; the desk calls the member release helper. | Exists |
| Vault / Store desks | Read `/api/model` | Active member | Exists. No extra write button on the store desk. |

`/api/model` and `/api/warehouses` are signed-in reads (`requireActiveMember`). `/api/offers` is a public catalog read with no session.

## 5. Dealer controls (`dealers.ammosync.com`)

Page gate for `/dealer/*` desks: `requireAudienceAccess("DEALER", …)`.

| Control | Transaction | Gate | Status |
| --- | --- | --- | --- |
| Dashboard, Signals, Dealer Buy, Bulk Batch, Payouts, Tiers, Consign, map links | Navigation | Dealer audience | Exists |
| **Rescue a Flare** | `POST /api/dealer/signals` | Same-origin, `requireDealerClaimActor` | Exists |
| **Request payout** | `POST /api/dealer/payouts/request` | Same-origin, dealer claim actor. Payment to the shop is not live. | Exists as a sandbox ledger note |
| **Create consign lot** on the dashboard | No request. `failClosed` notice: payment to the shop is not live. | UI fail-closed | Exists as a block. The consign desk has the real write. |
| Dealer Buy **Place pickup order** / **Place pickup with credit** | Dealer buy helper → vault order | Dealer audience on the page; order path uses the same authorize/vault book. Confirmation email now follows the vault order. | Exists |
| Bulk Batch **Commit** / **Confirm to vault** / **Confirm for pickup** | Bulk-batch commitment and acceptance routes | Same-origin, active member, purchasing account | Exists |
| Consign **Submit consignment** | `POST /api/exchange/consignments` | Same-origin, active member, purchasing account, commerce authorization | Exists |
| Consign **Inspection complete** | Dealer inspection helper | Dealer audience. Ops approval of consignments is `requireOperationsMember` on `/api/exchange/consignments/{id}/approve`. | Exists |
| Signals desk post need / offer / take | `POST /api/dealer/signals` | Same-origin, dealer claim actor | Exists |
| Map claim form | `POST /api/dealer-map/claim` | `requireDealerClaimActor` | Exists |
| Log out / shell chrome | Auth session | Dealer page gate | Exists |
| Help desk page | none | n/a | Missing on the dealer host |

Public map `GET /api/dealer-map` is an unauthenticated read of projected locations. Claim review and profile writes use `requireTervoryOwner`.

## 6. Operations controls (`operations.ammosync.com`)

Page gate: `requireOwnerUser` on `/operations` and nested pages. Several tools also require `requireOwnerResearchMember` or `requireOperationsMember`.

| Control | Transaction | Gate | Status |
| --- | --- | --- | --- |
| Dashboard, Feeds, Provider tests, Research capture, Central node, Tervory, Help desk, Sign out | Navigation | Owner session. Help desk added. | Exists |
| **Refresh feeds** | `POST /api/feeds` or feed read | Owner required to publish. Same-origin on POST. | Exists |
| **Run provider test** | `POST /api/operations/provider-tests` | Same-origin, owner research member | Exists |
| **Open research capture** on the dashboard shell | No request. Fail-closed notice. | UI block. The research-capture page is the real intake. | Exists as a block |
| Research capture intake | `POST /api/operations/research-captures` | Owner research member, same-origin multipart, bounded body | Exists |
| Capture bridge lease / ack / ciphertext | Bridge routes | Signed capture-bridge request, not a browser session | Exists |
| Provider test **Export report**, tab buttons | Local report UI | Owner research page gate | Exists |
| Buyback ops **Decline request**, offer, inspect, release cash | `/api/buybacks/{id}/reject|offer|inspection|release` | Same-origin, operations member. Release also checks simulated money. | Exists |
| **Open activity** / **Open test case** | Navigation inside the console | Operations page | Exists |
| Central node, launch readiness, buy-desk check, daily close | Matching `/api/operations/*` routes | Operations member. Daily close is same-origin. Market lab and provider tests are owner-research. | Exists |
| Help queue **Refresh queue** / **Send operations reply** | Help operations routes | Owner page, operations member, same-origin JSON on reply | Added |
| Live payment capture | none | `sk_live_` rejected | Missing on purpose |

`POST /api/integrations/webhooks/{provider}` verifies provider signatures in the webhook inbox. It is not a portal button.

Tervory registry, enrichment, and source-file routes use `requireTervoryOwner` (or the site bridge proxy) rather than the generic review helper.

## Still missing after this change

- Live card capture. Left off. See the switch table.
- Dealer help-desk page.
- Account **Withdraw available cash** does not call a payout API.
- Dashboard **Create consign lot** and **Open research capture** stay fail-closed buttons; the real writes are on the consign desk and the research-capture page.
- Carrier dispatch and shop payouts stay off.
