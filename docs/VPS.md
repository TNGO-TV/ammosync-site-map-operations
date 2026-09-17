# VPS vs Worker

AmmoSync.com stays on the Cloudflare Worker. Do not move the public site onto the VPS.

The VPS is for engines that do not belong on the edge:

1. Tervory harvest — monthly ATF file, state-by-state website / phone / email enrichment
2. Later POS / distributor API connectors
3. A private git clone as a second copy of this repo

This connector cannot SSH your box. To put AmmoSync *engines* on the VPS:

1. Create a deploy key on the VPS (`ssh-keygen -t ed25519`)
2. Add that public key to GitHub as a read-only deploy key on this repo
3. `git clone git@github.com:zenascapetown-code/ammosync-site-map-operations.git`
4. Do not point the domain at the VPS. Worker remains origin.

Do not start harvest until he names harvest.
