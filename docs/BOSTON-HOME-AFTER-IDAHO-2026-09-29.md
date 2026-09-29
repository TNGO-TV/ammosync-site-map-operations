# Boston is Base home — standing order 29 September 2026

Owner order. Follow it.

Geography is not a suggestion. Boston is home of **Base**, **Tiger**, **Shot Bonus**, **AmmoSync**, **TNGo**. ZA is home of **Market Lab**, **Radix**, **Tisan**, **Custom Nation**, **LOKD**. If a Base file had to exist for harvest, that file belongs on **Boston**. Running Base harvest on ZA was a rule break.

## After Idaho

Idaho may finish on ZA (PID 1521435, leftover was still open when this note was written). When leftover unique keys hit 0:

1. Park, CLEAN, remainder-board columns — same as the 19 states. No data-centre upload. `nationalDbWrite` false.
2. **Do not start the next state on ZA.** `base-owned-first` now refuses `--start-next` after ID.
3. Move the **entire owned-first box** to Boston: engine `owned-first.mjs` + CLEAN, ATF CSVs, `base-owned-first` CLI, this state’s parked checkpoint, and prove a start/status cycle there.
4. Later states run on Boston. Utah stays sealed. Arizona stays sealed.

Do not restart Boston `tervory-base-search.service` (the looping `base-with-local-state` ladder). That unit stays stopped.

## Venture sites (public vs house)

Public HTML is Cloudflare, not a VPS nginx. Boston nginx is inactive. `docs/VPS.md`: do not point AmmoSync.com at a VPS.

| Site | Public origin | Working home |
| --- | --- | --- |
| `ammosync.com` | Cloudflare Worker `ammosync-site-staging` (edge). Not Boston VPS. | Site git trees still on ZA (`/srv/ammosync/workspaces/ammosync-site*`). **Not moved to Boston.** |
| `shotbonus.com` | Cloudflare Worker `shot-bonus`. | **Boston** since 2026-09-27. Worktree `/srv/ammosync/workspaces/shot-bonus-main-deploy-boston-20260926`. ZA is backup/rollback only. |

AmmoSync *engines* (harvest) belong on Boston. The public shop stays on the Worker.

## Tervory.com milestone (this run’s goal)

Owner seat is `https://tervory.com/app` in the browser: speak English as if you are on the box, and add code there.

What stands today:

| Piece | State |
| --- | --- |
| Public site + owner Google sign-in | Live Worker `tervory-site` `a86f2cd4` |
| Signed-in `/app` | Scoreboard (standing truth). Not an editor. |
| English | Mission composer exists on recovered desks (AmmoSync / Tiger). Exact `/app` no longer has it. Turns save pending. They do not edit files. |
| Add code in the browser | **Not built.** No Monaco, no code-server, no file tree on tervory.com. |
| Add code today | Laptop **VSCodium Remote-SSH** into `/srv/…` on the named box. Cline is ZA Tisan SSH only. |

The laptop path is glass, not the milestone. The milestone is the same work through the browser on tervory.com.
