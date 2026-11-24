"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { MAP_STATES, PARTICIPATION, type DealerLocation, type MapResult, type MapState } from "@/lib/dealer-map/contracts";
import { DEMO_LOCATIONS } from "@/lib/dealer-map/demo";
import { MapCanvas } from "./map-canvas";
import { ClaimsInbox } from "./claims-inbox";
import { claimLocation, type ClaimRecord } from "@/lib/dealer-map/claims";
import { ProfileReview } from "./profile-review";
import styles from "./map.module.css";

export function DealerMap({ owner = false }: { owner?: boolean }) {
  const [mappedOnly,setMappedOnly] = useState(false), [byState,setByState] = useState(false);
  const [inbox,setInbox] = useState(false), [pilot,setPilot] = useState(false);
  const [state,setState] = useState<MapState>("NV"), [search,setSearch] = useState(""), [query,setQuery] = useState(""), [status,setStatus] = useState("ALL");
  const [data,setData] = useState<MapResult | null>(null), [error,setError] = useState(""), [loading,setLoading] = useState(true), [demo,setDemo] = useState(false);
  const [selectedId,setSelectedId] = useState<string | null>(null), [revision,setRevision] = useState(0), [reset,setReset] = useState(0);
  const refresh = useCallback(() => { setLoading(true); setError(""); setRevision(n => n+1); }, []);
  useEffect(() => {
    if (demo) return;
    const controller = new AbortController();
    void fetch(`/api/dealer-map?${new URLSearchParams({state,q:query,...(pilot?{scope:"pilot"}:{})})}`, { signal: controller.signal, cache: "no-store" }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Directory unavailable.");
      if (!controller.signal.aborted) setData(result);
    }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Directory unavailable."); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [state,query,revision,demo,pilot]);
  useEffect(() => {
    if (demo) return;
    const timer = setInterval(() => { if (document.visibilityState === "visible") refresh(); },60000);
    return () => clearInterval(timer);
  }, [demo,refresh]);
  const locations = useMemo(() => {
    const source = demo ? DEMO_LOCATIONS.filter(l => !query || `${l.name} ${l.city}`.toLowerCase().includes(query.toLowerCase())) : data?.locations || [];
    return source.filter(l => (status === "ALL" || l.participation === status) && (!mappedOnly || !!l.coordinates));
  }, [demo,data,query,status,mappedOnly]);
  useEffect(() => {
    const context = (document as Document & { modelContext?: { registerTool: (tool: { name: string; description: string; inputSchema: object; annotations: object; execute: (input: unknown) => unknown }, options: { signal: AbortSignal }) => unknown } }).modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();
    try {
      void Promise.resolve(context.registerTool({ name: "read_visible_dealers", description: "Read the currently displayed dealer results and participation statuses. Sample records are explicitly labelled. Does not claim or onboard a location.", inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true, untrustedContentHint: true }, execute: (input: unknown) => {
        if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length) throw new Error("This read tool accepts an empty object.");
        return { demo, state, locations, sourcePeriod: demo ? null : data?.sourcePeriod ?? null };
      } }, { signal: lifecycle.signal })).catch(() => {});
    } catch { /* Optional browser capability; normal map controls remain available. */ }
    return () => lifecycle.abort();
  }, [locations,demo,state,data?.sourcePeriod]);
  const selected = locations.find(l => l.id === selectedId) || null;
  const mapped = locations.filter(l => l.coordinates).length;
  const joined = locations.filter(l => l.participation === "JOINED").length;
  function submit(e: FormEvent) { e.preventDefault(); setQuery(search.trim()); setSelectedId(null); setData(null); refresh(); }
  function browseState(next:MapState) {
    setState(next);setDemo(false);setPilot(false);setMappedOnly(false);setStatus("ALL");
    setQuery("");setSearch("");setSelectedId(null);setData(null);setReset(n=>n+1);refresh();
  }
  function switchDemo() { setMappedOnly(false);setPilot(false); setDemo(v => !v); setSelectedId(null); setData(null);setLoading(true);setError(""); setQuery(""); setSearch(""); setStatus("ALL"); setState("NV"); setReset(v => v+1); }
  function reviewClaimLocation(claim:ClaimRecord) {
    const target=claimLocation(claim);
    if(!Object.hasOwn(MAP_STATES,target.state)||!target.query){setError("Claim location could not be resolved.");return;}
    setMappedOnly(false);setInbox(false);setDemo(false);setPilot(false);setState(target.state as MapState);setQuery(target.query);setSearch(target.query);setStatus("ALL");setSelectedId(target.licenseId);setData(null);refresh();
  }
  return <main className={styles.shell}>
    <header className={styles.header}>
      <Link className={styles.brand} href="/">AMMO<span>SYNC</span><small>Dealer network</small></Link>
      <nav aria-label="Dealer network"><Link href="/">Home</Link><Link className={!owner ? styles.current : ""} href="/dealer-map">Dealer map</Link>{owner && <Link className={styles.current} href="/tervory">Tervory registry</Link>}</nav>
      <span className={styles.mode}>{owner ? "Owner workspace" : "Public directory"}</span>
    </header>
    <section className={styles.titleRow}><div><p className={styles.eyebrow}>THE AMMOSYNC NETWORK</p><h1>Grey until claimed.</h1><p>ATF publishes FFL names and premise addresses. Grey until claimed. Green when the shop joins AmmoSync. Enrichment is in progress — this page does not publish a live FFL headcount.</p></div><div className={styles.legend}>{Object.entries(PARTICIPATION).map(([key,item]) => <span key={key}><i style={{backgroundColor:item.color}} />{item.label}</span>)}</div></section>
    {owner && <div className={styles.filters}><button className={inbox?styles.quiet:styles.primary} onClick={()=>setInbox(false)}>Dealer map</button><button className={inbox?styles.primary:styles.quiet} onClick={()=>setInbox(true)}>Claims inbox</button></div>}
    {inbox ? <ClaimsInbox onLocation={reviewClaimLocation}/> : <>
    <div className={styles.stateBrowseBar}><button type="button" className={byState?styles.primary:styles.quiet} aria-expanded={byState} aria-controls="browse-states" onClick={()=>setByState(v=>!v)}>By state <span aria-hidden="true">{byState?"−":"+"}</span></button><span>Choose a state to explore its dealer directory.</span></div>
    {byState && <section id="browse-states" className={styles.stateBrowse} aria-label="Browse dealers by state"><div className={styles.stateGrid}>{Object.entries(MAP_STATES).sort((a,b)=>a[1].localeCompare(b[1])).map(([code,name])=><button key={code} type="button" className={styles.stateCard} aria-pressed={!demo && state===code} onClick={()=>browseState(code as MapState)}><span className={styles.stateCode}>{code}</span><span><strong>{name}</strong><small>View dealer directory</small></span><span aria-hidden="true">→</span></button>)}</div><p>Six states available. Selecting a state starts a fresh directory search; map pins appear where coordinates have been reviewed.</p></section>}
    <form className={styles.filters} onSubmit={submit}>
      <label>State<select value={state} disabled={demo || pilot} onChange={e => {setState(e.target.value as MapState);setSelectedId(null);setData(null);setLoading(true);setError("");}}>{Object.entries(MAP_STATES).map(([code,name]) => <option value={code} key={code}>{name}</option>)}</select></label>
      <label className={styles.search}>Find a dealer<input value={search} maxLength={100} minLength={search ? 2 : undefined} onChange={e => setSearch(e.target.value)} placeholder="Business name, city, ZIP or license" type="search" /></label>
      <label>Participation<select value={status} onChange={e => {setStatus(e.target.value);setSelectedId(null);}}><option value="ALL">All dealers</option>{Object.entries(PARTICIPATION).map(([key,item]) => <option key={key} value={key}>{item.label}</option>)}</select></label>
      <button className={styles.primary} type="submit">Search ↗</button>
      <button type="button" className={pilot?styles.primary:styles.quiet} onClick={()=>{setPilot(v=>!v);setDemo(false);setState("NV");setQuery("");setSearch("");setData(null);setSelectedId(null);setStatus("ALL");setReset(n=>n+1);refresh();}}>{pilot?"All Nevada dealers":"Nevada pilot"}</button>
      <button type="button" className={styles.quiet} onClick={switchDemo}>{demo ? "Back to directory" : "Explore sample map"}</button>
    </form>
    {pilot && <div className={styles.demoBanner}><strong>Nevada pilot</strong> Two real locations with store-published address pins. Grey means they have not joined AmmoSync.</div>}
    <div className={styles.mapOptions}><label><input type="checkbox" checked={mappedOnly} onChange={e=>{setMappedOnly(e.target.checked);setSelectedId(null);}}/> Mapped only</label><span>Counts group nearby pins. Select a count to explore.</span></div>
    {demo && <div className={styles.demoBanner} role="status"><strong>Sample map</strong> Fictional dealers and illustrative area pins. No real participation, addresses or claims.</div>}
    <section className={styles.workspace} aria-label="Dealer map and directory">
      <aside className={styles.directory}>
        <div className={styles.listHeading}><div><h2>{MAP_STATES[state]}</h2><span>{demo ? "Sample locations" : data?.sourcePeriod ? `Registry · ${data.sourcePeriod}` : "Dealer directory"}</span></div><button className={styles.quiet} onClick={refresh} disabled={loading || demo} aria-label="Refresh directory">↻</button></div>
        <div className={styles.counts} aria-live="polite"><strong>{locations.length}</strong> shown <span>·</span> <strong>{joined}</strong> joined <span>·</span> <strong>{mapped}</strong> mapped</div>
        {!demo && loading && !data ? <div className={styles.empty}>Loading the dealer directory…</div> : !demo && error ? <div className={styles.empty} role="alert"><h3>Connection interrupted</h3><p>{error}</p><button className={styles.primary} onClick={refresh}>Try again</button></div> : locations.length === 0 ? <div className={styles.empty}><h3>No matching locations</h3><p>Try another city, dealer name or participation filter.</p></div> : <ul className={styles.list}>{locations.map(location => <li key={location.id}><button className={`${styles.location} ${selectedId === location.id ? styles.selected : ""}`} onClick={() => setSelectedId(location.id)} aria-pressed={selectedId === location.id}><span className={styles.locationTop}><span className={styles.statusIcon} style={{color:PARTICIPATION[location.participation].color}}>{PARTICIPATION[location.participation].symbol}</span><strong>{location.name}</strong><span>↗</span></span><span>{location.city}, {location.state}</span><span className={styles.locationBottom}><b style={{color:PARTICIPATION[location.participation].color}}>{PARTICIPATION[location.participation].label}</b><small>{location.coordinates ? location.coordinates.precision === "AREA" ? "Approximate area" : "Verified pin" : "Pin pending"}</small></span></button></li>)}</ul>}
        <p className={styles.listFoot}>{!demo && data ? `Up to ${data.limit} results per search · ${data.stateRecordCount.toLocaleString()} state registry records. Refine your search for other locations. ` : ""}Joined means confirmed participation at this location. That count is this search, not a live national FFL headcount.</p>
      </aside>
      <div className={styles.mapPanel}>
        <MapCanvas locations={locations} selectedId={selectedId} onSelect={setSelectedId} state={state} reset={reset} />
        <div className={styles.mapTop}><span>{demo ? "SAMPLE · NEVADA" : `${MAP_STATES[state].toUpperCase()} · DEALER NETWORK`}</span><button onClick={() => {setSelectedId(null);setReset(n => n+1);}}>Show pins</button></div>
        {mapped === 0 && !selected && <div className={styles.mapEmpty}><span className={styles.crosshair}>⌖</span><h2>{loading && !demo ? "Connecting the directory" : "The directory comes first."}</h2><p>Locations appear as pins once their coordinates are verified. Browse the list now, or explore the sample map.</p>{!demo && <button className={styles.primary} onClick={switchDemo}>Explore sample map →</button>}</div>}
        {selected && <LocationCard location={selected} owner={owner} close={() => setSelectedId(null)} />}
        <div className={styles.mapBottom}>Green = joined <span>·</span> Grey = unjoined <span>·</span> Approximate pins are labelled</div>
      </div>
    </section>
    {owner && selected && !demo && <ProfileReview key={selected.id} location={selected} onSaved={refresh} />}
    </>}
    <footer className={styles.footer}><span>Registry presence is separate from AmmoSync participation.</span><span>{demo ? "Sample locations only" : data ? `Directory checked ${new Date(data.fetchedAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})} · refreshes every minute` : ""}</span></footer>
  </main>;
}
function LocationCard({ location, owner, close }: { location: DealerLocation; owner: boolean; close: () => void }) {
  const status = PARTICIPATION[location.participation];
  const params = new URLSearchParams({id:location.id,state:location.state,license:location.licenseNumber});
  return <article className={styles.detail} aria-label="Selected dealer"><button className={styles.close} onClick={close} aria-label="Close dealer details">×</button><span className={styles.badge} style={{color:status.color}}>{status.symbol} {status.label}</span><h2>{location.name}</h2><p>{location.city}, {location.state}</p><dl><div><dt>Location</dt><dd>{location.coordinates ? location.coordinates.precision === "AREA" ? "Approximate area — not a street address" : "Verified coordinates" : "Coordinates awaiting verification"}</dd></div><div><dt>Participation</dt><dd>{location.participation === "JOINED" ? "This location has joined AmmoSync." : location.participation === "PAUSED" ? "Participation is currently paused." : "This location has not joined AmmoSync."}</dd></div></dl>{location.website && <a href={location.website} target="_blank" rel="noopener noreferrer" className={styles.quiet}>Visit website ↗</a>}{!location.demo && location.participation === "UNJOINED" && <Link className={styles.primary} href={`/dealer-map/claim?${params}`}>Claim profile →</Link>}{location.demo && <p className={styles.demoNote}>Illustrative location. Claims are disabled.</p>}{owner && !location.demo && <a href="#profile-review" className={styles.quiet}>Review this location ↓</a>}</article>;
}
