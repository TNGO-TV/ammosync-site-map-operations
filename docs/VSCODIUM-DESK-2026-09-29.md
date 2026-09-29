# VSCodium desk — sorted 29 September 2026

Both boxes already accepted a VSCodium Remote-SSH connection (`.vscodium-server` on Boston and ZA). That is the door. It is **not** yet the house: no host extensions, no `/srv` workspace storage.

Bottom-left must read `SSH: za` or `SSH: boston`. Then open a folder that starts with `/srv/`.

## What is already true

| Box | Remote server | Host extensions | Opened `/srv` folder |
| --- | --- | --- | --- |
| Boston | `.vscodium-server` present | none | not recorded |
| ZA | `.vscodium-server` present | none | not recorded |

Cline CLI is on ZA (`/srv/tervory/tools/cline` 3.0.65) via `/srv/tervory/workspaces/radix/bin/cline-tisan`. The Cline **extension** is not installed on the SSH host. Install it **on SSH: za**, not “Install Local”. Skip ClinePass.

## Laptop (interface only)

Allowed on the laptop: the VSCodium app, your SSH private key, `~/.ssh/config`, Open Remote SSH (`jeanp413.open-remote-ssh`).

Copy `ops/laptop/ssh-config.example` into `~/.ssh/config`. Put **your** key path in `IdentityFile`. Do not paste Tank keys. Do not `git clone` Tervory onto the laptop.

ZA already has laptop pubkeys (`ammosync-new-laptop`, `ammosync-laptop-terminal-20260920`). Direct `Host za` should work. If it fails, use `Host za-hop` (ProxyJump Boston + hop key).

## Open this, not home

| Work | Connect | File → Open Folder / workspace |
| --- | --- | --- |
| Tisan / Cline / site git that is Tisan’s home | **za** | `/srv/tervory/workspaces/tisan` or workspace `za-tisan.code-workspace` |
| Skala add / show / Teach | **za** | `/srv/tervory/skala` — then Teach **one** named box. Do not open Cline here. |
| Market Lab / DeerFlow | **za** | `/srv/tervory/workspaces/market-lab` |
| Operator map (this desk) | **za** | `/srv/tervory/runtime/operator-desk` |
| Base / Tiger **look** | **boston** | Do not open the harvest unit. Do not signal Tiger. |

Wrong: File → Open Folder on the laptop, then clone.
Wrong: Explorer showing `/home/ammosync` while you think you are in Tisan.
Right: `SSH: za` + path `/srv/tervory/workspaces/tisan`. Git branch is `cursor/slim-app-0407`. If the status bar still says `mc-notes-2026-09-21`, **Developer: Reload Window**.

On the box: `tervory desk` prints this map. `tervory desk check` refuses `hermes/data` and prints the Tisan git branch when the folder is present.

Workspaces live at `/srv/tervory/runtime/operator-desk/` (git: `ops/za/operator-desk/`). Tisan workspace hides `hermes/data` from the editor.

## Cline on ZA

In the **remote** terminal (not a laptop terminal):

```
/srv/tervory/workspaces/radix/bin/cline-tisan
```

If you want the Cline panel: Extensions, switch to **SSH: za**, install Cline there. DeepSeek is Tank’s key. Empty wallet is not a laptop-files problem.

Opening Boston and ZA as two Remote-SSH windows is fine. One Cline workspace that mixes faces is not.
