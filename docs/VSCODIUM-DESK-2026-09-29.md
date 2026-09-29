# VSCodium desk — sorted 29 September 2026

Both boxes already accepted a VSCodium Remote-SSH connection (`.vscodium-server` on Boston and ZA). Cline is installed on **SSH: za** (`saoudrizwan.claude-dev` 4.1.21). Tisan git is `cursor/slim-app-0407`.

Bottom-left must read `SSH: za` / `SSH: ammosync-za` or `SSH: boston` / `SSH: ammosync-boston`. Then open a `/srv/…` workspace. The site is not `/home/ammosync`.

## Laptop (interface only)

Allowed on the laptop: the VSCodium app, your SSH private key, `~/.ssh/config`, Open Remote SSH (`jeanp413.open-remote-ssh`).

Copy `ops/laptop/ssh-config.example` into `~/.ssh/config`. Host names `za` and `ammosync-za` are the same ZA box (your picker already used `ammosync-za`). Put **your** key path in `IdentityFile`. Do not paste Tank keys. Do not `git clone` Tervory onto the laptop.

ZA already has laptop pubkeys (`ammosync-new-laptop`, `ammosync-laptop-terminal-20260920`). Direct `Host za` / `ammosync-za` should work. If it fails, use `Host za-hop` (ProxyJump Boston + hop key).

## Open the site

1. Remote-SSH → **ammosync-za**.
2. **File → Open Workspace from File…** → `/srv/tervory/runtime/operator-desk/za-site.code-workspace`
3. Explorer: **tervory.com**. Git: `cursor/slim-app-0407`. Terminal cwd is that folder.

Wrong: File → Open Folder on the laptop, then clone.
Wrong: Explorer showing `/home/ammosync`.
Wrong: Quick Open of `cline-tisan` (a file, not the site).
Right: `SSH: ammosync-za` + workspace `za-site.code-workspace`.

Hermes is hidden. Live Worker `tervory-site` is this Tisan checkout (`docs/SITE-DEPLOY-2026-09-29.md`). Do not wrangler-deploy from archived `mc-notes`.

On the box: `tervory desk site`. `tervory desk check` refuses `hermes/data` and prints the Tisan git branch.

Workspaces live at `/srv/tervory/runtime/operator-desk/` (git: `ops/za/operator-desk/`).

## Other `/srv` folders

| Work | Connect | File → Open Folder / workspace |
| --- | --- | --- |
| Site / Tisan / Cline | **za** | `za-site.code-workspace` or `/srv/tervory/workspaces/tisan` |
| Skala add / show / Teach | **za** | `/srv/tervory/skala` — Teach **one** named box. No Cline here. |
| Market Lab / DeerFlow | **za** | `/srv/tervory/workspaces/market-lab` |
| Operator map | **za** | `/srv/tervory/runtime/operator-desk` |
| Base / Tiger **look** | **boston** | Do not open the harvest unit. Do not signal Tiger. |

## Cline on ZA

In the **remote** terminal (not a laptop terminal):

```
/srv/tervory/workspaces/radix/bin/cline-tisan
```

Cline extension is already on SSH: za. Skip ClinePass. DeepSeek is Tank’s key.

Opening Boston and ZA as two Remote-SSH windows is fine. One Cline workspace that mixes faces is not.
