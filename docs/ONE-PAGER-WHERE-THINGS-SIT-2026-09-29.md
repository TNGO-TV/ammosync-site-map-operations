# One-pager — where each Tervory component sits

29 September 2026 23:00Z hard save. The laptop holds the window and the SSH key. Everything else sits on a VPS or on Cloudflare.

| Component | Sits | Does | Does not |
| --- | --- | --- | --- |
| **Laptop / VSCodium** | Your machine | Remote-SSH glass | Hold source, Hermes, Tank, Cline sessions |
| **tervory.com** | Cloudflare Worker `tervory-site` `c1bfa388` | Google login, `/app` control room, instruct queue, Upload+Go, Skala Teach | SSH the boxes; invent online status; crawl |
| **Tisan** | ZA `/srv/tervory/workspaces/tisan` + `hermes-tisan` | Build the site; answer instruct; Cline-tisan | Harvest; Tiger; ML memory |
| **Instruct puller** | ZA user systemd | Poll KV inbox; `docker exec` running faces | Start exited Hermes; signal Tiger |
| **ZA bash PTY** | ZA `127.0.0.1:8780` via `tervory-api.ammosync.co.za` | Real shell for `/app` when box=za | Accept browser `Origin` on the Caddy edge |
| **Boston bash PTY** | Boston `127.0.0.1:8780` | Real Base cwd | Reach the Worker (no HTTPS edge yet) |
| **Base** | Boston `/srv/ammosync/workspaces/tervory-engine` | Owned-first / remainder board | Looping `tervory-base-search.service`; national DB write |
| **Tiger** | Boston home; ZA `hermes-tiger` already Up | Price/mission work when **you** run it | Accept instruct from the desk (`tiger_locked`) |
| **Market Lab** | ZA `/srv/tervory/workspaces/market-lab` | Perplexity research; Upload+Go; DeerFlow | Crawl; write national DB; take Tisan jobs |
| **Drive ingest** | ZA pin `38bd815` | Existing collector | Be overlaid or used as Tisan git |
| **Radix** | ZA `/srv/tervory/workspaces/radix` | `tervory` CLI; computers ledger | Spawn African/Euro; host the public site |
| **Skala** | R2 `SKALA` + ZA `/srv/tervory/skala` | Method store | Auto-sync onto all five faces |
| **Tank** | ZA `/srv/tervory/secrets` + catalogs | Seats / failover | AUTO rotation; Market Lab non-Perplexity |
| **Remainder board** | ZA JSON + R2 + job-snapshot | National picture | Postgres; `nationalDbWrite` |
| **AmmoSync data** | Boston / AmmoSync Site | FFL/price records | Live in Tisan skills |
| **Shot Bonus** | Boston worktrees | US deploy home | Treat ZA as live home |
| **Custom Nation** | ZA + CF Worker | Case-study shop | Flip Coming Soon from this note |
| **Hard-save trees** | Both boxes under `/srv/tervory/backups/hard-save-2026-09-29-23-*` | Dual copy of source + secrets | Include unreadable closed `hermes/data` dirs |

**Open a box**

- Site / Tisan / Skala / ML / Radix → SSH **ZA**, folder `/srv/tervory/workspaces/tisan` or the row above.
- Base / Tiger look → SSH **Boston**, `/srv/ammosync/workspaces/tervory-engine` or Tiger tree. Do not start harvest. Do not signal Tiger.

**Customer-facing today:** Google sign-in → `https://tervory.com/app`. That is the owner desk. Public launch for FFL dealers is planned April 2027, not this freeze.
