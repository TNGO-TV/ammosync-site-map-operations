# VPS vs Worker

AmmoSync.com stays on the Cloudflare Worker. Do not move the public site onto a VPS. Do not rename the live Worker `ammosync-site-staging`.

Company and compute home: [`COMPANY.md`](COMPANY.md).

- AmmoSync compute home: US Hostinger `ammosync-us-boston` (`2.25.250.28`), paths `/srv/ammosync/`. Foundation only.
- Tervory stays on the ZA VPS. That box is not AmmoSync HQ. Tervory does not own AmmoSync.
- TNGo (including Shot Bonus) and Africa Ops (Custom Nation, Lokd) are separate labels.

Work that does not belong on the edge:

1. Tervory harvest — monthly ATF file, state-by-state website / phone / email enrichment — stays on the ZA VPS
2. Later POS / distributor API connectors
3. A private git clone of this repo under `/srv/ammosync/` on the US box

This connector cannot SSH the box. To place a private clone on the AmmoSync compute home:

1. Create a deploy key on `ammosync-us-boston` (`ssh-keygen -t ed25519`)
2. Add that public key to GitHub as a read-only deploy key on this repo
3. `git clone git@github.com:zenascapetown-code/ammosync-site-map-operations.git` under `/srv/ammosync/`
4. Do not point the domain at the VPS. Worker remains origin.

Do not start harvest until he names harvest. Do not put the AmmoSync clone on the ZA Tervory box.
