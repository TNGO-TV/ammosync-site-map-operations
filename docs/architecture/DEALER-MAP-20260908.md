# Dealer map: site ownership and data boundary

Implementation owner: central AmmoSync task 01a08237-b9c1-7740-b3cc-79d222509dd8.
Isolated from migration checkout at source baseline 77c6015. Existing Site identity,
public access, VPS Tervory authority, credentials and engine APIs remain unchanged.

## Requested behavior

The owner explicitly selected public visibility for unjoined dealers, green for
joined locations and grey with “Claim profile” for unjoined locations. Paused
participation is amber with a text label. Colour is never the only status cue.

Routes:
- `/dealer-map`: public read-only directory/map, six published state registries,
  search, participation filter, location cards, accessible keyboard/list navigation.
- `/dealer-map/claim`: sign-in, location identification, authorized-representative
  attestation and private claim submission. A saved claim never marks a dealer joined.
- `/tervory/map`: existing owner authorization, per-location claim review,
  participation confirmation, sourced coordinate editing and review history.

## Data architecture

The read-only server input is a fixed GET to the existing authenticated VPS
`/v1/registry` endpoint, bounded to 100 results, 1 MiB and 12 seconds. The existing
owner bridge is unchanged. No visitor headers, paths, destinations or methods are
forwarded. There is no stale cloud registry fallback. Public output is an explicit
allowlist: location/license identity, business name, city/state, verified website,
participation and approved coordinates. Full premise address, research evidence,
private contacts, claimant email, review notes and operator IDs are excluded.

Three new Site D1 tables store only the site's map participation, immutable review
events and private claims. They do not write Tervory's VPS tables or reactivate its
old cloud writer. Schema-only migration 0028 is additive; all prior migrations and
preserved databases remain untouched. User submissions use identity checks,
same-origin JSON, a bounded body, server-resolved current location, idempotent
claim identity and an atomic ten-claims-per-account limit. Claim review and joining
remain human decisions. Claims are retained; there is no email delivery or automatic
identity verification service in this increment.

A location review requires an audit reason and a current profile version. The
atomic event/profile batch rejects concurrent duplicate versions. Joined requires
explicit confirmation of completed onboarding. Profile projection is bound to the
registered legal identity and premise address: moving/changing a location withholds
old participation and pins until re-reviewed. Another branch does not inherit green.

Coordinates are never guessed or geocoded automatically. Each approved pin records
source, address/area precision, verification time and reviewer. Unlocated records
remain searchable in the list. Demo mode is explicit, uses fictional Nevada
locations and cannot submit claims or management changes. No demo records are seeded
in a live database. No accurate nationwide geocoding or complete map coverage is claimed.

The map refreshes once per minute while visible; the public response has a 30-second
cache lifetime. Search returns at most 100 records; participation filtering applies
to those displayed results, not a complete state count. Wider coverage and spatial
pagination can extend the same boundary later. Background tiles use the standard
OpenStreetMap browser endpoint with attribution, normal browser caching, referrer
policy and no bulk download/geocoding. Provider policy:
https://operations.osmfoundation.org/policies/tiles/

## Validation and release

Eight focused tests cover projection privacy, moved-location invalidation, coordinate
provenance, joined confirmation, input bounds, duplicate claims, atomic review
conflict rollback, incomplete-coordinate constraints and immutable events.
Production build includes strict TypeScript and the existing 41 Tervory tests.
Targeted ESLint passes. Local HTTP checks: map page 200; invalid state 400;
anonymous management and claim requests 401; missing live registry configuration
returns 503 without fallback. Local preview intentionally has no production tokens.
No production claim, onboarding event, geocode, research request or registry write
was made for testing.

Optional read-only `read_visible_dealers` WebMCP tool is feature-detected; it exposes
only visible public-projection data and labels demo mode. No compatible WebMCP
validation context was available, so browser registration/execution is unverified.
No browser interaction/visual QA was requested or claimed. Local page compilation
and HTTP behavior were checked.

Publish only the saved reviewed version to the existing audience after owner
approval. Migration owns operational recovery; this map does not change writer
authority or any engine gates. A first live map needs reviewed coordinates and
explicit onboarding records; there are no invented green participants.


Release follow-up: the pre-existing public-demo Worker gate requires exact
GET /api/dealer-map and POST /api/dealer-map/claim exceptions. Management, existing
commerce and private Tervory APIs retain their isolation. Regression tests cover
allowed methods and paths, encoded aliases, trailing slashes and private routes.

## Nevada pilot and central claims inbox — 9 September 2026

The Nevada pilot control shows two real, current registry locations: Bass Pro
Outdoor World 025 and Sportsman's Warehouse #222, Las Vegas. Coordinates come from
the stores' own published location metadata, matched to the full registered premise
identity. See DEALER-MAP-PILOT-20260909.json for exact URLs, coordinates and retained
HTML hashes. No Tervory engine enrichment, paid search replay or bulk geocoding is
performed by this website increment.

The server re-resolves the two exact licence records for each pilot request. The
curated coordinate fallback applies only to matching licence number, legal name and
full address, and only if there is no saved site profile. Every owner profile takes
precedence, including removed pins and changed identities. The two locations stay
UNJOINED; this is location evidence, not onboarding. The full registry remains the
default view, while “Nevada pilot” makes both reviewed locations discoverable.

The owner map now has a private Claims inbox, with status counts, 50-item cursor
pages, decision history and a link back to the claimed location. Existing claims
become PENDING with version zero through additive migration 0029. No old claim table
is rebuilt or dropped. Optional identity columns support new claims while legacy
records resolve using their saved address key. Review events are immutable, with a
unique claim/version index protecting concurrent decisions. VERIFIED additionally
rechecks the current registry identity and requires explicit authority confirmation.
It never changes map participation. Owner profile review still separately confirms
completed onboarding before setting green.

Signed-in claimants can read only their own reference, status and timestamps at
GET /api/dealer-map/claim. Private email, submitted evidence, reviewer identity and
review notes never cross that endpoint. GET/POST /api/dealer-map/claims remain behind
both the public-preview isolation boundary and owner authorization. NEEDS_INFO is
a visible status; this increment sends no email or automatic outreach.

Validation: 19 focused map/inbox/public-boundary tests, strict TypeScript, targeted
ESLint, production build with 41 Tervory regressions, and rendered artifact check.
Handler tests execute real review/status routes with SQLite adapters, covering
nonowner rejection, claimant isolation, moved identities, stale review versions,
legacy preservation and tied-timestamp cursor pagination. No production claims or
onboarding decisions are created for testing. Browser interaction remains untested.

## Map navigation — 9 September 2026

Nearby displayed pins now group using their current Leaflet projected pixel distance.
Counts preserve each member's participation, use a neutral colour for mixed groups,
and expose status counts in accessible labels. Selecting a group zooms toward its
members; coincident pins at maximum zoom open individual dealer choices. A selected
dealer always retains its own marker. Names enter DOM text nodes, never HTML strings.

The map frames reviewed pins when results change and via “Show pins”. Minute refreshes
with unchanged location geometry preserve the visitor's view. “Mapped only” filters
only the current results, with all other records still available by clearing it.
There is no wider registry fetch, spatial engine mutation or new coordinate evidence.
The 100-result search limit remains explicit. Four grouping tests cover conservation,
order stability, mixed statuses, coincident/selected pins, zoom separation and invalid
projection exclusion. Leaflet APIs checked against https://leafletjs.com/reference.html.
No browser interaction or visual QA was requested or claimed.
