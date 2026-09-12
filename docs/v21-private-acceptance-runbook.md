# AmmoSync V21 private acceptance runbook

## Purpose and boundary

This runbook proves the complete private Demo transaction circuit before any public V21 launch. It covers a stored purchase, member listing, anonymous peer purchase, automatic settlement, participant-safe receipts, cancellation boundaries, system-recorded exceptions and quarantine containment.

The exercise uses simulated money and controlled test inventory only. It must not enable real provider writes, real payments, public trading or the separate market-analysis engine.

## Required people and access

- Minimum: two distinct signed-in Site identities. The AmmoSync owner may act as Seller and Operations; a second account acts as Buyer.
- Preferred: three identities so Seller, Buyer and Operations remain separate during the exception test.
- Every tester must be explicitly included in the temporary private Site allowlist.
- The Buyer and Seller must have different stable `oai-authenticated-user-id` values. Self-trading is deliberately blocked.
- The permanent owner address remains the Operations identity. Do not change customer roles directly in the database merely to make a test pass.

## Private-cutover preflight

Complete and record every item before beginning private acceptance:

1. Confirm the exact existing production Site is still Sites Version 21 from source commit `eaadd22c56d29d18ef6d69a732b10b3544d5ece7`. Sites Version 23 is retained as historical saved evidence only; it is not the selected post-backup candidate. The live database remains at the pre-V21 boundary of 89 application tables.
2. Change Site access from public to owner-only before enabling or deploying the temporary backup surface. Keep it owner-only throughout the export.
3. From a temporary maintenance branch based exactly on deployed commit `eaadd22`, package only migrations `0000` through `0015` and the owner-backup surface. The archive must contain no `0016`, `0017` or later schema artifact. Privately deploy that maintenance version and use the expiring gate to read all 89 application tables plus the complete view, index and trigger catalogue. Before starting the export, require the signed-in owner to receive the owner page and a signed-out session to receive `404`; abort if this canary does not prove both platform identity headers are reaching the temporary backup surface. Release the backup only when both passes agree, then verify the downloaded file and SHA-256 sidecar locally. The bounded Sites reader and owner UI expose only the first 50 table names and cannot satisfy this requirement.

   Require the artifact `source` object to contain exactly `binding: "DB"`, `exporterBuildId: "ammosync-v19-pre-upgrade-owner-backup-20260901-a"`, `schemaBoundary: "V19_PRE_V21_89"` and `sitesProjectId: "appgprj_6a88d7e0d4888191af5cda84deb2351c"`, with no missing or additional field.

   Configure the temporary owner-only backup window exactly as follows. `AMMOSYNC_OWNER_BACKUP_EXPORT_EXPIRES_AT` is a Unix epoch-seconds value no more than 30 minutes in the future.

   - `AMMOSYNC_OWNER_BACKUP_EXPORT=ENABLED`
   - `AMMOSYNC_OWNER_BACKUP_EXPECTED_TABLES=89`
   - `AMMOSYNC_OWNER_BACKUP_EXPORT_EXPIRES_AT=<short-lived epoch seconds>`
   - `AMMOSYNC_RUNTIME_MODE=DEMO`
   - `AMMOSYNC_PUBLIC_PREVIEW_MODE=ISOLATED_DEMO`
   - `AMMOSYNC_ARIZONA_PILOT_ENABLED=false`

4. Disable the maintenance gate immediately after the verified download. Record the maintenance Sites version, deployment ID, exact source commit and archive hash in the outer owner package manifest.
5. Require the populated V19-to-V21 upgrade rehearsal and the complete local test suite to pass without modifying the hosted database.
6. Remove all backup-only environment values and the temporary route/page, apply the explicitly recorded private-acceptance environment, validate the reviewed current source and save a new clean V21 Sites version. Record its version ID, deployment ID, source commit and archive SHA-256. Do not promote saved Version 23 by default. Privately deploy only this new reviewed candidate. Apply migrations `0016` and `0017` only now, after the verified 89-table backup exists. Confirm the upgraded database has exactly 94 application tables and all five V21 private-transaction tables. Confirm both backup paths return `404` even to the owner before adding any tester to the private allowlist.
7. Configure the private test environment exactly as follows:

   - `AMMOSYNC_RUNTIME_MODE=DEMO`
   - `AMMOSYNC_PRIVATE_TRANSACTION_SANDBOX=ENABLED`
   - leave `AMMOSYNC_PUBLIC_PREVIEW_MODE` unset for the private test deployment
   - keep `AMMOSYNC_ARIZONA_PILOT_ENABLED=false`
   - set `AMMOSYNC_BUSINESS_TIME_ZONE=America/Phoenix`

8. Do not configure production provider credentials for this exercise. Demo mode must remain fail-closed to external money and inventory writes.
9. Do not reapply or manually edit migrations `0016` and `0017` after the private upgrade proves them present.
10. Use the private Sites deployment hostname for Buyer and Seller testing. The canonical `ammosync.co.za` hostname deliberately treats every non-owner visitor as an isolated public-preview visitor.
11. Capture starting row counts, custody balances and the active listing inventory before the first transaction.

Stop immediately if the data backup does not cover every live application table, if the Site is still publicly accessible after the access-policy change, if the runtime is not Demo, if the sandbox flag is absent, or if either migration is missing.

## Circuit A — purchase into verified storage

### Action

As Seller, use a fresh account and purchase four sealed boxes of exact SKU `norma-620240050` at the current Demo unit price of `$14.99` using `STORAGE` fulfillment. Complete quote, authorization and capture through the Demo workflow. Do not substitute the guided Federal SKU: that account can already hold seeded Federal inventory, which would make exact-lot provenance harder to prove under FIFO reservation.

### Pass criteria

- The order finishes as `ALLOCATED`.
- The Demo merchandise total is `4 × $14.99 = $59.96`; payment, tax and handling remain `$0.00` in this sandbox.
- Seller custody increases by exactly four boxes.
- The received exact lot is `VERIFIED` and backed by supplier-receipt evidence.
- The activity and position survive a full page reload and a fresh signed-in session.
- No real provider call, charge or payout occurs.
- Replaying the same client request does not create a second order or duplicate inventory.

Record the order ID, product ID, lot ID, quantity, before/after custody totals and evidence timestamp.

## Circuit B — storage into a private listing

### Action

As Seller, list the four verified boxes at `$12.50` per box.

### Pass criteria

- The listing becomes `ACTIVE`, `VAULT_VERIFIED` and shows four boxes available.
- Exactly four boxes move from Seller-available custody into the listing's exact-lot reserve.
- Seller buyback availability falls by exactly four boxes while the listing is active.
- Seller cannot buy the Seller's own listing.
- Buyer sees only a generic verified-counterparty label, never Seller name, email, member ID or internal notes.
- Replaying the listing request does not reserve the same boxes twice.

Record the listing ID, reserved lot ID and the before/after Seller and listing balances.

## Circuit C — anonymous purchase and automatic settlement

### Action

As Buyer, purchase two boxes from the listing using the private multi-user sandbox.

### Expected money calculation

- Merchandise subtotal: `2 × $12.50 = $25.00`
- AmmoSync commission: `3% = $0.75`
- Seller proceeds: `$24.25`
- Buyer Demo total: `$25.00`

### Pass criteria

- No Operations approval or manual action is requested.
- The trade finishes as `ALLOCATED` and the sandbox state finishes as `SETTLED`.
- Automated verification finishes as `PASSED`.
- Buyer custody increases by exactly two verified boxes from the reserved exact lot.
- Listing availability falls from four to two.
- Exactly one `AUTOMATED_VERIFY` action exists and no Operations action exists.
- The participant timeline records this order:

  1. `MATCH_CREATED`
  2. `FUNDS_HELD`
  3. `VERIFICATION_PASSED`
  4. `CUSTODY_TRANSFERRED`
  5. `SETTLEMENT_RECORDED`

- Exactly four receipts exist: Buyer and Seller `PAYMENT_HOLD` receipts plus Buyer and Seller `SETTLEMENT` receipts.
- Buyer sees `buyerTotalCents = 2500` and `sellerProceedsCents = null`.
- Seller sees `sellerProceedsCents = 2425` and `buyerTotalCents = null`. Seller proceeds are a simulated recorded value, not a wallet credit or payout.
- Neither party sees the other's identity, email, platform user ID, internal note, provider reference, payment reference or client request ID. Neither participant response contains raw `buyerMemberId` or `sellerMemberId`.
- An unrelated authenticated customer requesting the trade receives `404 TRADE_NOT_FOUND`.
- Exactly two balanced Exchange custody movements exist and the trade escrow balance is zero after settlement.
- All four receipts and the five timeline events persist after reload.
- Replaying the same Buyer request returns the same trade and does not transfer custody twice.

Record the trade ID, receipt codes, timeline sequence, listing quantity, Buyer custody and Seller proceeds.

## Repository-local QA harness and deployment boundary

Circuits A through C, post-settlement rejection, listing cancellation, privacy and reconciliation are executable through the private V21 interface after deployment. The repository now also contains a narrowly bounded QA seam for deterministic Circuits D through F. It has not been deployed or enabled merely because it exists in source, and it does not itself prove the Site hosting policy is private.

Before treating D through F as deployed acceptance evidence, independently review the candidate, make the Site privately allowlisted and prove that a signed-out browser receives a rejection before arming the application gate. Do not edit hosted D1 rows manually to manufacture a passing result.

Every internal-QA key must normally be absent. For one controlled transaction, configure all of the following on the exact private candidate:

- `AMMOSYNC_RUNTIME_MODE=DEMO`
- `AMMOSYNC_PRIVATE_TRANSACTION_SANDBOX=ENABLED`
- `AMMOSYNC_ARIZONA_PILOT_ENABLED=false`
- leave `AMMOSYNC_PUBLIC_PREVIEW_MODE` completely unset
- `AMMOSYNC_INTERNAL_QA_HARNESS=ENABLED`
- `AMMOSYNC_INTERNAL_QA_ORIGIN=https://<exact-private-deployment-host>`
- `AMMOSYNC_INTERNAL_QA_SCENARIO=<one-fixed-scenario>`
- `AMMOSYNC_INTERNAL_QA_DIRECTIVE_ID=<fresh-uuid>`
- `AMMOSYNC_INTERNAL_QA_BUYER_MEMBER_ID=<exact-buyer-member-uuid>`
- `AMMOSYNC_INTERNAL_QA_LISTING_ID=<exact-member-listing-uuid>`
- `AMMOSYNC_INTERNAL_QA_TRADE_REQUEST_ID=<fresh-buyer-request-uuid>`
- `AMMOSYNC_INTERNAL_QA_QUANTITY=<1-25>`
- `AMMOSYNC_INTERNAL_QA_EXPIRES_AT=<epoch-seconds-no-more-than-10-minutes-ahead>`

The only accepted scenarios are `PAUSE_BEFORE_AUTOMATED_VERIFICATION`, `FORCE_VERIFICATION_EXCEPTION` and `FORCE_VERIFICATION_EXCEPTION_WITH_QUARANTINE`. The Buyer sends the ordinary private-trade request; there is no client-supplied QA field, failure code, lot ID or state patch. Every deployment and target value must match exactly or the request fails closed.

The selected scenario is recorded atomically with the secured trade in append-only audit evidence. This keeps a paused or interrupted QA trade on its fixed recovery path during an idempotent replay, even after the temporary environment directive is removed. Remove every `AMMOSYNC_INTERNAL_QA_*` value immediately after the one-shot transaction. Never enable this seam on the canonical hostname, a public Site, Pilot or Production.

## Circuit D — cancellation boundaries

### Seller listing cancellation

After Circuit C, Seller cancels the remaining two-box listing balance.

Pass when the listing becomes `CANCELLED`, availability becomes zero, and exactly two reserved boxes return to Seller availability. A listing with a processing trade must reject cancellation with `409 LISTING_TRADE_PROCESSING`.

### Buyer trade cancellation

Buyer cancellation is allowed only while the sandbox state is `FUNDS_HELD_VERIFICATION_PENDING` and no automated exception is open. The controlled fixture must pause at that state because healthy Demo trades normally settle synchronously.

Pass when the trade becomes `CANCELLED`, both hold-release receipts are issued, escrow returns to the listing and no ownership transfer occurs. Cancellation after settlement must return `409 PRIVATE_TRADE_ALREADY_CLOSED`.

Use `PAUSE_BEFORE_AUTOMATED_VERIFICATION` for the one exact Buyer request. The mechanism remains test-only and must never be enabled on a public Site, Pilot or Production.

## Circuit E — system exception and safe release

### Action

On the reviewed private candidate, arm `FORCE_VERIFICATION_EXCEPTION` for one exact Buyer request to create a controlled automated verification exception without quarantining the exact lot.

### Pass criteria

- The automated verifier—not Operations—creates one `OPEN` exception.
- The trade remains pending and exact inventory stays in neutral escrow.
- No ownership transfer, settlement receipt or Seller payout occurs.
- Operations sees a safe summary without participant identity or payment details.
- A normal trade cannot be added to the Operations queue or manually approved.
- Operations records a concise resolution note and releases the failed trade.
- The exception becomes `RESOLVED`, the trade becomes `FAILED_RELEASED`, both hold-release receipts are issued and exact inventory returns to the listing.

Record the exception ID, safe failure code, operator audit event, release receipts and before/after escrow balance.

## Circuit F — quarantine containment

### Action

On the reviewed private candidate, arm `FORCE_VERIFICATION_EXCEPTION_WITH_QUARANTINE` for one exact Buyer request, then attempt the normal Operations release. Use a purpose-built fixture in which the trade escrow contains the entire balance of exactly one verified lot and that lot has no positive balance in any other custody account. The harness rejects split or shared lots so a lot-wide quarantine cannot affect unrelated inventory.

### Pass criteria

- Release is rejected with `VERIFIED_LOT_COVERAGE_REQUIRED`.
- The exception stays `OPEN` and no terminal action is recorded.
- Inventory remains isolated in escrow; it does not return to an active listing.
- Buyer receives no inventory and Seller receives no settlement.
- Operations sees `Custody disposition required`.

V21 intentionally contains unsafe inventory but does not yet choose the real-world disposition. Do not invent a return, destruction or re-verification outcome without an approved custody policy.

## Reconciliation and privacy closeout

At the end of every circuit:

1. Reconcile total exact-lot boxes across External, Merchant, Member, Listing, Escrow, Buyback and Quarantine accounts.
2. Require zero negative balances, zero duplicate transfers and zero custody projection mismatch.
3. Require participant receipt totals to match the exact 3% commission calculation.
4. Verify Buyer and Seller responses separately and retain screenshots or redacted JSON evidence. Store every evidence item as an attached file and record its relative path, byte length and SHA-256 in the acceptance manifest; a textual pointer without its attachment and hash is incomplete evidence.
5. Run the Operations launch-readiness view after each circuit. The daily-close action is limited to the immediately completed prior Arizona business date, so use same-day custody and workflow reconciliation during the run and perform the Demo daily close only in its valid window. Never treat an internal Demo close as provider-attested launch evidence.
6. Record every defect with circuit, account, request ID, expected state, actual state and a redacted evidence pointer.

Settled trades, receipts, timeline events, actions and exceptions are append-only. There is no transaction undo. Use a disposable test database or fresh controlled fixtures for a clean rerun; never delete hosted transaction rows manually. The owner export is not an approved live-restore mechanism until its isolated restore drill is complete.

## Acceptance decision

Treat acceptance as two explicit checkpoints:

1. Deployed private acceptance covers Circuits A through C, post-settlement rejection, listing cancellation, receipts, privacy, idempotency and same-day reconciliation.
2. Repository invariant acceptance covers the pending cancellation, exception release and quarantine-containment contracts in Circuits D through F.

Do not claim complete deployed Circuits A-through-F acceptance until the reviewed Demo-only QA seam is on a privately allowlisted candidate and those circuits pass through the deployed routes. At every checkpoint, require idempotent replay behavior, no cross-party leakage and exact custody reconciliation.

If a circuit fails, keep access private, preserve and hash the evidence, fix the defect, rerun the complete automated suite and repeat the failed circuit plus the primary settlement circuit. Do not attempt a live restore from the owner export while restore readiness remains `NOT_PROVEN`.

Passing this runbook authorizes only the next internal release checkpoint. It does not authorize public trading, real payments, production provider connections or an Arizona pilot launch.
