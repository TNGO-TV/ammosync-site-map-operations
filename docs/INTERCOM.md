# Intercom — workspace ma1583j3

Messenger, Inbox, and Help Center for AmmoSync. Page name = URL = API. Copy lives in `docs/GLOSSARY.md`. This file is the ops lock for where Intercom is allowed to run.

## Where it boots

| Surface | Messenger | Audience |
| --- | --- | --- |
| Signed-in `/app` | Yes. Help in the top bar. | `CONSUMER` |
| Signed-in `/dealer` | Yes. Help in the top bar. | `DEALER` |
| `/` homepage | No | — |
| `/news`, `/offers` | No | — |
| `/operations` | No | — |

Unsigned visitors write [support@ammosync.com](mailto:support@ammosync.com). Do not put the widget on marketing. A homepage visitor has no audience. Inbox would mix client and shop.

Help is `[data-intercom-help]`. The default bubble stays hidden. `Intercom('show')` opens the same Messenger.

## Inbox split

Read the `audience` custom attribute before you type.

- `CONSUMER` — Scoop, Stack, Vault, Float, Deliver, Group Buy, Buyback, Flare from the client desk. Never send them to `/dealer`.
- `DEALER` — Signals, Rescue, Dealer Buy, Bulk Batch, Consign, Payouts ACCRUED, Claim. Never send them to `/app`.

A dealer function is never a client function.

## Help Center

Article **AmmoSync words** (id `17230918`) is the only article this workspace can hold from the API. It stays **draft** until someone publishes it in the Intercom UI. Creating extra articles fails on this workspace. Expand this one. Do not invent a second vocabulary.

Fin stays off until that article is published and locked. Fin will invent lots, offers, shelf, hot deal, and pay-the-shop if you turn it on early.

## Do not say in Inbox

hot deal · steal · fire sale · lots as a product name · offers as a product name · shelf · demo · Place order · Trade as a product name · Group Buy on a dealer thread · Bulk Batch on a consumer thread · pay-the-shop
