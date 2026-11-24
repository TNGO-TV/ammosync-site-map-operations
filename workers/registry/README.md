# ammosync-registry

Read-only ATF FFL registry for the dealer map (Task 15). Worker `ammosync-registry` on `registry.ammosync.com`, D1 `ammosync-registry`.

- Only `GET /v1/registry?state=XX&q=&limit<=100`, Bearer `REGISTRY_API_TOKEN` (SHA-256 + timingSafeEqual). 404/405 otherwise. No CORS, `no-store`.
- `REGISTRY_RL` allows 60 requests per 60 seconds per `cf-connecting-ip`, checked before the token, so unauthenticated calls count. Over the limit: 429 `{message:"Too many requests."}` and `retry-after: 60`.
- Response `{records:[{licenseId, licenseNumber, licenseName, businessName, premiseStreet, premiseCity, premiseState, website}], snapshot:{sourcePeriod, recordCount}}`; `recordCount` is the state total. `q` matches license name, business name, premise street, city, and license number.
- Never returns ZIP, phone, mailing address or expiry. `premise_zip` stays in D1 but is not selected. `premise_street` is returned as `premiseStreet`.
- `licenseId` = `tervory_lic_` + regn dist cnty type seqn (matches `lib/dealer-map/pilot.ts`).
- Data: Sep 2026 ATF batches exported read-only from Boston `tervory.base.records` with `scripts/export-boston.sql`, loaded by `scripts/build-load.mjs`.
- Tests: `npm test` (Node 22).
