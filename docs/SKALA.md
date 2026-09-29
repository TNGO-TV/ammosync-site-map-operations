# Skala

This is the name of the host method store. It is **not** called the Skills Library, the Skills File, or the host library.

A **skill** is still a `SKILL.md` method. **Skala** is the place those methods live before Teach.

## Isolation

**Skala → Teach → one named box.**

A copy lands in that box (`hermes/data/skills/…`). The other faces never see it. A later Teach of the same method onto another box is a new copy, not a sync.

## Where it sits

| Surface | Name |
| --- | --- |
| ZA host (canonical) | `/srv/tervory/skala` |
| Boston host | `/srv/tervory/skala` (same name; Boston copy of methods) |
| Operator CLI | `skala` (`/srv/tervory/workspaces/radix/bin/skala`). Old `skills` command prints the new name and execs `skala`. |
| CLI config | `skalaRoot` (old key `skillsRoot` still accepted, same directory) |
| Teach revision on a box | `hermes/data/skala/<id>/<sha>/SKILL.md` |
| Live skill on a box | `hermes/data/skills/<id>/SKILL.md` (the taught copy, not Skala) |
| Mission Control desk | `/app/skala` (`/app/skills` stays an alias) |
| Mission Control nav | Live HTML is rewritten to **Skala**. Recovered `owner-ui.ts` source still says Skills until that 269KB file is replaced in git. |
| R2 binding | `SKALA` (same bucket as the existing `SKILLS_LIBRARY` binding until Cloudflare rename) |

`/srv/tervory/library` is the ops notes dump. It is **not** Skala.

## Not this note

Product development for Skala waits. This pass is the name and the pathways only.
