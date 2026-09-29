# Fleet cleanup — 29 September 2026

This is the honest status after the cleanup request. It is **not** a finished VPS move.

Idaho is still running. Tiger was not signalled. `nationalDbWrite` is false.

## What was asked

1. Tiger and Base entirely inside Boston, closed boxes, skills pack, mission-ready. Base keeps the current enrichment run.
2. Market Lab, Radix, Tisan with skills and learning memory on ZA.
3. Cline and DeerFlow ready to deploy inside the Skills File.
4. Hermes skills filled in the skills library.
5. All source consolidated and backed up in full on **both** VPS locations.
6. Complete honest breakdown on tervory.com of where we are on launching agents onto missions.
7. All API keys and the secrets folder backed up on **both** VPS locations.

## What this Cloud Agent could actually do

The pod has **no SSH**, no `/srv/tervory`, and **no connected self-hosted workers**. It cannot rsync, cannot copy `/srv/tervory/secrets`, and cannot move closed boxes.

| Item | Status | Where |
| --- | --- | --- |
| 1 Boston Tiger + Base closed boxes | **Not done.** Homes are still split/partial per the 29 Sep VPS note. Harvest left running. | Needs SSH |
| 2 ZA ML / Radix / Tisan skills + memory | **Not done as a move.** They already belong on ZA. No proof the boxes were rearranged. | Needs SSH |
| 3 Cline + DeerFlow in Skills File | **In git.** Seed bodies + catalog. Not on live tervory.com until Worker deploy. Not installed as running workers. | Tisan PR |
| 4 Hermes skills in library | **In git.** `hermes-mission`, `hermes-closed-box`, `hermes-teach-one`. Same deploy gate. | Tisan PR |
| 5 Dual-VPS full source backup | **Not done.** Runbook only. | Needs SSH |
| 6 Honest launch breakdown on tervory.com | **In git, not live.** `/where-we-are` is **404** on production until wrangler deploy. `/app/launch` is owner-gated. | Tisan PR |
| 7 Dual-VPS secrets copy | **Not done.** Secrets were not read, printed, or committed. | Needs SSH |

Tisan PR: https://github.com/zenascapetown-code/tervory-tisan/pull/40
Tisan branch: `cursor/fleet-cleanup-launch-0407`.

## Mission-launch verdict

**Not ready to launch agents onto customer missions.**

Proven on 28 Sep: Tisan, Base, Market Lab, Radix ordinary-file missions. Tisan, Base, Market Lab live Stop + same-session resume. Tiger baseline ordinary-file correction. Encrypted private-learning canary. National DB write off.

Not proven: Tiger owner-UI ordinary-file workflow; Tiger live Stop/resume; public self-serve launch; finished closed-box homes; Cline/DeerFlow as running workers.

Open harvest item from the VPS note: Boston batch `base-search-4b5bc126` failed `EXTRACTION_FAILED` at 0 processed while Idaho’s unit stayed active. Do not reseal Utah. Do not stop the run.

## Hard locks still in force

- Do not signal Tiger.
- Do not take Boston `tervory-base-search.service` away from Idaho.
- Do not reseal Utah.
- Do not write the national database.
- Do not start a ZA Tiger mission-tank.
- Do not commit secrets.
