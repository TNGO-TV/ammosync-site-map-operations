"use client";
// Dealer map to approved Figma frames 107:2 / 111:86 (map + search), 107:90 / 111:193 (selected dealer),
// 107:180 (results), 107:268 (no match), 107:356 (loading), 107:444 (error). File bVqvNlazATZxZRQiWl0N4f, page Dealer.
// Real dealers only, read through GET /api/dealer-map/search (the server reads the registry API and strips address fields).
// Each dealer is a name and a dot. Street is never shown; it is only searchable through q.
// Map Claim is not a Rescue and stays disabled. No writes, no money.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { layoutDealers } from "./dealer-map-layout";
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
  placement: "city" | "state";
};

type Status = "loading" | "ready" | "error";
type Payload = { dealers?: MapDealer[]; stateRecordCount?: number };

const DEFAULT_SIZE = { w: 960, h: 400 };

export function DealerMapUi({ initialState = "NV" }: { initialState?: string }) {
  const [state, setState] = useState(initialState);
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  const [result, setResult] = useState<{ key: string; ok: boolean; dealers: MapDealer[]; total: number }>({ key: "", ok: true, dealers: [], total: 0 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const request = useRef(0);
  const mapRef = useRef<HTMLElement | null>(null);
  const [size, setSize] = useState(DEFAULT_SIZE);

  useEffect(() => {
    const el = mapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setSize({ w: Math.round(width), h: Math.round(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim().length >= 2 ? input.trim() : ""), DEALER_MAP_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [input]);

  const key = `${state}|${q}|${attempt}`;
  useEffect(() => {
    const id = ++request.current;
    const controller = new AbortController();
    const params = new URLSearchParams({ state, ...(q ? { q } : {}) });
    fetch(`/api/dealer-map/search?${params}`, { credentials: "same-origin", signal: controller.signal, headers: { accept: "application/json" } })
      .then(async (res) => {
        if (!res.ok) throw new Error("unavailable");
        const body = (await res.json()) as Payload;
        if (id !== request.current) return;
        setResult({ key, ok: true, dealers: Array.isArray(body.dealers) ? body.dealers : [], total: typeof body.stateRecordCount === "number" ? body.stateRecordCount : 0 });
        setSelectedId(null);
        setZoom(1);
      })
      .catch(() => {
        if (id !== request.current || controller.signal.aborted) return;
        setResult({ key, ok: false, dealers: [], total: 0 });
      });
    return () => controller.abort();
  }, [state, q, attempt, key]);

  const status: Status = result.key !== key ? "loading" : result.ok ? "ready" : "error";
  const dealers = useMemo(() => (status === "ready" ? result.dealers : []), [status, result.dealers]);
  const total = result.total;
  const points = useMemo(() => layoutDealers(dealers, size.w, size.h, zoom), [dealers, size, zoom]);
  const selected = dealers.find((d) => d.id === selectedId) ?? null;
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const searching = q.length > 0;
  const noMatch = status === "ready" && searching && dealers.length === 0;
  const empty = status === "ready" && !searching && dealers.length === 0;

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
            <button type="button" className={styles.claim} disabled aria-disabled="true" title="Map Claim opens when the dealer list goes live">Map Claim</button>
          </section>

          <div className={styles.searchRow}>
            <label className={styles.search}>
              <span aria-hidden="true">⌕</span>
              <input type="search" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Search street, city or dealer" aria-label="Search street, city or dealer" maxLength={100} />
            </label>
            <label className={styles.stateSelect}>
              <span className={styles.srOnly}>State</span>
              <select value={state} onChange={(e) => { setState(e.target.value); }} aria-label="State">
                {DEALER_MAP_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          </div>

          <div className={styles.legend}>
            <span><i className={styles.grey} />Grey = unjoined</span>
            <span><i className={styles.green} />Green = claimed</span>
            <span><i className={styles.amber} />Amber = paused</span>
            <span className={styles.note}>
              {status === "ready" && searching && dealers.length > 0
                ? `${dealers.length} ${dealers.length === 1 ? "dealer matches" : "dealers match"} “${q}”.`
                : "Map Claim is not a Rescue."}
            </span>
          </div>

          <section ref={mapRef} className={styles.map} aria-label="Dealer map" aria-busy={status === "loading"} data-pin-count={status === "ready" ? dealers.length : 0} data-state={status}>
            <svg className={styles.canvas} viewBox={`0 0 ${size.w} ${size.h}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`Dealers in ${state}`}>
              {status === "ready" && points.map((p) => {
                const isSel = p.id === selectedId;
                return (
                  <g key={p.id} className={styles.pin} data-testid="dealer-dot" onClick={() => setSelectedId(p.id)} role="button" tabIndex={0} aria-label={p.name}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setSelectedId(p.id); }}>
                    <title>{p.name}</title>
                    <circle cx={p.x} cy={p.y} r={isSel ? 9 : 6.5} className={isSel ? styles.dotSelected : styles.dot} />
                    {(p.showLabel || isSel) && <text x={p.labelLeft ? p.x - 11 : p.x + 11} y={p.y + 4} textAnchor={p.labelLeft ? "end" : "start"} className={styles.label}>{isSel ? p.name : p.label ?? p.name}</text>}
                  </g>
                );
              })}
            </svg>
            {status === "ready" && dealers.length > 0 && (
              <div className={styles.zoom}>
                <button type="button" onClick={() => setZoom((z) => Math.min(z * 1.6, 12))} aria-label="Zoom in">+</button>
                <button type="button" onClick={() => setZoom((z) => Math.max(z / 1.6, 1))} aria-label="Zoom out" disabled={zoom <= 1}>−</button>
              </div>
            )}
            {status === "loading" && (
              <div className={styles.overlay} role="status" data-testid="dealer-map-loading"><span className={styles.spinner} aria-hidden="true" /><strong>Loading dealers…</strong></div>
            )}
            {empty && (
              <div className={styles.overlay} role="status" data-testid="dealer-map-empty">
                <strong>No dealers listed in {state} yet</strong>
                <span>The ATF list has no dealers for this state right now. Try another state.</span>
              </div>
            )}
          </section>

          {status === "loading" && (
            <article className={styles.card} data-testid="dealer-card-loading">
              <p className={styles.cardKicker}>LOADING</p>
              <h3>Finding dealers…</h3>
              <p>Pulling licensed dealers from the ATF list.</p>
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
              <h3>No dealers match “{q}”.</h3>
              <p>Check the spelling, or search a street, city or dealer name in {state}.</p>
              <button type="button" className={styles.retry} onClick={() => setInput("")}>Clear search</button>
            </article>
          )}
          {status === "ready" && selected && (
            <article className={styles.card} data-testid="dealer-card-selected">
              <p className={styles.cardKicker}>SELECTED · UNCLAIMED</p>
              <h3>{selected.name}</h3>
              <p>{selected.city}, {selected.state}</p>
              <p>{selected.website ? <a href={selected.website} target="_blank" rel="noopener noreferrer nofollow">{selected.website.replace(/^https?:\/\//, "")}</a> : "Website not listed"}</p>
              <p>Map Claim isn’t open yet. It opens when the dealer list goes live.</p>
              <div className={styles.cardActions}>
                <button type="button" className={styles.claim} disabled aria-disabled="true">Map Claim</button>
                <button type="button" className={styles.retry} onClick={() => setSelectedId(null)}>Close</button>
              </div>
            </article>
          )}
          {status === "ready" && !selected && dealers.length > 0 && (
            <article className={styles.card} data-testid={searching ? "dealer-results" : "dealer-summary"}>
              <p className={styles.cardKicker}>
                {searching ? `${dealers.length} ${dealers.length === 1 ? "DEALER MATCHES" : "DEALERS MATCH"} “${q.toUpperCase()}”` : `${dealers.length} DEALERS ON THIS MAP${total > dealers.length ? ` · ${total} IN ${state}` : ""}`}
              </p>
              <h3>{searching ? "Results" : state}</h3>
              <ul className={styles.results}>
                {dealers.map((d) => (
                  <li key={d.id}><button type="button" onClick={() => setSelectedId(d.id)}>{d.name} · {d.city}, {d.state}</button></li>
                ))}
              </ul>
              {!searching && total > dealers.length && <p>Showing the first {dealers.length}. Search a street, city or name to narrow it down.</p>}
            </article>
          )}
          <p className={styles.foot}>Dots sit at the dealer’s city, never the street. Dealers from the ATF list. Map Claim is not a Rescue.</p>
        </div>
      </main>
    </div>
  );
}
