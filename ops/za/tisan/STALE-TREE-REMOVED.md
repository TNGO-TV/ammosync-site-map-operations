# ZA Tisan stale tree removed — 29 September 2026

`/srv/tervory/workspaces/tisan` is no longer the dirty `mc-notes-2026-09-21` working copy. Same path. GitHub Tisan `cursor/slim-app-0407` is checked out there. Hermes learning stayed.

## What moved

| | |
| --- | --- |
| Before | `mc-notes-2026-09-21` at `205a1926` (dirty; recovered owner-ui, docs dumps, `.tmp`, `cline-trial-2026-09-26`) |
| After | `cursor/slim-app-0407` at `9148356c` (clean, tracks origin) |
| Archive | `/srv/tervory/runtime/archive/tisan-mc-notes-2026-09-21-20260929T1726Z` (329M). No `hermes/` in the archive. |
| Left in place | `hermes/` (mode 700), `hermes/data` (uid 10000), `.clineignore`, `training/` (mode 700) |
| Container | `hermes-tisan` still running from `2026-09-29T11:34:48Z`. Bind unchanged: `/srv/tervory/workspaces/tisan/hermes/data` → `/opt/data`. |
| Live Worker | Unchanged. No wrangler deploy. |

Local git exclude (not a Tisan commit) now lists `.clineignore`, `hermes/`, `training/` so a later `git clean -d` cannot eat the closed box.

## VSCodium

Reload the Remote-SSH window on `SSH: za`. Status bar should leave `mc-notes-2026-09-21` and show `cursor/slim-app-0407`. Still open `/srv/tervory/workspaces/tisan` or `za-tisan.code-workspace`. Do not open `hermes/data`.

## Still locked

`tervory deploy tisan` still dies. Live `tervory.com` is Cloudflare Worker `tervory-site`. Edit in this GitHub checkout; wrangler-deploy only when that go is named. Do not merge PR **#44** from this note.
