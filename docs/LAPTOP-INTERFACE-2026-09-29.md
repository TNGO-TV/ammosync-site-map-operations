# Laptop is the interface — 29 September 2026

The laptop is glass. It draws the window. It does not hold the house.

**Everything you edit, run, teach, or remember lives on the VPS you opened.** Not in a folder on the Mac/PC. Not in a local git clone. Not in a local Cline chat.

## Where work sits

| If you are doing | Open this VPS | Open this folder on that box |
| --- | --- | --- |
| Tisan / Cline / site git that is Tisan’s home | **ZA** | `/srv/tervory/workspaces/tisan` |
| Skala methods (add / show / Teach) | **ZA** | `/srv/tervory/skala` — then Teach onto **one** named box |
| Market Lab (DeerFlow) | **ZA** | `/srv/tervory/workspaces/market-lab` — DeerFlow lives in that tree only |
| Base / Tiger look | **Boston** | that face’s tree only. Do not drive Idaho harvest. Do not signal Tiger. |

Isolation does not change: **Skala → Teach → one named box.** Opening both VPS as Remote SSH is fine. Opening both as one mixed Cline workspace is not.

## What may stay on the laptop

That is the door, not the files:

- The **VSCodium** app
- Your **SSH private key** and `~/.ssh/config` (host names `boston` / `ammosync-boston` and `za` / `ammosync-za`)
- The **Open Remote SSH** extension (`jeanp413.open-remote-ssh`) so the window can attach

No Tervory source. No Hermes `data/`. No Tank keys. No Cline sessions. No Skala methods.

## How the window must look

Bottom-left of VSCodium must say you are on SSH (`SSH: boston` or `SSH: za`), not a local path like `/Users/…` or `C:\…`.

Then **File → Open Workspace from File…** and pick `/srv/tervory/runtime/operator-desk/za-site.code-workspace` (tervory.com). Or Open Folder a path that starts with `/srv/…` on that box.

Sorted 29 Sep 2026: both boxes already have `.vscodium-server`. Next is open `/srv/…` and install Cline **on SSH: za**. Detail: `docs/VSCODIUM-DESK-2026-09-29.md`. Live map on the box: `tervory desk`.

Wrong: File → Open Folder on the laptop, then `git clone` Tervory there.
Right: Remote-SSH `ammosync-za`, then workspace `za-site.code-workspace` (`/srv/tervory/workspaces/tisan` on the disk).

If a local Tervory clone already exists on the laptop, close it and delete that folder. The copy on the VPS is the store.

## Cline

Do not run Cline as a laptop app that writes under your home directory.

On **ZA**, in the remote VSCodium terminal:

```
/srv/tervory/workspaces/radix/bin/cline-tisan
```

That wrapper already pins:

- cwd `/srv/tervory/workspaces/tisan`
- config/data `/srv/tervory/runtime/cline-tisan` (mode 700)
- DeepSeek from Tank
- refuse `hermes/data` and other faces

If you install the Cline **extension**, install it **on the SSH host** (ZA), not “Install Local”. Skip https://app.cline.bot / ClinePass.

DeepSeek can show connected and still refuse a turn until the wallet has credit. That is not a laptop-files problem.

## DeerFlow

When that go comes: clone and run on **ZA**, Market Lab only. Never `git clone` DeerFlow onto the laptop.

Live path (this pass): `/srv/tervory/workspaces/market-lab/deer-flow`. Runtime `/srv/tervory/runtime/deerflow-market-lab`. Wrapper `/srv/tervory/workspaces/radix/bin/deerflow-market-lab`. Perplexity from Tank. AUTO off; next model on the list if the selected seat has no funds or does not connect.

## Live site

`tervory.com` is Cloudflare Worker `tervory-site` (version `a86f2cd4-cd63-487c-a1b1-dd73886e3224`). Edit from GitHub `zenascapetown-code/tervory-tisan` while you are SSH’d at ZA `/srv/tervory/workspaces/tisan` (`cursor/slim-app-0407`) — not from a laptop clone. Do not wrangler-deploy from the archived `mc-notes` tree. Detail: `docs/SITE-DEPLOY-2026-09-29.md`.

Owner portal map: `docs/TERVORY-OWNER-PORTAL-2026-09-29.md`.
