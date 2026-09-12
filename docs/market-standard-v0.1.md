# AmmoSync Arizona Market Standard v0.1

**Status:** Private shadow draft. Not approved for customer publication, executable pricing or commercial ranking.

## Scope and price basis

The first series covers lawful United States consumer ammunition offers delivered to the fixed Arizona reference destination, ZIP 85004. The destination ZIP is mandatory persisted evidence on every normalised offer; an AZ-only value is not sufficient. Version 0.1 uses the explicit basis `US_AZ_DELIVERED_BEFORE_TAX_V1`: product price plus mandatory shipping, hazmat and handling charges, less only universally available discounts, divided by the exact rounds in the compared basket. Tax is not represented by the present ingestion schema, so the engine must say **delivered before tax** and must abstain when the compared offers do not share that basis.

Retail, wholesale/government, shipped, pickup, factory-new, remanufactured, exact and comparable series remain separate. Private-party, auction, out-of-stock, backorder, preorder, membership-only, conditional promotion, used, unidentified reload, reversed, fraudulent, unlawful and rights-prohibited evidence is excluded from pricing badges.

## Identity and comparability

An exact match requires the same approved GTIN or the same human-approved manufacturer SKU and pack. A comparable class may cross brands only after a human Operations reviewer verifies cartridge/calibre, projectile construction and purpose, bullet weight, case material, pressure/load designation and new/remanufactured condition. Unknown specifications fail closed. Shotshell comparisons additionally require gauge, shell length, shot material and size, load weight and velocity class.

Each comparable class and product-membership decision is an immutable, versioned Operations record with a review evidence hash. A cross-brand assessment must identify one class plus the current approved membership decision for both the selected and alternative products; a caller-supplied boolean or single decision ID is never sufficient. AI may propose a class or identify evidence for review. It cannot approve product identity or comparability.

## Neutral reference

The benchmark lane uses immutable, rights-cleared evidence known by the feature cutoff. It computes an evidence-weighted median and 20th–80th percentile band, groups feeds under common control, caps each independent group’s weight and uses a leave-one-merchant-out reference when assessing that merchant. Evidence gates cover freshness, mandatory-cost completeness, observation count, independent controllers and concentration.

Sponsorship, advertising, affiliate revenue, commission, inventory ownership and commercial relationships are forbidden inputs. Unusual evidence is retained unless a documented identity, availability, duplicate, reversal, fraud, terms, source or rights reason excludes it.

## Anonymous indicators

After the evidence gates pass, the deterministic lane applies these labels:

1. **Better offers available** when at least one fresh, in-stock, quantity-sufficient, executable AmmoSync offer on the same basket and destination is materially cheaper. A market observation may shape the reference but can never create this call to action.
2. **Great opportunity** when no better executable AmmoSync alternative exists and the selected offer is materially below the supported market range.
3. **Above current range** when the selected offer is materially above the supported market range.
4. **Within market price** for other adequately supported offers.
5. **Limited market data** whenever identity, availability, freshness, concentration, price-basis or evidence gates fail.

Draft thresholds live in code as a versioned policy and remain provisional until the methodology is approved. Public output must never expose a dealer, wholesaler, private seller, source URL or contributor-level volume. The product identity of an executable alternative may be shown only after the customer chooses to view that offer; brand never affects rank.

## Distributor connector contract

Each distributor integration is a replaceable adapter that supplies one raw response and one parser to the existing ingestion executor. The executor reserves the request, rechecks effective source rights and the final URL, stores immutable raw evidence before parsing, normalises exact packs and mandatory charges, quarantines suspicious content and advances a durable checkpoint. A connector cannot write directly to observations, feature snapshots, predictions, customer prices, quotes, inventory or money.

The code-owned registry starts empty and execution disabled. A connector may be added only after contract and permitted-use review, sandbox credentials stored as deployment secrets, approved source and effective rights records, parser fixtures, rate-limit and redirect tests, exact-SKU certification, raw-evidence replay, monitoring and a human certification record. Permission to ingest does not imply permission to train or evaluate a model; those uses require their own effective grants.

## Research-folder intake

A later intake connector may watch an owner-selected Google Drive folder for price lists, SKU/catalog files, distributor notices, shipping or component alerts, and industry/news material. It must preserve the original file before extraction and record the Drive file identity, revision, author or publisher when available, publication and retrieval times, media type, extraction version, rights decision and evidence hash. Replacing a file creates a new revision; it never rewrites prior evidence.

Structured price/SKU material and narrative research use separate lanes. Price rows may become offer evidence only after exact schema, destination, mandatory-cost, identity, freshness and rights validation. News articles and industry reports may become attributed contextual signals, but can never become observed prices, executable availability, customer claims or ranking inputs merely because AI extracted them. Duplicate reporting must not be counted as independent corroboration. Folder intake begins disabled and owner-only until its connector, extraction and rights tests are approved.

Source-supplied dates and AmmoSync knowledge time are different fields. Publication, effective and observed dates may come from evidence, but retrieval, recorded and created times must come only from the trusted AmmoSync server clock; an uploaded file, distributor response or model may not nominate its own knowledge time. No external write API exists in version 0.1. Any future writer outside the trusted service must first move transaction-time receipt to a D1-authored ledger and pass adversarial backdating tests.

## Internal procurement intelligence

The private Market Lab may retain brand, manufacturer, distributor and source identities for AmmoSync's own research even though customer indicators remain neutral and anonymous. It should learn reliability at the claim and topic level: a publication can prove accurate on shipping disruption while remaining weak on demand or price forecasts. Reliability scores must be based on dated claims compared with later outcomes, sample size, independence and correction history—not reputation alone.

Proposed commercial patterns begin as testable hypotheses. For example, a claim that one manufacturer tends to discount sharply in the second and fourth quarters must be evaluated by SKU and delivered-price basis across multiple years, with promotion type, inventory, distributor, quarter boundaries and wider market conditions separated. Calendar correlation is not automatically evidence that sales targets caused the change. Only repeatable out-of-time performance may support a private buying-window forecast, and every recommendation must show range, confidence, evidence coverage and what would invalidate it.

These forecasts are decision support for AmmoSync's purchasing team. Version 0.1 cannot place a purchase order, alter inventory, commit money or present a procurement forecast as an observed fact. A human remains responsible for purchasing decisions.

## Shadow learning lane

The learning ledger freezes an as-of feature snapshot and every included/excluded input, then binds predictions to that immutable snapshot. Only successfully completed ingestion runs and the latest approved identity decision known at the cutoff may enter a feature. Sealing enforces the approved methodology's observation, completeness, independent-controller and concentration gates. Forecasts use exactly 7, 30 and 90-day horizons and store point estimates plus uncertainty intervals. Realised outcomes arrive only after their targets and corrections append new events rather than rewriting history. Evaluations bind exact prediction/outcome pairs and compare challengers with a frozen baseline. Methodology v0.1 requires at least 30 included matured outcomes whose actual prediction target dates span at least 90 days before a passing evaluation can support human promotion; declaring a wide evaluation window is not enough. Test-only methodology fixtures may set smaller explicit gates.

A live neutral indicator resolves its reference numbers from one sealed benchmark feature in D1, bound to the selected product, the fixed V1 scope, methodology and ZIP 85004 evidence chain. Callers provide only that feature id. Cross-product decision ids are likewise resolved from the durable comparable-class ledger; caller-supplied approval ids or arbitrary reference numbers cannot enter the live assessment boundary.

All values carry one truth label: **Observed**, **Calculated**, **Assessed** or **Forecast**. AI cannot relabel an estimate as observed, approve the methodology, promote itself, publish a benchmark, set a quote or alter stock or money. Promotion remains a separate human-controlled event after out-of-time evaluation, rights/provenance review, leakage checks, calibration, segment and regime checks and a tested rollback.

No customer release bridge exists in this version. Shadow records remain owner-only until a later, explicit, tested publication version is approved.
