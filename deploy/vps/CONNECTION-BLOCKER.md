# Site-to-VPS HTTPS prerequisite

`41.222.36.225` in this note is the ZA Tervory box. It is not the AmmoSync product deploy. See [`docs/COMPANY.md`](../../docs/COMPANY.md).

Latest owner authorization permits a NEW dedicated authenticated backend DNS/HTTPS
connection. Existing website records, AmmoSync.com and audience settings must
remain unchanged. The current concrete next action is the prepared
`backend-https/HOSTING-ADMIN-ACTION.md`; it supersedes the earlier requirement below
to supply an already-existing connection. Authoritative DNS is Domains.co.za and
no provider account/API access is configured. The VPS account also lacks sudo.
Private Caddy installation and authenticated loopback TLS/reload checks have now
passed, but no DNS mutation, public listener or production cutover has occurred.

## Earlier IP-only assessment

The DNS-free IP-certificate approach does not satisfy the existing Sites bridge.
Cloudflare Workers' current primary documentation says Worker `fetch()`
subrequests cannot target an IP address directly; a DNS hostname is required:
https://developers.cloudflare.com/workers/platform/known-issues/#fetch-to-ip-addresses

Let’s Encrypt does issue publicly trusted IP certificates using the shortlived
profile, but that TLS capability does not remove the Worker transport restriction:
https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability.html

The exact missing item is a Sites-compatible authenticated HTTPS origin routed
to this VPS, or an available Sites private-network/tunnel binding that reaches
the loopback engine. Its hostname/routing and access must already be approved
and supplied without changing the user's prohibited DNS/public-access settings.
The migration coordinator can then bind the bridge and run real connectivity
checks before reconciling final cloud writes and choosing one writer.

The VPS account's inability to bind ports below 1024 is secondary: granting a
binary CAP_NET_BIND_SERVICE or installing an IP-address reverse proxy alone
would not supply the missing Sites-compatible route. No runnable administrator
action is provided because it would not resolve the current blocker.

A bounded reverse lookup of 41.222.36.225 returned dev.ammosync.co.za, with no
separate provider-assigned alias. A forward lookup using the local resolver was
overridden to 127.0.0.1 by local host configuration. One public Cloudflare DNS
query confirmed dev.ammosync.co.za is a CNAME to ammosync.co.za, whose A records
are 172.66.3.26 and 162.159.143.30. It does not directly resolve to 41.222.36.225.
This establishes no existing alternate provider hostname for a VPS origin.
No DNS records were changed by either read-only query.

No Caddy package was downloaded, extracted or installed. No Caddy configuration,
user unit, capability, public listener, DNS record or firewall rule was created.
The initial checksum-download attempt failed sandbox DNS resolution; it was not
retried after this approach was cancelled. The proposed Caddy toolchain directory
does not exist. This note is the only file produced by this bounded follow-up.
