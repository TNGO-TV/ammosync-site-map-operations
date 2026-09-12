# Provider diagnostics milestone — 11 September 2026

Built owner-only page /operations/provider-tests and API /api/operations/provider-tests in the existing AmmoSync Site. The existing private Tervory header links to the page. This milestone is service diagnostics only: no product, price, purchasing or ingestion workflow was added, and no product endpoint was called.

## What the page does

Displays the saved authenticated status response, reported quotas, 17 distributor entries, original capture timestamp, a response fingerprint and four historical connection receipts. Distributor search, history switching, report export and revalidation work. Revalidation examines saved evidence only; it makes no provider call and never renews the evidence timestamp. A newer upstream observation must be acquired once by the appropriate owner and supplied through the same explicit diagnostic contract; this release does not add scheduled polling or a hosted API key.

The provider's successful replacement-key status response is from 15:55:04 UTC. One additional live negative check at 16:31:37 UTC returned HTTP 401 without credentials, as expected. The two old-key 401 results remain history. No catalogue, product, item, update or image request was made in this milestone.

## Validation

- Ten focused parser/evidence checks pass, including zero/missing quota distinctions, invalid calendars, unknown timezone, future timestamps, malformed and duplicate records, output allowlisting, preserved history and authentication outcomes.
- Nine local HTTP cases pass: anonymous and nonowner denial, owner rendering/API, cross-origin denial, revalidation and disabled-owner API denial. Fixtures use the existing authentication model in a local preview database; no hosted account or data was changed. API handler responses carry private, no-store; framework cross-origin rejection occurs before the handler.
- Desktop 1440px and mobile 390px browser checks pass for filtering, tab history, revalidation and page overflow. No runtime error or provider request occurred in these browser checks. Screenshots were visually inspected.
- Final production build and its required 41 Tervory tests pass. Client-output scan found no private snapshot identifiers or credential values.

The visible report has five passing diagnostics and one warning: all 17 upstream feed timestamps omit a timezone. Exact freshness is therefore unknown. Product coverage is explicitly not tested. The reported allowances are observations at capture, not live counters.

## Architecture and boundaries

Source: lib/provider-diagnostics/{contracts.ts,analyze.ts,server.ts,snapshot.json}. The server supplies only selected diagnostic fields; credentials, raw response files and private filesystem paths remain outside the Site. Page and API require the existing owner research guard. The posted revalidation also uses the existing same-origin JSON guard. Existing gateway identity-header trust remains unchanged; deployed gateway stripping was not retested in this local milestone.

Runtime storage and provider credentials are not added to the website. The snapshot is a server-only seed for architecture review, not a completed operational ingestion system. Existing Market Lab contracts and Tiger/Tervory implementation work remain unchanged. No background task was resumed or duplicate worker created.

## Delivery state

Built and tested locally, not saved as a hosted Sites version or deployed. Existing public production remains unchanged. The VPS loopback preview is not offered as a laptop-accessible URL; review screenshots and the source package accompany this milestone. The exact requested route remains protected when it is subsequently released.

## Learning

Preserve provider acquisition time and upstream reported time separately. Validate a shared saved response to avoid repeat API use. A missing timezone is a warning, not permission to assume UTC. Keep expected negative tests distinct from failed valid-authentication attempts.

The first local owner render exposed missing preview authentication tables; only local fixtures were created. The browser harness needed an explicit render wait after switching tabs. Cross-origin rejection happened in the framework before the API's cache headers, so the access test was corrected to evaluate the actual boundary. These are recorded test-environment corrections, not claims of upstream faults or measured token savings.
