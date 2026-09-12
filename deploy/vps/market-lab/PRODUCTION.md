# Market Lab production service gate

Copy `market-lab-production-collector.mjs`, `market-lab-service-gate.mjs`, and
`market-lab-observer.mjs` together into the reviewed runtime package. The collector
wrapper imports the pinned release's existing `scripts/market-lab-cloud.mjs serve`
in the same process. The real engine retains its collection, transactions,
deduplication, watchdog and lease behavior.

Both services receive `MARKET_LAB_REPO`, `MARKET_LAB_DATA`,
`MARKET_LAB_ACTIVATION_PATH` and `MARKET_LAB_ACTIVATION_SHA256`. Activation is a
private, absolute-path JSON file whose exact bytes match the environment hash:

```json
{
  "schema": "market-lab-production-activation-v1",
  "approved": true,
  "dataDirectory": "/absolute/private/data",
  "releaseDirectory": "/absolute/clean/release",
  "releaseCommit": "40-character-git-commit",
  "configSha256": "sha256-of-JSON-stringified-validated-config",
  "integrationReceipt": {"path": "/absolute/private/adoption.receipt.json", "sha256": "sha256"},
  "credentialRenewalReceipt": {"path": "/absolute/private/renewal.json", "sha256": "sha256"},
  "rollbackReceipt": {"path": "/absolute/private/rollback.json", "sha256": "sha256"}
}
```

The integration receipt must report `MARKET_LAB_COMPLETED_BATCH_ADOPTION_VERIFIED`
and `target` equal to the activated directory. Renewal must report
`REAL_TOKEN_EXPIRY_AND_RENEWAL_VERIFIED`. Rollback must report
`FINAL_MARKET_LAB_ROLLBACK_VERIFIED` and the same `dataDirectory`. The config,
runtime marker and database must share the pinned config digest. Service mode
requires renewable impersonated ADC. Tracked release changes and custom Node,
fixture or adapter overrides refuse startup.

The collector publishes private atomic `collector-process.json`. The observer
checks the live Linux PID, start ticks, boot identity, activation hash, and a
database worker heartbeat from this process's start within the last three
minutes. `/health` measures the observer and readable database; `/ready` also
requires verified live collection and the engine's complete healthy state.
Unsupported files, retained documents and unverified off-host backups remain
visible attention items and keep `/ready` at 503.

Activation is checked at service startup; the observer also checks its hash on
each request. Revocation therefore requires stopping the collector as well as
removing or changing activation. This wrapper does not implement an ongoing
writer fence. Recovery must preserve the latest live ledger and retain the
engine's existing leases; a stale pre-cutover copy is not an automatic rollback.

Run the bounded guard tests on the VPS with:

```sh
node --test deploy/vps/market-lab/market-lab-service-gate.test.mjs
```
