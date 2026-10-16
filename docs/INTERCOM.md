# Intercom — workspace ma1583j3

> **DEALER PARKED (Oct 2026).** Intercom no longer boots on `/dealer`. Dealer Help moved to the Chatwoot Shop inbox — see `docs/CHATWOOT.md`. Shop widget stays OFF (`CHATWOOT_WIDGET_ENABLED` unset/false) until Command GO + Figma approval; until then dealer Help is inert. Client `/app` keeps Intercom (`CONSUMER`) — the Client Chatwoot widget is Thread 1, not this repo.

Messenger, Inbox, and Help Center for AmmoSync. Page name = URL = API. Copy lives in `docs/GLOSSARY.md`. This file is the ops lock for where Intercom is allowed to run.

## Where it boots

| Surface | Messenger | Audience |
| --- | --- | --- |
| Signed-in `/app` | Yes. Help in the top bar. | `CONSUMER` |
| Signed-in `/dealer` | **Parked.** Help → Chatwoot Shop (`docs/CHATWOOT.md`). | — |
| `/` homepage | No | — |
| `/join`, `/news`, `/offers`, `/dealers` | No | — |
| `/dealer-map` | No | — |
| `/operations` | No | — |

Unsigned visitors write [support@ammosync.com](mailto:support@ammosync.com). Do not put the widget on marketing. A homepage visitor has no audience. Inbox would mix client and shop.

Help is `[data-intercom-help]`. The default bubble stays hidden. `Intercom('show')` opens the same Messenger.

## Where it plugs in — code

The widget is chrome, not a page. Do not add it to individual paths.

| File | Role |
| --- | --- |
| `lib/intercom.ts` | App ID `ma1583j3`, widget URL, Help selector, support email. |
| `app/intercom-messenger.tsx` | Boots Messenger. Shutdown on leave. Help button. |
| `app/client-portal-chrome.tsx` | CONSUMER boot + Help. Used by Dashboard and every `/app` PathChrome path (Scoop, Stack, Group Buy, Float, Deliver, RangeSync, Buyback, Account). |
| `app/portal-dashboard-shell.tsx` | Dealer Help now Chatwoot Shop (Intercom parked) only when `shellKind === "dealer"`. Operations uses the same shell with `shellKind === "operations"` and gets no widget. |
| `app/dealer/dealer-chrome.tsx` | Wraps signed-in shop paths (Signals, Dealer Buy, Bulk Batch, Payouts, Consign, Tiers, POS). |
| `app/marketing-chrome.tsx` | No widget. Homepage footer is `mailto:support@ammosync.com`. |

Boot payload today: `email`, `user_id` (same as email), `name`, `audience`, `hide_default_launcher`, `custom_launcher_selector`. No JWT. No company object. No events.

`audience` is sent as a top-level Messenger field. Intercom only stores a custom attribute if that attribute already exists in the workspace. It does not exist yet. Inbox cannot filter Client vs Shop until someone creates `audience` (list: `CONSUMER`, `DEALER`) in Intercom → Settings → Data.

## Workspace truth (checked)

| Piece | State |
| --- | --- |
| Help Center | One article: **AmmoSync words** (`17230918`). Draft. No collection. `url` is null. Extra articles cannot be created from the API. Expand this one. Publish in the Intercom UI. |
| Inbox | Email already lands. A message to `support@ammosync.com` opened conversation `215476224111248`. Unassigned. |
| Contacts | Intercom setup dummies (Messenger / Email / Phone / WhatsApp) plus Zenas as an email lead. No signed-in portal user exists yet (`last_seen_at` is empty). `support@ammosync.com` is also a lead participant — that is the mailbox, not a customer. |
| Companies | Four leftover `[Demo]` companies. Not FFLs. Do not treat them as shops. |
| Fin | Off for answers. The Fin bot already ran language detection on the test email. `ai_agent_participated` is false. Leave Fin answering off. |
| Custom attributes | Empty on contacts. `audience` is not created. |

## Inbox split

Read the `audience` custom attribute before you type. Create that attribute in the Intercom UI first, then add two Inbox views: Client / Shop.

- `CONSUMER` — Scoop, Stack, Vault, Float, Deliver, Group Buy, Buyback, Flare from the Client Portal. Never send them to `/dealer`.
- `DEALER` — Signals, Rescue, Dealer Buy, Bulk Batch, Consign, Payouts ACCRUED, Claim. Never send them to `/app`.

A dealer function is never a client function.

## Help Center

Article **AmmoSync words** (id `17230918`) is the only article this workspace can hold from the API. It stays **draft** until someone publishes it in the Intercom UI. Creating extra articles fails on this workspace. Expand this one. Do not invent a second vocabulary.

Fin stays off until that article is published and locked. Fin will invent lots, offers, shelf, hot deal, and pay-the-shop if you turn it on early.

## Do not plug

- Messenger on `/`, `/join`, `/news`, `/offers`, `/dealers`, `/dealer-map`, `/operations`.
- The default Intercom bubble.
- Fin answering.
- Signals / Flare / Rescue as tickets. Those are product rails.
- Payouts as a pay-the-shop promise. ACCRUED is not a bank transfer.
- Events named Scoop / Flare / Group Buy until those names are locked as Intercom events.
- Extra Help Center articles from the API.

## Later — not this week

Identity on Messenger should be a Worker-minted JWT (`intercom_user_jwt`), not a `user_hash`. Intercom has moved Identity Verification to Messenger Security with JWTs. A secret on the Worker can wait until the trial is live and `audience` is filtering Inbox.

`Intercom('update')` on path changes can send the current path later. Do not do that until `audience` exists.

Dealer company objects (FFL name) later. Do not attach people to the leftover `[Demo]` companies.

## Do not say in Inbox

hot deal · steal · fire sale · lots as a product name · offers as a product name · shelf · demo · Place order · Trade as a product name · Group Buy on a dealer thread · Bulk Batch on a consumer thread · pay-the-shop · Inner Circle · Share Box · Share Can
