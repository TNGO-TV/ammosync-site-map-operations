# Operator desk files (ZA)

Installs to `/srv/tervory/runtime/operator-desk`.

In VSCodium (`SSH: za` or `SSH: ammosync-za`): **File → Open Workspace from File…** then pick the workspace. Do not Open Folder `/home/ammosync`.

- `za-site.code-workspace` — **tervory.com**. Tisan git. Hides `hermes/` and `training/`. Terminal cwd is the site. Start here.
- `za-tisan.code-workspace` — Tisan / Cline. Hides `hermes/data`.
- `za-skala.code-workspace` — Skala methods only. No Cline.
- `za-market-lab.code-workspace` — Market Lab / DeerFlow only. No Cline.

`SITE.md` is the click path. Do not add a multi-root workspace that mixes faces.

Tisan git on that folder is `cursor/web-cli-0407` (`6c3e8db`). If VSCodium still shows `mc-notes-2026-09-21`, reload the window. Live Worker is already this checkout. Do not wrangler-deploy from the archived `mc-notes` tree. Website CLI is also https://tervory.com/app.
