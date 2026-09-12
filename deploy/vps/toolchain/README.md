# Private VPS runtime dependencies

Node 24.19.0 and Google Cloud CLI 583.0.0 are installed privately under
`/srv/ammosync/runtime/migration-20260908/toolchain`. No system Node, shell profile,
engine source, preserved database or evidence was changed by this installer.
No authentication, engine service, Drive discovery or ingestion was started.

The Node archive matched the pinned SHA256 from its official SHASUMS256 file.
The Google archive linked by the official installation page matched the published
SHA256. The versioned Google URL has different compressed bytes and was refused;
only the exact matching official-page package was extracted. The reproducible
installer pins its SHA256 and verifies embedded version 583.0.0, so a future
moving-download update will fail verification.

The actual Market Lab offline preflight passed with Node 24: PDF runtime and web
pricing reader are available. Node SQLite is 3.53.3. This does not verify Google
authorization or live folder access.

## One owner action

Run this command as `ammosync` in the existing VPS terminal, follow the browser
authorization URL, and return the authorization code to that terminal:

```sh
sh /srv/ammosync/runtime/migration-20260908/toolchain/authenticate-market-lab-owner.sh
```

This invokes the installed CLI with private `CLOUDSDK_CONFIG` and requests
renewable impersonated Application Default Credentials for the existing
`ammosync-market-lab-reader@project-5c062aed-a412-45a8-b8c.iam.gserviceaccount.com`.
Use the Google identity already permitted to impersonate that reader. The login
does not request a Drive OAuth scope. The engine's existing adapter subsequently
mints short-lived tokens scoped to `drive.readonly`; it does not use owner Drive
credentials directly. No collector starts as part of login. Do not paste the
authorization code, tokens or credential file into the task.

After authentication, the migration task still must verify the pinned identity,
approved folder topology and controlled live acceptance before enabling the
Market Lab collector. Tiger provider readiness is independent of these tools.

Official sources:
- https://nodejs.org/dist/v24.19.0/SHASUMS256.txt
- https://docs.cloud.google.com/sdk/docs/install-sdk
- https://docs.cloud.google.com/sdk/gcloud/reference/auth/application-default/login
