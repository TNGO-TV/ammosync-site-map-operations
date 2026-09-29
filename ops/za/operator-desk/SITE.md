# VSCodium → tervory.com (ZA)

The laptop is the window. The site git already lives on ZA.

Live Worker is Cloudflare `tervory-site` version `a86f2cd4-cd63-487c-a1b1-dd73886e3224` from this GitHub Tisan `cursor/slim-app-0407` (`8be13c9`). `tervory deploy tisan` still dies. Do **not** wrangler-deploy from the archived `mc-notes` tree.

## On the laptop (once)

`~/.ssh/config` must name the box the same way the Remote-SSH picker does. Your window already used `ammosync-za`. Copy `ssh-config.example` and keep **your** key path:

```
Host za ammosync-za
  HostName 41.222.36.225
  User ammosync
  IdentityFile ~/.ssh/YOUR_LAPTOP_KEY
  IdentitiesOnly yes
  ServerAliveInterval 30
```

No Tervory clone on the laptop. No Tank keys in that file.

## Open the site

1. VSCodium → Remote-SSH → **ammosync-za** (or **za**). Bottom-left must read `SSH: ammosync-za` or `SSH: za`.
2. **File → Open Workspace from File…**
3. Pick `/srv/tervory/runtime/operator-desk/za-site.code-workspace`
4. Explorer shows **tervory.com**. Status bar git: `cursor/slim-app-0407`.
5. Terminal (Ctrl+`) is already `/srv/tervory/workspaces/tisan`.

Wrong: File → Open Folder `/home/ammosync`.
Wrong: Quick Open of `cline-tisan` (that is a file, not the site).
Wrong: a laptop folder, then git clone.

Hermes learning is hidden. Do not open `hermes/data`.

## Shell

Remote terminal, not PowerShell on the laptop:

```
pwd
git status -sb
/srv/tervory/workspaces/radix/bin/cline-tisan
```

Cline stays in this Tisan tree. Skip ClinePass.

`tervory desk site` reprints this map. `tervory deploy tisan` still dies.
