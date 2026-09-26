# One hosting-administrator handoff: dedicated Tervory HTTPS backend

`41.222.36.225` is the ZA Tervory box. It is not the AmmoSync product deploy. See [`docs/COMPANY.md`](../../../docs/COMPANY.md).

The owner has explicitly authorized a NEW authenticated backend DNS/HTTPS route.
Existing AmmoSync website DNS, AmmoSync.com, audience settings and writers must
remain unchanged. This request does not authorize any database migration or
worker activation by the hosting administrator.

Please provision this prepared backend connection, then return the result to the
existing migration task. The task will verify the actual website-to-VPS path
before any final cloud delta or writer cutover.

## DNS — inspect first, add only the dedicated backend record

The authoritative nameservers for `ammosync.co.za` are `ns1.tld-ns.net`,
`ns2.tld-ns.com`, `ns3.tld-ns.net` and `ns4.tld-ns.com` (Domains.co.za).
Current public queries for `tervory-api.ammosync.co.za` return a CNAME through
`ammosync.co.za`, just like several other labels. That may be a wildcard answer;
the public response cannot establish whether an explicit record exists.

In the authoritative provider's existing zone editor, inspect the exact label
`tervory-api` first. If it is unused and the answer comes from a wildcard, add:

| Type | Name | Value | TTL |
| --- | --- | --- | --- |
| A | `tervory-api.ammosync.co.za` | `41.222.36.225` | 300 seconds |

If the same dedicated A record already exists, reuse it. If an explicit conflicting
record exists, do not overwrite it; report that conflict so a new unused backend
label can be selected. Do not change the apex, `www`, wildcard, `dev`, nameservers,
MX, website CNAMEs, existing website routing, or any AmmoSync.com record. Do not
replace the whole zone through a bulk API call.

## HTTPS — run the prepared, reviewed installer in the existing VPS root console

After the new backend A record resolves, run:

```sh
python3 /srv/ammosync/runtime/migration-20260908/backend-https/root-install-https.py
```

This task's `ammosync` account has no sudo permission. Please use the existing
administrator console; do not grant general sudo or establish another SSH setup.
The script first checks its pinned binary/config/unit hashes, the exact DNS
answer, hostname and unused ports 80/443. It refuses conflicting files/listeners.
It copies the verified Caddy binary to root-owned
`/usr/local/libexec/ammosync-caddy`, grants only `cap_net_bind_service=ep`, and starts
one `ammosync` user service. It does not edit DNS, firewall rules, cloud settings,
engine credentials, databases, writer gates or any existing service.

The endpoint will be `https://tervory-api.ammosync.co.za`. Caddy obtains and renews
its public certificate automatically using TLS-ALPN validation on TCP 443.
HTTP challenges and automatic HTTP redirects are disabled; port 80 is not needed.
The existing VPS firewall defaults to denying incoming traffic. The narrowly
scoped administrator rule is `ufw allow 443/tcp`; retain its SSH rule and default
policy. If the provider firewall also blocks 443, report that exact missing rule.
API requests forward only to the
real authenticated standby engine at `127.0.0.1:8808`. Anonymous API access returns
401, browser Origin requests return 403, and unrelated paths return 404. No
unauthenticated engine is published. The standby engine continues to reject writes.

The private certificate state and Unix admin socket stay under
`/srv/ammosync/runtime/migration-20260908/backend-https`; no management API is public.

## Return to the migration task

Return confirmation of the single new A record and installer result. Do not send
passwords or tokens. The task has an expiring-credential Site probe implemented to
verify anonymous 401 and authenticated health 200 from the actual Site runtime.
Only after that succeeds will it perform the final fresh cloud delta, adoption
into a new candidate, and controlled single-writer handoff.

If installation must be rolled back before cutover, stop/disable
`ammosync-tervory-https.service` in the ammosync user manager and remove the binary's
capability as root with `setcap -r /usr/local/libexec/ammosync-caddy`. This removes
only the new backend listener. Preserve all engine data and leave cloud authority
unchanged. Remove only the newly created backend A record if its removal is needed;
retain the original zone records and wildcard.

## Verification already completed

Caddy 2.11.4 was downloaded privately and hash-verified. A temporary loopback-only
TLS certificate was used to test the actual real engine through Caddy: certificate
verification, unauthenticated 401, authenticated 200/STANDBY, fenced write 503,
Origin 403, unrelated route 404, and successful reload. That listener is stopped.
This does not claim a public certificate or website connectivity has been verified.
The real-source processing, crash recovery, duplicate detection and isolated
rollback have already passed and must not be repeated as preservation/setup work.
