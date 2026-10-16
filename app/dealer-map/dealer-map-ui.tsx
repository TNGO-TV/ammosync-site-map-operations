"use client";
// Dealer map to approved Figma frames 107:2 / 111:86 (map + search), 107:90 / 111:193 (selected dealer),
// 107:180 (results), 107:268 (no match), 107:356 (loading), 107:444 (error). File bVqvNlazATZxZRQiWl0N4f, page Dealer.
// Real dealers only, via GET /api/dealer-map/search (the server reads the registry API and strips address fields).
// Basemap: free OpenStreetMap tiles (no key) through Leaflet, muted to the frames. Dots sit at each dealer's geocoded location
// (server-side; the browser only gets lat/lon). Dealers not yet geocoded sit at their city point, nudged so labels never overlap.
// Each dealer is a name and a dot. Street is only searchable through q. Map Claim stays disabled. No writes, no money.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import stateCentroidsJson from "@/lib/dealer-map/data/us-state-centroids.json";
import { stateName } from "@/lib/dealer-map/states";
import { nudgeApart } from "./dealer-map-layout";
import styles from "./dealer-map-ui.module.css";

export const DEALER_MAP_NAV = [
  { label: "Signals", href: "/dealer/signals" },
  { label: "Rescue", href: "/dealer/signals" },
  { label: "Dealer Buy", href: "/dealer/buy" },
  { label: "Bulk Batch", href: "/dealer/bulk-batch" },
  { label: "Payouts", href: "/dealer/payouts" },
] as const;
export const DEALER_MAP_MORE_NAV = [
  { label: "Consign", href: "/dealer/consign" },
  { label: "Dealer map", href: "/dealer-map" },
] as const;
export const DEALER_MAP_CAPTURE = false;
export const DEALER_MAP_SEARCH_DEBOUNCE_MS = 350;
export const DEALER_MAP_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const DEALER_MAP_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
export const DEALER_MAP_STATES = [
  "AK","AL","AR","AZ","CA","CO","CT","DC","DE","FL","GA","HI","IA","ID","IL","IN","KS","KY","LA","MA","MD","ME","MI","MN","MO","MS","MT",
  "NC","ND","NE","NH","NJ","NM","NV","NY","OH","OK","OR","PA","PR","RI","SC","SD","TN","TX","UT","VA","VT","WA","WI","WV","WY",
] as const;

export type MapDealer = {
  id: string;
  name: string;
  city: string;
  state: string;
  website: string | null;
  status: "UNJOINED";
  lat: number;
  lon: number;
  placement: "address" | "city" | "state";
};

type Payload = { dealers?: MapDealer[] };
type Result = { key: string; ok: boolean; dealers: MapDealer[] };

async function load(state: string, q: string, signal: AbortSignal): Promise<MapDealer[]> {
  const params = new URLSearchParams({ state, ...(q ? { q } : {}) });
  const res = await fetch(`/api/dealer-map/search?${params}`, { credentials: "same-origin", signal, headers: { accept: "application/json" } });
  if (!res.ok) throw new Error("unavailable");
  const body = (await res.json()) as Payload;
  return Array.isArray(body.dealers) ? body.dealers : [];
}

function escapeHtml(v: string) {
  return v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

function useDealers(state: string, q: string, attempt: number) {
  const [all, setAll] = useState<Result>({ key: "", ok: true, dealers: [] });
  const [hits, setHits] = useState<Result>({ key: "", ok: true, dealers: [] });
  const allKey = `${state}|${attempt}`;
  const hitKey = `${state}|${q}|${attempt}`;
  useEffect(() => {
    const c = new AbortController();
    load(state, "", c.signal).then((dealers) => setAll({ key: allKey, ok: true, dealers }), () => { if (!c.signal.aborted) setAll({ key: allKey, ok: false, dealers: [] }); });
    return () => c.abort();
  }, [state, allKey]);
  useEffect(() => {
    if (!q) return;
    const c = new AbortController();
    load(state, q, c.signal).then((dealers) => setHits({ key: hitKey, ok: true, dealers }), () => { if (!c.signal.aborted) setHits({ key: hitKey, ok: false, dealers: [] }); });
    return () => c.abort();
  }, [state, q, hitKey]);
  const allReady = all.key === allKey, hitReady = !q || hits.key === hitKey;
  const status: "loading" | "ready" | "error" = (allReady && !all.ok) || (q && hitReady && !hits.ok) ? "error" : allReady && hitReady ? "ready" : "loading";
  const dealers = status === "ready" ? all.dealers : [];
  const matches = status === "ready" && q ? hits.dealers : null;
  // A match can be outside the first page of the state list; keep it on the map.
  const merged = matches ? [...dealers, ...matches.filter((m) => !dealers.some((d) => d.id === m.id))] : dealers;
  return { status, dealers: merged, matches };
}

export function DealerMapUi({ initialState = "AZ" }: { initialState?: string }) {
  const [state, setState] = useState(initialState);
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim().length >= 2 ? input.trim() : ""), DEALER_MAP_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [input]);

  const { status, dealers, matches } = useDealers(state, q, attempt);
  const matchIds = useMemo(() => (matches ? new Set(matches.map((m) => m.id)) : null), [matches]);
  const selected = dealers.find((d) => d.id === selectedId) ?? null;
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const noMatch = status === "ready" && matches !== null && matches.length === 0;
  const cities = new Set(dealers.map((d) => `${d.city}, ${d.state}`));
  const place = cities.size === 1 ? [...cities][0] : stateName(state);

  return (
    <div className={styles.frame} data-node-id="107:2">
      <aside className={styles.sidebar} aria-label="Dealer Portal">
        <div className={styles.brand}><strong>AmmoSync</strong><small>Dealer Portal</small></div>
        <p className={styles.kicker}>MAIN MENU</p>
        <nav aria-label="Main menu" className={styles.nav}>
          {DEALER_MAP_NAV.map((item) => <Link key={item.label} href={item.href}>{item.label}</Link>)}
        </nav>
        <p className={styles.kicker}>MORE</p>
        <nav aria-label="More" className={styles.nav}>
          {DEALER_MAP_MORE_NAV.map((item) => (
            <Link key={item.label} href={item.href} aria-current={item.href === "/dealer-map" ? "page" : undefined} className={item.href === "/dealer-map" ? styles.active : undefined}>{item.label}</Link>
          ))}
        </nav>
      </aside>
      <main className={styles.main}>
        <header className={styles.topbar}>
          <h1>Dealer map</h1>
          <a className={styles.help} href="mailto:support@ammosync.com">Help</a>
        </header>
        <div className={styles.workspace}>
          <section className={styles.command}>
            <div>
              <p className={styles.eyebrow}>DEALER MAP</p>
              <h2>Find a dealer.</h2>
              <p className={styles.lede}>Search by street, city or dealer name. Each dealer shows as a name and a dot. Grey until claimed. Claim turns green.</p>
            </div>
            <button type="button" className={styles.claim} disabled aria-disabled="true">Map Claim</button>
          </section>

          <div className={styles.searchRow}>
            <label className={styles.search}>
              <span aria-hidden="true">⌕</span>
              <input type="search" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Search street, city or dealer" aria-label="Search street, city or dealer" maxLength={100} />
            </label>
            <label className={styles.stateSelect}>
              <span className={styles.srOnly}>State</span>
              <select value={state} onChange={(e) => { setState(e.target.value); setSelectedId(null); }} aria-label="State">
                {DEALER_MAP_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          </div>

          <div className={styles.legend}>
            <span><i className={styles.grey} />Grey = unjoined</span>
            <span><i className={styles.green} />Green = claimed</span>
            <span><i className={styles.amber} />Amber = paused</span>
            {status === "loading" ? (
              <span className={styles.finding}>Finding dealers…</span>
            ) : matches && matches.length > 0 ? (
              <span className={styles.note}>{`${matches.length} ${matches.length === 1 ? "dealer matches" : "dealers match"} “${q}”. Matching ${matches.length === 1 ? "dot is" : "dots are"} outlined.`}</span>
            ) : (
              <span className={styles.note}>Map Claim is not a Rescue.</span>
            )}
          </div>

          <DealerBasemap state={state} dealers={dealers} matchIds={matchIds} selectedId={selectedId} onSelect={setSelectedId} muted={status === "error"} />

          {status === "loading" && (
            <article className={styles.card} data-testid="dealer-map-loading" role="status" aria-label="Finding dealers">
              <p className={styles.cardKicker}>FINDING DEALERS…</p>
              <span className={styles.skeleton} style={{ width: "22%" }} />
              <span className={styles.skeleton} style={{ width: "39%" }} />
            </article>
          )}
          {status === "error" && (
            <article className={styles.card} role="alert" data-testid="dealer-map-error">
              <p className={styles.cardKicker}>TRY AGAIN SHORTLY</p>
              <h3>The dealer list is taking a breather.</h3>
              <p>Too many searches came in at once, or the list is briefly unavailable. Wait a minute, then search again.</p>
              <button type="button" className={styles.retry} onClick={retry}>Try again</button>
            </article>
          )}
          {noMatch && (
            <article className={styles.card} role="status" data-testid="dealer-map-no-match">
              <p className={styles.cardKicker}>NO MATCH</p>
              <h3>No dealers match your search.</h3>
              <p>Check the spelling, or try a city or dealer name instead.</p>
            </article>
          )}
          {status === "ready" && selected && (
            <article className={styles.card} data-testid="dealer-card-selected">
              <p className={styles.cardKicker}>SELECTED · UNCLAIMED</p>
              <h3>{selected.name}</h3>
              <p>{selected.city}, {selected.state}</p>
              <p>{selected.website ? <a href={selected.website} target="_blank" rel="noopener noreferrer nofollow">{selected.website.replace(/^https?:\/\//, "")}</a> : "Website not listed"}</p>
              <p>Map Claim isn’t open yet. It opens when the dealer list goes live.</p>
              <button type="button" className={styles.claim} disabled aria-disabled="true">Map Claim</button>
            </article>
          )}
          {status === "ready" && !selected && matches && matches.length > 0 && (
            <article className={styles.card} data-testid="dealer-results">
              <p className={styles.cardKicker}>{`${matches.length} ${matches.length === 1 ? "DEALER MATCHES" : "DEALERS MATCH"} “${q.toUpperCase()}”`}</p>
              <h3>Results</h3>
              <ul className={styles.results}>
                {matches.map((d) => (
                  <li key={d.id}><button type="button" onClick={() => setSelectedId(d.id)}>{d.name} · {d.city}, {d.state}</button></li>
                ))}
              </ul>
            </article>
          )}
          {status === "ready" && !selected && !matches && dealers.length > 0 && (
            <article className={styles.card} data-testid="dealer-summary">
              <p className={styles.cardKicker}>{`${dealers.length} ${dealers.length === 1 ? "DEALER" : "DEALERS"} ON THIS MAP`}</p>
              <h3>{place}</h3>
              <p>Each dot is a licensed dealer from the ATF list. Select a dot to see the dealer. Grey until claimed.</p>
            </article>
          )}
          {status === "ready" && !matches && dealers.length === 0 && (
            <article className={styles.card} role="status" data-testid="dealer-map-empty">
              <p className={styles.cardKicker}>0 DEALERS ON THIS MAP</p>
              <h3>{state}</h3>
            </article>
          )}
        </div>
      </main>
    </div>
  );
}

function DealerBasemap({ state, dealers, matchIds, selectedId, onSelect, muted }: {
  state: string; dealers: MapDealer[]; matchIds: Set<string> | null; selectedId: string | null; onSelect: (id: string) => void; muted: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const lib = useRef<typeof Leaflet | null>(null);
  const select = useRef(onSelect);
  const [ready, setReady] = useState(false);
  useEffect(() => { select.current = onSelect; }, [onSelect]);

  useEffect(() => {
    let disposed = false;
    void import("leaflet").then((mod) => {
      const L = ((mod as unknown as { default?: typeof Leaflet }).default ?? mod) as typeof Leaflet;
      if (disposed || !root.current) return;
      lib.current = L;
      map.current = L.map(root.current, { zoomControl: false, scrollWheelZoom: false, attributionControl: true, zoomSnap: 0.25 }).setView([34.2, -111.7], 6.5);
      map.current.attributionControl.setPrefix(false);
      L.tileLayer(DEALER_MAP_TILES, { maxZoom: 18, attribution: DEALER_MAP_ATTRIBUTION, referrerPolicy: "strict-origin-when-cross-origin" }).addTo(map.current);
      layer.current = L.layerGroup().addTo(map.current);
      setReady(true);
    });
    return () => { disposed = true; map.current?.remove(); map.current = null; layer.current = null; };
  }, []);

  const pointsKey = JSON.stringify(dealers.map((d) => [d.lat, d.lon]));
  useEffect(() => {
    const L = lib.current, m = map.current;
    if (!ready || !L || !m) return;
    const pts = JSON.parse(pointsKey) as [number, number][];
    m.invalidateSize();
    const centre = (stateCentroidsJson as unknown as Record<string, [number, number]>)[state];
    // Frames 107:2 / 111:86: the dots sit centre-left with room for their names on the right.
    const w = m.getSize().x, side = w >= 600 ? Math.round(w * 0.29) : 0;
    const fit = w >= 600 ? { paddingTopLeft: [side, 40] as [number, number], paddingBottomRight: [side, 40] as [number, number] } : { paddingTopLeft: [36, 38] as [number, number], paddingBottomRight: [200, 38] as [number, number] };
    if (pts.length) m.fitBounds(pts, { ...fit, maxZoom: 13, animate: false });
    else if (centre) m.setView(centre, state === "AK" || state === "TX" || state === "CA" ? 5 : 6, { animate: false });
  }, [ready, pointsKey, state]);

  const [view, setView] = useState(0);
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    const bump = () => setView((n) => n + 1);
    m.on("zoomend resize", bump);
    return () => { m.off("zoomend resize", bump); };
  }, [ready]);

  useEffect(() => {
    const L = lib.current, g = layer.current, m = map.current;
    if (!ready || !L || !g || !m) return;
    g.clearLayers();
    const byId = new Map(dealers.map((d) => [d.id, d]));
    const projected = dealers.map((d) => { const p = m.latLngToContainerPoint([d.lat, d.lon]); return { id: d.id, x: p.x, y: p.y, name: d.name }; });
    for (const slot of nudgeApart(projected)) {
      const d = byId.get(slot.id)!;
      const isSel = d.id === selectedId;
      const isMatch = matchIds?.has(d.id) ?? false;
      const faded = (selectedId !== null && !isSel) || (matchIds !== null && !isMatch);
      const cls = [styles.pin, isSel ? styles.pinSelected : "", isMatch ? styles.pinMatch : "", faded ? styles.pinFaded : ""].filter(Boolean).join(" ");
      const html = `<span class="${cls}" style="transform:translate(${slot.dx}px,${slot.dy}px)"><i></i><b>${escapeHtml(d.name)}</b></span>`;
      const marker = L.marker([d.lat, d.lon], { icon: L.divIcon({ html, className: styles.pinWrap, iconSize: [0, 0], iconAnchor: [0, 0] }), keyboard: true, title: d.name, alt: d.name, zIndexOffset: isSel || isMatch ? 1000 : 0 });
      marker.on("click", () => select.current(d.id));
      marker.addTo(g);
    }
  }, [ready, dealers, matchIds, selectedId, view, pointsKey]);

  return (
    <section className={`${styles.map} ${muted ? styles.mapMuted : ""}`} aria-label="Dealer map" data-pin-count={dealers.length}>
      <div ref={root} className={styles.canvas} />
    </section>
  );
}
