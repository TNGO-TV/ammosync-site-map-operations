# Base harvest — owned-first ladder (29 September 2026)

The 19 states that already sit on the remainder board ran like this: slice the ATF CSV, `owned-first.mjs --resume`, leftover 0, park, CLEAN, then a data-centre CSV upload. That upload is the archaic part. Columns are `finishedOwnSite` / `remainderUnsureLeads` / `remainderNoWebsite`.

The Boston Idaho unit was the wrong machine: `base-with-local-state.mjs` on `ID-unique-records.json` with an empty `extracted/` folder, `status.json` `EXTRACTION_FAILED` at 0 processed, process still up. Stop that user unit. Do not start it again.

Idaho leftover 0 finished on ZA. The owned-first box is on Boston. All 55 ATF states were on the board; owner then named Utah for a new owned-first run. Arizona stays sealed. Detail: `docs/BASE-OWNED-UT-2026-09-30.md`.

## How it runs

On Boston, engine `/srv/ammosync/workspaces/tervory-engine`:

```
base-owned-first start UT --ladder
base-owned-first status UT
base-owned-first learn UT
```

Same owned-first as Oklahoma. Watch stops when leftover unique keys are 0 (CSV duplicate lines do not keep it restarting). Then: park → `owned-first-clean.mjs` → patch remainder-board JSON (and R2 board object) → start the next unsealed state.

Brave off. Places off. `nationalDbWrite` false. No `/home/ammosync/*.csv`. No data-centre Upload → Go.

## Locks

- Utah stays on the board. Allocate patches one row; it does not rebuild the board from ZA checkpoints (UT’s parked tree is on Boston).
- Arizona stays sealed (`owned-first.mjs` already refuses AZ).
- Owner named Utah 2026-09-30: `start UT --ladder` on Boston. Allocate may patch the UT row. Do not drop UT when allocating another state.
- DE / RI were not auto-started; owner then named both.
- Do not signal Tiger.
- Do not wrangler-deploy.

## Status / conclude (same checks as the 19 states)

```
base-owned-first status ID
base-owned-first conclude ID          # leftover must be 0
base-owned-first next
```

Live CLI: `/srv/tervory/workspaces/radix/bin/base-owned-first` (git: `ops/za/bin/base-owned-first`). Helper: `ops/za/lib/base-owned-first.py`.
