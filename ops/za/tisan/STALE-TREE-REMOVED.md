# ZA Tisan stale tree removed — 29 September 2026

`/srv/tervory/workspaces/tisan` is no longer the dirty `mc-notes-2026-09-21` working copy. Same path. GitHub Tisan `cursor/slim-app-0407` is checked out there. Hermes learning stayed.

## What moved

| | |
| --- | --- |
| Before | `mc-notes-2026-09-21` at `205a1926` (dirty; recovered owner-ui, docs dumps, `.tmp`, `cline-trial-2026-09-26`) |
| After | `cursor/slim-app-0407` at `8be13c9` (tracks origin; live Worker deployed from here) |
| Archive | `/srv/tervory/runtime/archive/tisan-mc-notes-2026-09-21-20260929T1726Z` (329M). No `hermes/` in the archive. |
| Left in place | `hermes/` (mode 700), `hermes/data` (uid 10000), `.clineignore`, `training/` (mode 700) |
| Container | `hermes-tisan` still running from `2026-09-29T11:34:48Z`. Bind unchanged: `/srv/tervory/workspaces/tisan/hermes/data` → `/opt/data`. |
| Live Worker | Deployed 2026-09-29T18:39Z from this checkout `8be13c9`. Version `a86f2cd4-cd63-487c-a1b1-dd73886e3224`. No wrangler deploy from the archived mc-notes tree. |

Local git exclude (not a Tisan commit) now lists `.clineignore`, `hermes/`, `training/` so a later `git clean -d` cannot eat the closed box.

## VSCodium

Reload the Remote-SSH window on `SSH: za`. Status bar should leave `mc-notes-2026-09-21` and show `cursor/slim-app-0407`. Still open `/srv/tervory/workspaces/tisan` or `za-tisan.code-workspace`. Do not open `hermes/data`.

## Still locked

`tervory deploy tisan` still dies. Live `tervory.com` is Cloudflare Worker `tervory-site` at version `a86f2cd4-cd63-487c-a1b1-dd73886e3224`. Edit in this GitHub checkout. Do not merge PR **#44** from this note.
