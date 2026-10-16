# ammosync-registry

Read-only ATF FFL registry for the dealer map (Task 15). Worker `ammosync-registry` on `registry.ammosync.com`, D1 `ammosync-registry`.

- Only `GET /v1/registry?state=XX&q=&limit<=100`, Bearer `REGISTRY_API_TOKEN` (SHA-256 + timingSafeEqual). 404/405 otherwise. No CORS, `no-store`.
- Response `{records:[{licenseId, licenseNumber, licenseName, businessName, premiseStreet, premiseCity, premiseState, premiseZip, website}], snapshot:{sourcePeriod, recordCount}}`; `recordCount` is the state total.
- Never returns phone, mailing address or expiry. Premise street goes only to `ammosync-site`, whose `projectLocation` drops it.
- `licenseId` = `tervory_lic_` + regn dist cnty type seqn (matches `lib/dealer-map/pilot.ts`).
- Data: Sep 2026 ATF batches exported read-only from Boston `tervory.base.records` with `scripts/export-boston.sql`, loaded by `scripts/build-load.mjs`.
- Tests: `npm test` (Node 22).
