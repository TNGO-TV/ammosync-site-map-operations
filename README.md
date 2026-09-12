# AmmoSync Working Model

The recovered AmmoSync implementation includes persistent commerce, custody,
buyback and Vault Exchange workflows for the Arizona pilot. It is intentionally
fail-closed: the default `DEMO` runtime may generate only test references, while
`PILOT` and `PRODUCTION` reject simulated money movement until approved provider
adapters and secrets are configured.

The launch integration contract is documented in
[`docs/launch-readiness.md`](docs/launch-readiness.md). Never put provider
credentials in source control; `.env.example` contains names only.

## Launch controls

- `/api/operations/launch-readiness` reports sanitized provider and operational
  gates to authenticated Operations members.
- `/api/eligibility` reports only the current member's sanitized eligibility
  state; `/api/eligibility/policy-acceptance` records the current terms hash.
- Every regulated customer mutation is Demo-only unless exact-SKU policy,
  identity/age/state, launch approval and provider gates pass.
- The shared Demo identity and automatic Demo custody fixtures are rejected in
  `PILOT` and `PRODUCTION`.
- `workflow_commands` is the durable provider-command ledger, with atomic
  claims, lease/attempt fencing, stable provider idempotency, bounded retries,
  explicit compensation and ambiguous-outcome reconciliation.
- Append-only command-attempt and business-state journals preserve the complete
  execution history; database triggers reject illegal transitions or mutation.
- Fenced, idempotent non-Demo order and Exchange authorization projectors commit
  the terminal command, immutable projection marker, provider evidence,
  domain/custody changes, past-tense outbox fact and audit entry in one D1 batch.
  Rejections reverse the original exact-lot escrow transfers; ambiguous outcomes
  retain escrow and route the aggregate to Operations review.
- Authenticated members can poll only their own orders and Exchange trades.
  Pending workflow reads return `202` with `Location`, `Retry-After` and
  `private, no-store`; terminal reads expose only a sanitized next action.
- After a projected non-Demo order authorization, capture verifies the unexpired
  authorization, predecessor command, workflow state and exact-lot escrow before
  queuing `WAREHOUSE_HOLD_CREATE`. It does not call a warehouse or capture a
  payment synchronously.
- `integration_webhook_inbox` accepts only signature-verified, sanitized provider
  notifications and deduplicates provider event IDs.
- `integration_outbox` publishes past-tense domain facts without dual-write
  coupling; it is not used as the provider-command queue.
- `audit_events` is database-enforced append-only.
- `sealed_inventory_lots`, append-only lot-status events and double-entry
  `custody_lot_transfers` preserve exact SKU, pack, manufacturer lot, warehouse,
  whole-box quantity and cost basis across purchase, Exchange and buyback flows.
- Quotes use the lower of the legacy inventory projection and eligible
  exact-lot availability. Pilot/production accept only currently verified lots.
- Launch readiness and daily close compare derived lot balances with merchant,
  member and workflow projections, command health and provider evidence;
  missing, orphaned, legacy or unresolved evidence blocks.
- `daily_reconciliations` records the 14 clean closes required before pilot.
- Synchronous real-money and Exchange simulations are Demo-only. Non-Demo
  intake is asynchronous, exact-lot escrowed and remains blocked until the
  required adapters, execution plane and launch evidence pass.
- The outcome projectors are not connected to a runner. The Worker contains a
  private lease-recovery handler, but the adapter registry is empty, the
  execution-plane gate is false, and no Cron trigger, command claim, provider
  dispatch or external write is enabled in the current deployment.
- Private deployment approval is intentionally separate from the immutable
  Arizona pilot/production launch-approval ledger.

## Runtime foundation

A clean full-stack starter running on
[vinext](https://github.com/cloudflare/vinext), with optional Cloudflare D1 and
Drizzle support.

## Prerequisites

- Node.js `>=22.13.0`
- Linux with `flock`, `curl`, and GNU `timeout`

## Sites Lifecycle

The Sites lifecycle CLI runs the locked dependency install before returning this checkout. Edit the source under `app/`, then checkpoint when a coherent milestone is ready to inspect or share. The remote Sites builder runs `npm run build` against the pushed commit. Do not repeat install or build as a normal pre-checkpoint step.

This starter does not use `wrangler.jsonc`.

`install:ci` is intentionally a single, non-retrying `npm ci`. It refuses a concurrent install for the same project, consumes a matching image-seeded npm cache with `--prefer-offline` while retaining registry fallback for a missing cache object, otherwise downloads and verifies the complete vinext tarball recorded in `package-lock.json`, limits npm to one socket, and terminates a stalled install. `build` applies a short timeout. These helpers target Linux and use GNU `timeout`; they are not native macOS scripts.

Scripts that need writable project-scoped home, npm, XDG, and temporary paths use `scripts/sites-env.sh`. The `dev` and `start` scripts honor the caller's runtime environment and keep Wrangler logs inside the checkout. The generated `.sites-runtime/` directory is disposable and ignored by Git.

## Included Shape

- edit site code under `app/`
- `app/chatgpt-auth.ts` provides optional dispatch-owned ChatGPT sign-in helpers
- `.openai/hosting.json` declares optional Sites D1 and R2 bindings
- `vite.config.ts` simulates declared bindings for local development
- `db/index.ts` reads the D1 binding from the Cloudflare Worker environment
- `db/schema.ts` defines the D1 commerce, eligibility, custody, workflow,
  evidence and reconciliation schema
- `examples/d1/` contains an optional D1 example surface
- `drizzle.config.ts` supports local migration generation when needed

## Workspace Auth Headers

OpenAI workspace sites can read the current user's email from
`oai-authenticated-user-email`.

SIWC-authenticated workspace sites may also receive
`oai-authenticated-user-full-name` when the user's SIWC profile has a non-empty
`name` claim. The full-name value is percent-encoded UTF-8 and is accompanied by
`oai-authenticated-user-full-name-encoding: percent-encoded-utf-8`.

Treat the full name as optional and fall back to email when it is absent:

```tsx
import { headers } from "next/headers";

export default async function Home() {
  const requestHeaders = await headers();
  const email = requestHeaders.get("oai-authenticated-user-email");
  const encodedFullName = requestHeaders.get("oai-authenticated-user-full-name");
  const fullName =
    encodedFullName &&
    requestHeaders.get("oai-authenticated-user-full-name-encoding") ===
      "percent-encoded-utf-8"
      ? decodeURIComponent(encodedFullName)
      : null;

  const displayName = fullName ?? email;
  // ...
}
```

## Optional Dispatch-Owned ChatGPT Sign-In

Import the ready-to-use helpers from `app/chatgpt-auth.ts` when the site needs
optional or required ChatGPT sign-in:

- Use `getChatGPTUser()` for optional signed-in UI.
- Use `requireChatGPTUser(returnTo)` for server-rendered pages that should send
  anonymous visitors through Sign in with ChatGPT.
- Use `chatGPTSignInPath(returnTo)` and `chatGPTSignOutPath(returnTo)` for
  browser links or actions.
- Pass a same-origin relative `returnTo` path for the destination after sign-in
  or sign-out. The helper validates and safely encodes it.
- Mark protected pages with `export const dynamic = "force-dynamic"` because
  they depend on per-request identity headers.

Dispatch owns `/signin-with-chatgpt`, `/signout-with-chatgpt`, `/callback`, the
OAuth cookies, and identity header injection. Do not implement app routes for
those reserved paths. Routes that do not import and call the helper remain
anonymous-compatible.

SIWC establishes identity only; it does not prove workspace membership. Use the
Sites hosting platform's access policy controls for workspace-wide restrictions,
or enforce explicit server-side membership or allowlist checks.

Use SIWC for account pages, user-specific dashboards, saved records, and write
actions tied to the current ChatGPT user. Leave public content anonymous.

## Diagnostic Commands

- `npm run install:ci`: perform the one bounded lockfile install
- `npm run dev`: start the Vite/Vinext development server
- `npm run build`: build the deployable Sites artifact
- `npm run start`: start the built Vinext application
- `npm test`: build and verify the rendered development-preview metadata
- `npm run db:generate`: generate Drizzle migrations after schema changes

Use build commands for targeted diagnosis after a remote failure, not as part of the normal checkpoint path.

The timeout defaults can be overridden for a controlled canary with `SITES_INSTALL_TIMEOUT`, `SITES_INSTALL_KILL_AFTER`, `SITES_BUILD_TIMEOUT`, and `SITES_BUILD_KILL_AFTER`. A timeout fails the command; the helpers never retry an unchanged install or build.

## Learn More

- [vinext Documentation](https://github.com/cloudflare/vinext)
- [Drizzle D1 Guide](https://orm.drizzle.team/docs/get-started/d1-new)
