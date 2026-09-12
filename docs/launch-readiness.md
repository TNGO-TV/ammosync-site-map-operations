# AmmoSync Arizona launch integration contract

## Operating rule

`AMMOSYNC_RUNTIME_MODE` defaults to `DEMO`. Changing it to `PILOT` or
`PRODUCTION` never enables an external write by itself. External writes require
the Arizona pilot flag, a versioned compliance policy and every required
provider configuration, a code-registered adapter, provider certification, the
command execution plane and a separate recorded human launch approval.
Simulated PaymentCo references are rejected outside demo mode.

Outside `DEMO`, the shared review identity is rejected and the application
requires an authenticated user. Demo fixtures are seeded only in `DEMO`; reads
in `PILOT` or `PRODUCTION` cannot create synthetic custody or credit. The
owner-only hosting approval authorizes private deployments only. It never
creates or satisfies an Arizona pilot/production launch approval.

## Provider boundaries

| Boundary | Adapter responsibility | Required launch evidence |
| --- | --- | --- |
| Customer authentication | Public customer session, account linking, recovery and server-side identity | Approved platform auth path, account-recovery tests, session revocation evidence |
| Identity | Age and identity session creation, result retrieval, webhook signature verification | Written provider approval, sandbox cases, retention policy |
| Payments | Token-only authorization, capture, void, refund, settlement and signed webhooks | Acquirer approval, PaymentCo contract tests, reconciliation evidence |
| Payouts | Token-only member and seller disbursement, status lookup and signed webhooks | Payout-provider approval, verified payee onboarding, return/rejection tests and settlement evidence |
| Warehouse | Exact SKU/pack/lot receipts, holds, releases, cycle counts and exception callbacks | Approved Arizona facility, inventory mapping, restore drill |
| Carrier | Eligibility quote, label/instruction, tracking and exception events | Approved carrier/range flow and prohibited-destination tests |
| Notifications | Transactional email/SMS templates, delivery status and suppression | Approved sender identities and tested mandatory notices |
| Market data | Licensed observation import, provenance and source-health reporting | Rights register and provider-specific source contract |

## Integration pattern

1. Persist each provider-changing instruction in `workflow_commands` with its
   initial append-only business event. The command pins the runtime mode,
   provider, exact aggregate, canonical payload hash and stable provider
   idempotency key.
2. A private worker atomically claims a command with a short lease. It records
   dispatch before making the provider call, outside the database transaction,
   and may finalize only with the matching lease token, claim and attempt.
3. Every claim, dispatch, lease recovery, retry and result is recorded in
   append-only `workflow_command_attempt_events`. Confirmed business outcomes
   are recorded separately in append-only `workflow_state_events`.
   For the implemented order and Exchange authorization layer, the fenced
   terminal command update, immutable `workflow_domain_projections` marker,
   evidence, canonical domain/custody changes, past-tense fact and audit entry
   commit in one D1 batch; any fence, evidence or state mismatch aborts the
   batch. These projectors are tested but are not connected to a claim/dispatch,
   response or webhook resolver.
4. Provider webhooks are signature-verified before insertion into
   `integration_webhook_inbox`. The `(provider_key, external_event_id)` key
   rejects duplicates, and only sanitized normalized data is retained.
5. A confirmed domain change and its past-tense `integration_outbox` event are
   committed together. The outbox is for downstream notification of facts that
   already happened; it is not the provider-command execution queue.
6. Processing records a domain event and immutable `audit_events` entry. Raw
   secrets, PAN, CVV and unnecessary identity documents are never stored.
7. Definite no-effect failures use bounded retries. Exhaustion moves to
   `DEAD_LETTER`; timeouts or ambiguous provider outcomes move directly to
   `RECONCILIATION_REQUIRED` and are never retried blindly.

Payment compensation is explicit and one-time: an authorization can be voided,
a capture can be refunded, and a warehouse hold can be released. Seller/member
payout is a separate post-settlement workflow; payout failure never rewrites
already-confirmed customer custody.

Environment values are configuration only. They cannot mark an integration
ready: `IMPLEMENTED_ADAPTERS` is code-owned, and the execution-plane gate stays
false until command dispatch handlers, a provisioned private scheduler, a fresh
scheduler heartbeat and provider-specific recovery tests exist. Request
`waitUntil` work may reduce latency but is never the durability mechanism.

## Eligibility and authorization evidence

Pilot/production mutations use one provider-neutral authorization guard. The
guard requires an effective counsel-approved rule for the exact SKU and action,
current policy acceptance, the latest conclusive identity/age/Arizona decision,
and a scoped launch approval. Successful authorization evidence is inserted in
the same D1 batch as the protected transaction.

The eligibility ledger stores only internal member references, opaque provider
references, booleans, state code, policy version, reason codes, timestamps and
SHA-256 evidence. It does not store date of birth, SSN, identity-document
numbers or images, biometrics, street address, PAN, CVV or raw provider payloads.
Policy rules, cases, events, acceptances, role grants, launch approvals and
transaction authorizations are database-enforced append-only.

## Exact-lot custody evidence

Every custody mutation uses an immutable sealed-lot identity containing the
exact SKU, product pack size, manufacturer lot code, Arizona warehouse,
declared whole-box quantity, receipt source and evidence hash. Append-only
status events determine whether a lot is verified, quarantined, legacy or
rejected. Legacy lots can never be promoted to verified.

Custody accounts separate merchant availability, member availability, pickup,
neutral order and Exchange-trade escrow, Exchange and buyback reservations,
dealer consignments and quarantine. A double-entry transfer records both sides
of every movement and derives balances instead of mutating them. Database
triggers enforce owner/entity/SKU binding, warehouse identity, chronological
evidence, exact proportional cost release, declared receipt caps, overdraft
prevention and one exact reversal.

In non-Demo mode, order authorization and Exchange purchase intake are prepared
as asynchronous transactions. Each route atomically creates its pending domain
row, moves exact verified lots into neutral escrow, inserts scoped eligibility
evidence and queues the first payment-authorization command. It returns `202`
without calling a provider or assuming success. Opaque payment-vault references
are stored only in the command's dedicated sensitive-reference column. Demo
continues to use the synchronous simulated path.

Authenticated members can poll only their own workflow through
`/api/orders/[orderId]` and `/api/exchange/trades/[tradeId]`. Unresolved reads
return `202` with `Location`, `Retry-After` and `private, no-store`; responses
contain only a sanitized workflow status and next action, never command payloads,
provider evidence or vault references.

After a successfully projected non-Demo order authorization, the capture route
requires an unexpired authorization, the exact succeeded predecessor command,
the canonical workflow state and the full exact-lot escrow balance. It then
atomically queues `WAREHOUSE_HOLD_CREATE`, moves the order to
`WAREHOUSE_HOLD_PENDING` and returns `202`; it does not call the warehouse or
capture payment synchronously. A warehouse-hold outcome projector and the later
payment-capture/compensation steps do not yet exist.

The launch gate requires verified merchant inventory, no nonverified internal
balance, no ledger anomaly, and exact agreement with legacy merchant/member
projections and active workflow reservations. Demo or legacy lot evidence can
never satisfy the gate.

## Workflow and daily-close evidence

Launch readiness reports queued commands, retry waits, live and stale leases,
provider waits, ambiguous outcomes and dead letters separately. It also checks
canonical payload/result hashes, contiguous command and business-event journals,
projection agreement, duplicate provider effects, verified webhooks and provider
evidence. Any unresolved or structurally inconsistent row blocks launch.

Only the immediately completed Arizona business day may be closed. A close
includes unresolved commands whose `business_date` is on or before that day,
the complete workflow-health breakdown and the provider cutoff/watermark in its
immutable evidence hash. Current-day, future and arbitrary backfilled closes are
rejected.

## Launch gate

Public Arizona pilot activation requires all of the following:

- 30–50 counsel-approved exact SKUs and pack identities;
- an approved Arizona warehouse, suppliers, carrier/range flows and written
  payment and identity-provider approval;
- provider sandbox certification, webhook replay tests and negative cases;
- tested backup restore and journal reconstruction;
- zero unresolved stock, custody or money imbalance;
- 14 consecutive `CLEAN` daily reconciliations with evidence hashes; and
- explicit human launch approval. No configuration flag replaces this gate.

Only `PROVIDER_MATCHED` daily closes count toward the 14-day gate. The current
internal-only close can detect local journal inconsistencies but is not launch
evidence until PaymentCo settlement and warehouse lot/on-hand evidence are
imported and matched. Future/backfilled dates cannot be used to manufacture a
streak, and closed rows are immutable.

## Provider implementation sequence

The codebase now includes tested, fenced projectors for the initial order and
Exchange payment-authorization outcomes, member-owned workflow polling, and the
non-Demo order `WAREHOUSE_HOLD_CREATE` enqueue boundary. None is a live
integration: the adapter registry is empty, the execution-plane gate is false,
the hosting artifact provisions no Cron trigger, and no code claims or
dispatches commands or resolves provider responses or webhooks.

Before dispatch can be enabled, implement and test the private claim/lease/retry
worker and scheduler heartbeat; strict response/webhook correlation and an
observed-outcome resolver for `WAITING_PROVIDER` and recoverable
`RECONCILIATION_REQUIRED`; wire the authorization projectors; and add
warehouse-hold success/rejection finalization plus the payment
capture/void/refund/hold-release compensation chain. Exchange currently
allocates custody after authorization while truthfully returning
`realFundsMoved: false`; add capture and settlement before treating it as real
settlement. Complete buyback/member/seller payout commands, then the declared
authentication, identity, warehouse, carrier, notification and market-data
adapters, certifications, reconciliation imports and recovery drills, 14 clean
provider-matched closes, and explicit human launch approval.
