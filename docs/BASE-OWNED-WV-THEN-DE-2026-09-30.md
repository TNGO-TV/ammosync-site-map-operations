# Base owned-first — capture WV, start DE — 30 September 2026

Boston is Base home. `tervory-base-search.service` stays **stopped**. Do not signal Tiger. `nationalDbWrite` false. Utah and Arizona stay sealed. RI stays skipped (CoS wiped; not auto-started).

**Capture everything possible.** Owned-first already stores each accepted URL, contact phones/emails, search query, and every rejected attempt URL in `accepted.json` / `rejected.json`. The LEARN trail must keep those too. Tank secrets stay out. Dropping dealer URLs from LEARN.md was a helper mistake, not a harvest rule.

## Captured: West Virginia

Latest finished owned-first run on Boston:

| | |
| --- | --- |
| State | WV |
| Out | `/srv/tervory/checkpoints/2026-09-30-base-m23-wv-owned-first` |
| Park | `/srv/tervory/checkpoints/2026-09-30-base-m23-wv-owned-first-parked` |
| Processed | 930 of 943 (file has 943; leftover unique keys **0**) |
| Own-site | 40 |
| Leads | 1 |
| No website | 890 |
| CLEAN | accepted 40 → 40, moved to leads 0 |
| Board | allocated; R2 `board/remainder-board.json` published; 53 states; `builtAt` `2026-09-30T03:47:54.795Z` |
| Watch / node | dead (DONE) |

Issues from parked `rejected.json` **and** accepted own-site records (URLs, phones, emails, attempt URLs — everything the harvest stored):

- `rejectCode` all 890 = `NO_OWN_SITE_FOUND`
- `searchError` `HTTP_403` = 229
- Attempts often `FETCH_FAILED` / `FETCH_ERROR` (candidate URLs failed fetch; no invented website)

Capture tar: `/srv/tervory/backups/capture-2026-09-30-wv-owned-first.tgz` (park tree). LEARN trail: `/srv/tervory/runtime/base-owned-first/LEARN.md` and the park `LEARN.md`.

## Next: Delaware (owner-named)

`base-owned-first next` prints `NEXT none` because DE/RI are not auto-started. ATF still has **DE 135** and **RI 115** rows not on the board. The owner asked to launch the next owned run. That is **DE** (explicit `start DE --ladder`). RI stays skipped until named.

DE 2026-09-20 park exists (unique-complete 131, CLEAN 45/9/77) but was **never allocated**. This pass started a **new** 30 Sep DE owned-first on Boston (fresh out dir, `--resume`, Brave off, Places off).

**Started (confirmed still running):**

| | |
| --- | --- |
| Watch | PID **1756176** `…/2026-09-30-base-m23-de-owned-first/watch.sh` |
| Node | PID **1756183** `owned-first.mjs --state DE --limit 99999 --resume` |
| Out | `/srv/tervory/checkpoints/2026-09-30-base-m23-de-owned-first` |
| Slice | `DE_rows 135` |
| Proof ~12:58:54Z | processed **10 of 135**, leftover **125**, then log through **15/135** |
| Brave / Places / national DB | off / off / false |
| Boston harvest unit | **inactive** |

RI stays skipped until named.

## Learning — confirmed on this DE run

WV capture wrote codes into `/srv/tervory/runtime/base-owned-first/LEARN.md` (`NO_OWN_SITE_FOUND` 890, `HTTP_403` 229, `FETCH_FAILED` 3778, `INSUFFICIENT_CITY_STATE` 489, `TIMEOUT` 9).

The DE watch script contains `learn --dir`. Mid-run tally already appended: DE `NO_OWN_SITE_FOUND` 2, `FETCH_FAILED` 10, `INSUFFICIENT_CITY_STATE` 3, `FETCH_ERROR` 9. Same issue classes as WV. An earlier LEARN summary dropped dealer URLs; that was wrong. Harvest JSON already had them. LEARN.md / LEARN-CAPTURE.json now keep every URL, phone, email, query, and attempt. Tank secrets stay out. No copy onto other faces. `hermes-base` not started.
