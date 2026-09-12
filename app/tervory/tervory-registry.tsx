"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { TERVORY_MAX_SOURCE_BYTES } from "@/lib/tervory/contracts";
import { formatTervoryEventTime } from "@/lib/tervory/display-time";
import styles from "./tervory.module.css";

const TARGET_STATES = [
  ["AZ", "Arizona"],
  ["NV", "Nevada"],
  ["TX", "Texas"],
  ["GA", "Georgia"],
  ["FL", "Florida"],
  ["CA", "California"],
] as const;

type SourceFile = {
  id: string;
  datasetKind: "ATF_FFL_COMPLETE" | "ATF_FFL_STATE";
  sourcePeriod: string;
  scopeCode: string;
  stateCode: string | null;
  originalFilename: string;
  sha256: string;
  byteSize: number;
  status: string;
  totalRecords: number;
  acceptedRecords: number;
  rejectedRecords: number;
  duplicateRecords: number;
  warningRecords: number;
  receivedAt: number;
  jobId: string;
  jobStatus: string;
  cursorRecord: number;
  jobCompletedAt: number | null;
};

type Snapshot = {
  id: string;
  sourcePeriod: string;
  stateCode: string;
  recordCount: number;
  evidenceSha256: string;
  publishedAt: number;
};

type Reconciliation = {
  id: string;
  sourcePeriod: string;
  stateCode: string;
  status: "CLEAN" | "EXCEPTIONS";
  nationalRecordCount: number;
  stateRecordCount: number;
  matchedRecordCount: number;
  exceptionCount: number;
  typeMismatchCount: number;
  accountingImbalanceCount: number;
  evidenceSha256: string;
  completedAt: number;
  snapshotId: string | null;
};

type EnrichmentCandidate = {
  id: string;
  licenseId: string;
  licenseNumber: string;
  stateCode: string;
  fieldName: string;
  displayValue: string;
  evidenceUrl: string;
  confidenceBps: number;
  status: string;
  observedAt: number;
  createdAt: number;
};

type Overview = {
  owner: { displayName: string };
  processingRuntime?: { writeAuthority: "VPS"; heartbeatVerified: false };
  cloudWorker?: { enabled: boolean; heartbeat: { lastCompletedAt: number | null; status: string } | null };
  targetStates: string[];
  sources: SourceFile[];
  reconciliations: Reconciliation[];
  snapshots: Snapshot[];
  enrichmentQueue: EnrichmentCandidate[];
  verifiedFacts: EnrichmentCandidate[];
};

type RegistryRecord = {
  licenseId: string;
  licenseNumber: string;
  licenseType: string;
  licenseName: string;
  businessName: string | null;
  premiseStreet: string;
  premiseCity: string;
  premiseState: string;
  premiseZip: string;
  atfPhone: string | null;
  website: string | null;
  businessEmail: string | null;
  verifiedTelephone: string | null;
  contactName: string | null;
  candidateCount: number;
};

type RegistryResponse = { snapshot: Snapshot | null; records: RegistryRecord[] };

type Notice = { tone: "success" | "warning" | "error"; message: string } | null;

async function responseJson<T>(response: Response): Promise<T> {
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json")) {
    const message = (await response.text()).trim();
    throw new Error(message || `Request failed (${response.status}).`);
  }
  const value = await response.json() as T & { message?: string };
  if (!response.ok) throw new Error(value.message || `Request failed (${response.status}).`);
  return value;
}

function compactHash(value: string): string {
  return `${value.slice(0, 8)}…${value.slice(-8)}`;
}

function sourceLabel(source: SourceFile): string {
  return `${source.sourcePeriod} · ${source.scopeCode} · ${source.originalFilename}`;
}

export function TervoryRegistry({ ownerName, businessTimeZone }: { ownerName: string; businessTimeZone: string }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [registry, setRegistry] = useState<RegistryResponse>({ snapshot: null, records: [] });
  const [selectedState, setSelectedState] = useState("AZ");
  const [query, setQuery] = useState("");
  const [licenseType, setLicenseType] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [uploadKind, setUploadKind] = useState<SourceFile["datasetKind"]>("ATF_FFL_COMPLETE");
  const [uploadState, setUploadState] = useState("AZ");
  const [nationalSourceId, setNationalSourceId] = useState("");
  const [stateSourceId, setStateSourceId] = useState("");
  const [enrichmentLicense, setEnrichmentLicense] = useState<RegistryRecord | null>(null);
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({});

  const loadOverview = useCallback(async () => {
    const response = await fetch("/api/tervory/overview", { cache: "no-store" });
    const value = await responseJson<Overview>(response);
    setOverview(value);
    return value;
  }, []);

  const loadRegistry = useCallback(async (state: string, text: string, type: string) => {
    const search = new URLSearchParams({ state, q: text, type, limit: "50" });
    const response = await fetch(`/api/tervory/registry?${search.toString()}`, { cache: "no-store" });
    setRegistry(await responseJson<RegistryResponse>(response));
  }, []);

  useEffect(() => {
    let current = true;
    void fetch("/api/tervory/overview", { cache: "no-store" })
      .then((response) => responseJson<Overview>(response))
      .then((value) => { if (current) setOverview(value); })
      .catch((error: unknown) => { if (current) setNotice({ tone: "error", message: error instanceof Error ? error.message : "Tervory could not load." }); });
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void loadOverview().catch(() => { if (current) setNotice({ tone: "error", message: "Progress could not refresh. Processing does not depend on this page." }); });
    }, 15_000);
    return () => { current = false; clearInterval(timer); };
  }, [loadOverview]);

  useEffect(() => {
    let current = true;
    const search = new URLSearchParams({ state: selectedState, q: "", type: "", limit: "50" });
    void fetch(`/api/tervory/registry?${search.toString()}`, { cache: "no-store" })
      .then((response) => responseJson<RegistryResponse>(response))
      .then((value) => { if (current) setRegistry(value); })
      .catch((error: unknown) => { if (current) setNotice({ tone: "error", message: error instanceof Error ? error.message : "The registry could not load." }); });
    return () => { current = false; };
  }, [selectedState]);

  const nationalSources = useMemo(
    () => overview?.sources.filter((source) => source.datasetKind === "ATF_FFL_COMPLETE" && source.status === "INGESTED") ?? [],
    [overview],
  );
  const stateSources = useMemo(
    () => overview?.sources.filter((source) => source.datasetKind === "ATF_FFL_STATE" && source.status === "INGESTED") ?? [],
    [overview],
  );

  const selectedNationalSourceId = nationalSourceId || nationalSources[0]?.id || "";
  const selectedStateSourceId = stateSourceId || stateSources[0]?.id || "";

  async function uploadSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    data.set("datasetKind", uploadKind);
    data.set("stateCode", uploadKind === "ATF_FFL_STATE" ? uploadState : "");
    setBusy("upload");
    setNotice(null);
    try {
      const originalFile = data.get("file");
      if (!(originalFile instanceof File) || originalFile.size < 1) {
        throw new Error("Select an original ATF source file.");
      }
      if (originalFile.size > TERVORY_MAX_SOURCE_BYTES) {
        throw new Error("The source file exceeds the 32 MiB upload limit.");
      }
      const response = await fetch("/api/tervory/source-files", { method: "POST", body: data });
      const result = await responseJson<{ disposition: string; sourceFile: { jobId: string } }>(response);
      form.reset();
      setNotice({ tone: "success", message: result.disposition === "CREATED" ? "Original source preserved and its ingestion job is ready." : "That exact source is already preserved." });
      await loadOverview();
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : "The source could not be preserved." });
    } finally {
      setBusy(null);
    }
  }

  async function reconcile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("reconcile");
    setNotice(null);
    try {
      const value = await responseJson<{ reconciliation: Reconciliation }>(await fetch("/api/tervory/reconciliations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ nationalSourceFileId: selectedNationalSourceId, stateSourceFileId: selectedStateSourceId }),
      }));
      setNotice({
        tone: value.reconciliation.status === "CLEAN" ? "success" : "warning",
        message: value.reconciliation.status === "CLEAN"
          ? `${value.reconciliation.stateCode} passed both controls and its monthly snapshot was published.`
          : `${value.reconciliation.stateCode} has exceptions; no snapshot was published.`,
      });
      await loadOverview();
      if (value.reconciliation.status === "CLEAN") {
        setSelectedState(value.reconciliation.stateCode);
        await loadRegistry(value.reconciliation.stateCode, "", "");
      }
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : "Reconciliation could not run." });
    } finally {
      setBusy(null);
    }
  }

  async function searchRegistry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("search");
    try {
      await loadRegistry(selectedState, query, licenseType);
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : "The registry search failed." });
    } finally {
      setBusy(null);
    }
  }

  async function recordEnrichment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enrichmentLicense) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy("enrichment");
    setNotice(null);
    try {
      await responseJson(await fetch(`/api/tervory/licenses/${encodeURIComponent(enrichmentLicense.licenseId)}/enrichment`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fieldName: data.get("fieldName"),
          value: data.get("value"),
          evidenceUrl: data.get("evidenceUrl"),
          confidenceBps: Number(data.get("confidenceBps")),
        }),
      }));
      setEnrichmentLicense(null);
      setNotice({ tone: "success", message: "The evidence-backed candidate is queued for owner verification." });
      await Promise.all([loadOverview(), loadRegistry(selectedState, query, licenseType)]);
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : "The enrichment candidate could not be recorded." });
    } finally {
      setBusy(null);
    }
  }

  async function transitionFact(factId: string, toStatus: "VERIFIED" | "REJECTED" | "STALE") {
    setBusy(`review:${factId}`);
    setNotice(null);
    try {
      await responseJson(await fetch(`/api/tervory/enrichment/${encodeURIComponent(factId)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ toStatus, reason: reviewReasons[factId] ?? "" }),
      }));
      setNotice({
        tone: "success",
        message: toStatus === "VERIFIED"
          ? "The fact is verified and available to the registry."
          : toStatus === "STALE"
            ? "The verified fact is now stale and no longer appears as current registry data."
            : "The candidate was rejected with an audit reason.",
      });
      await Promise.all([loadOverview(), loadRegistry(selectedState, query, licenseType)]);
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : "The review could not be saved." });
    } finally {
      setBusy(null);
    }
  }

  const latestSnapshots = new Map<string, Snapshot>();
  for (const snapshot of overview?.snapshots ?? []) {
    if (!latestSnapshots.has(snapshot.stateCode)) latestSnapshots.set(snapshot.stateCode, snapshot);
  }

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <div>
          <Link className={styles.backLink} href="/">← AmmoSync Operations</Link>
          {" · "}<Link className={styles.backLink} href="/tervory/map">Dealer map & profile reviews →</Link>
          {" · "}<Link className={styles.backLink} href="/operations/provider-tests">Provider tests →</Link>
          <p className={styles.eyebrow}>Private owner workspace · {ownerName}</p>
          <h1>Tervory</h1>
          <p className={styles.lede}>An evidence-backed FFL registry. National ATF evidence is reconciled against an independent state control before any monthly registry becomes usable.</p>
        </div>
        <div className={styles.controlRule}>
          <span>Publication rule</span>
          <strong>National = State</strong>
          <small>Identity · fields · totals · types</small>
        </div>
      </header>

      <section className={styles.phaseStrip} aria-label="Tervory implementation phases">
        <span>02 Foundations</span><span>03 ATF ingestion</span><span>04 Reconciliation</span><span>05 Working registry</span>
      </section>

      {notice ? <div className={`${styles.notice} ${styles[notice.tone]}`} role="status">{notice.message}</div> : null}

      <section className={styles.stateGrid} aria-label="Target-state readiness">
        {TARGET_STATES.map(([code, name]) => {
          const snapshot = latestSnapshots.get(code);
          return (
            <button key={code} type="button" className={`${styles.stateCard} ${selectedState === code ? styles.stateCardActive : ""}`} onClick={() => setSelectedState(code)}>
              <span>{code}</span><strong>{name}</strong>
              <small>{snapshot ? `${snapshot.recordCount.toLocaleString()} · ${snapshot.sourcePeriod}` : "Awaiting clean snapshot"}</small>
            </button>
          );
        })}
      </section>

      <div className={styles.workGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div><p className={styles.kicker}>Evidence intake</p><h2>Preserve an original ATF file</h2></div>
            <span className={styles.step}>1</span>
          </div>
          <form className={styles.form} onSubmit={uploadSource}>
            <label>Evidence role
              <select value={uploadKind} onChange={(event) => setUploadKind(event.target.value as SourceFile["datasetKind"])}>
                <option value="ATF_FFL_COMPLETE">National ATF complete list</option>
                <option value="ATF_FFL_STATE">Independent ATF state list</option>
              </select>
            </label>
            {uploadKind === "ATF_FFL_STATE" ? <label>State control
              <select value={uploadState} onChange={(event) => setUploadState(event.target.value)}>
                {TARGET_STATES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              </select>
            </label> : null}
            <label>Source month<input name="sourcePeriod" type="month" defaultValue="2026-08" required /></label>
            <label>Official ATF source page<input name="sourceUrl" type="url" defaultValue="https://www.atf.gov/firearms/tools-and-services-firearms-industry/federal-firearms-listings" required /></label>
            <label>Original CSV<input name="file" type="file" accept=".csv,text/csv,text/plain" required /></label>
            <button className={styles.primaryButton} disabled={busy === "upload"}>{busy === "upload" ? "Preserving…" : "Preserve source evidence"}</button>
          </form>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div><p className={styles.kicker}>Security control</p><h2>Reconcile and publish</h2></div>
            <span className={styles.step}>2</span>
          </div>
          <p className={styles.panelCopy}>The two source identities stay separate. Any missing, extra, changed, duplicated, rejected, or unaccounted record blocks the snapshot.</p>
          <form className={styles.form} onSubmit={reconcile}>
            <label>Ingested national source
              <select value={selectedNationalSourceId} onChange={(event) => setNationalSourceId(event.target.value)} required>
                <option value="">Select national evidence</option>
                {nationalSources.map((source) => <option key={source.id} value={source.id}>{sourceLabel(source)}</option>)}
              </select>
            </label>
            <label>Ingested state control
              <select value={selectedStateSourceId} onChange={(event) => setStateSourceId(event.target.value)} required>
                <option value="">Select state evidence</option>
                {stateSources.map((source) => <option key={source.id} value={source.id}>{sourceLabel(source)}</option>)}
              </select>
            </label>
            <button className={styles.primaryButton} disabled={busy === "reconcile" || !selectedNationalSourceId || !selectedStateSourceId}>{busy === "reconcile" ? "Reconciling…" : "Run control and publish if clean"}</button>
          </form>
        </section>
      </div>

      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <div><p className={styles.kicker}>Source ledger</p><h2>Ingestion and record accounting</h2><p className={styles.panelCopy}>{!overview ? "Loading processing status…" : overview.processingRuntime?.writeAuthority === "VPS" ? "Connected to the VPS engine. This page shows saved job progress; the engine does not report its worker heartbeat here." : !overview.cloudWorker ? "Processing status is unavailable." : !overview.cloudWorker.enabled ? "Cloud processing is paused." : !overview.cloudWorker.heartbeat?.lastCompletedAt ? "Cloud processing is enabled; awaiting its first completed batch." : `Last cloud check: ${formatTervoryEventTime(overview.cloudWorker.heartbeat.lastCompletedAt, businessTimeZone)} · ${overview.cloudWorker.heartbeat.status}. This page only displays progress; closing it does not stop the cloud worker.`}</p></div>
          <span className={styles.count}>{overview ? `${overview.sources.length} files` : "Loading…"}</span>
        </div>
        <div className={styles.tableWrap}>
          <table>
            <thead><tr><th>Source</th><th>Role</th><th>Status</th><th>Accounting</th><th>Evidence</th><th /></tr></thead>
            <tbody>
              {(overview?.sources ?? []).map((source) => (
                <tr key={source.id}>
                  <td>
                    <strong>{source.originalFilename}</strong>
                    <small>Source month: {source.sourcePeriod} · {source.scopeCode}</small>
                    <small>Received: <time dateTime={new Date(source.receivedAt * 1_000).toISOString()}>{formatTervoryEventTime(source.receivedAt, businessTimeZone)}</time></small>
                  </td>
                  <td>{source.datasetKind === "ATF_FFL_COMPLETE" ? "National" : "State control"}</td>
                  <td>
                    <span className={`${styles.status} ${source.status === "INGESTED" ? styles.clean : source.status === "REJECTED" ? styles.blocked : ""}`}>{source.status}</span>
                    <small>{source.jobStatus}</small>
                    <small>{source.jobCompletedAt === null
                      ? source.jobStatus === "PENDING" ? "Ingestion: Not started" : "Ingestion completion: Pending"
                      : <>Ingestion completed: <time dateTime={new Date(source.jobCompletedAt * 1_000).toISOString()}>{formatTervoryEventTime(source.jobCompletedAt, businessTimeZone)}</time></>}</small>
                  </td>
                  <td>{source.totalRecords ? `${source.acceptedRecords.toLocaleString()} accepted / ${source.totalRecords.toLocaleString()}` : "Not processed"}<small>{source.rejectedRecords} rejected · {source.duplicateRecords} duplicate · {source.warningRecords} warnings</small></td>
                  <td><a href={`/api/tervory/source-files/${encodeURIComponent(source.id)}/original`}>Original</a><small title={source.sha256}>{compactHash(source.sha256)}</small></td>
                  <td>{["PENDING", "RUNNING"].includes(source.jobStatus) ? <small>{overview?.processingRuntime?.writeAuthority === "VPS" ? "VPS processing job" : overview?.cloudWorker?.enabled ? "Queued for cloud processing" : "Cloud processing paused"}</small> : null}</td>
                </tr>
              ))}
              {!overview ? <tr><td colSpan={6} className={styles.empty}>Loading the preserved source ledger…</td></tr> : !overview.sources.length ? <tr><td colSpan={6} className={styles.empty}>No Tervory evidence has been registered in this environment.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <div><p className={styles.kicker}>Published evidence</p><h2>Monthly reconciliation ledger</h2></div>
          <span className={styles.count}>{overview?.reconciliations.length ?? 0} controls</span>
        </div>
        <div className={styles.reconciliationGrid}>
          {(overview?.reconciliations ?? []).map((item) => (
            <article key={item.id} className={styles.reconciliationCard}>
              <div><strong>{item.stateCode} · {item.sourcePeriod}</strong><span className={`${styles.status} ${item.status === "CLEAN" ? styles.clean : styles.blocked}`}>{item.status}</span></div>
              <p>{item.matchedRecordCount.toLocaleString()} of {item.nationalRecordCount.toLocaleString()} matched</p>
              <small>{item.exceptionCount} record exceptions · {item.typeMismatchCount} type mismatches · {item.accountingImbalanceCount} accounting imbalances</small>
              <code title={item.evidenceSha256}>{compactHash(item.evidenceSha256)}</code>
            </article>
          ))}
          {!overview?.reconciliations.length ? <p className={styles.empty}>No reconciliation has run yet.</p> : null}
        </div>
      </section>

      <section className={styles.panel}>
        <div className={styles.registryHeading}>
          <div><p className={styles.kicker}>Private Operations</p><h2>{selectedState} working registry</h2><p>{registry.snapshot ? `${registry.snapshot.recordCount.toLocaleString()} licences · clean ${registry.snapshot.sourcePeriod} snapshot` : "A clean monthly snapshot is required before this registry opens."}</p></div>
          <form className={styles.searchForm} onSubmit={searchRegistry}>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, FFL, city, ZIP" aria-label="Registry search" />
            <input value={licenseType} onChange={(event) => setLicenseType(event.target.value.replace(/\D/gu, "").slice(0, 2))} placeholder="Type" aria-label="FFL type" />
            <button className={styles.smallButton} disabled={busy === "search"}>Search</button>
          </form>
        </div>
        <div className={styles.registryList}>
          {registry.records.map((record) => (
            <article key={record.licenseId} className={styles.registryRow}>
              <div className={styles.registryIdentity}>
                <strong>{record.businessName || record.licenseName}</strong>
                {record.businessName ? <span>{record.licenseName}</span> : null}
                <small>{record.licenseNumber} · Type {record.licenseType}</small>
              </div>
              <div><span>{record.premiseStreet}</span><small>{record.premiseCity}, {record.premiseState} {record.premiseZip}</small></div>
              <div><span>{record.website || record.businessEmail || record.verifiedTelephone || record.atfPhone || "No verified contact"}</span><small>{record.contactName || `${record.candidateCount} candidates pending`}</small></div>
              <button className={styles.smallButton} onClick={() => setEnrichmentLicense(record)}>Add evidence</button>
            </article>
          ))}
          {registry.snapshot && registry.records.length === 0 ? <p className={styles.empty}>No licences match this search.</p> : null}
          {!registry.snapshot ? <p className={styles.empty}>The working registry remains closed until the national and state evidence reconcile cleanly.</p> : null}
        </div>
      </section>

      {enrichmentLicense ? <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <div><p className={styles.kicker}>Controlled enrichment</p><h2>{enrichmentLicense.businessName || enrichmentLicense.licenseName}</h2><p className={styles.panelCopy}>{enrichmentLicense.licenseNumber} · candidate evidence only until separately verified.</p></div>
          <button className={styles.textButton} onClick={() => setEnrichmentLicense(null)}>Close</button>
        </div>
        <form className={styles.enrichmentForm} onSubmit={recordEnrichment}>
          <label>Field<select name="fieldName"><option value="WEBSITE">Website</option><option value="BUSINESS_EMAIL">Business email</option><option value="TELEPHONE">Telephone</option><option value="CONTACT_NAME">Contact name</option></select></label>
          <label>Value<input name="value" required /></label>
          <label>Public evidence URL<input name="evidenceUrl" type="url" required /></label>
          <label>Confidence (basis points)<input name="confidenceBps" type="number" min="0" max="10000" defaultValue="7000" required /></label>
          <button className={styles.primaryButton} disabled={busy === "enrichment"}>Record candidate</button>
        </form>
      </section> : null}

      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <div><p className={styles.kicker}>Owner review</p><h2>Enrichment evidence queue</h2></div>
          <span className={styles.count}>{overview?.enrichmentQueue.length ?? 0} candidates</span>
        </div>
        <div className={styles.queue}>
          {(overview?.enrichmentQueue ?? []).map((candidate) => (
            <article key={candidate.id} className={styles.queueRow}>
              <div><strong>{candidate.licenseNumber} · {candidate.fieldName.replaceAll("_", " ")}</strong><span>{candidate.displayValue}</span><a href={candidate.evidenceUrl} target="_blank" rel="noreferrer">Open evidence ↗</a></div>
              <input value={reviewReasons[candidate.id] ?? ""} onChange={(event) => setReviewReasons((current) => ({ ...current, [candidate.id]: event.target.value }))} placeholder="Required review reason" />
              <div className={styles.queueActions}><button className={styles.smallButton} disabled={busy === `review:${candidate.id}`} onClick={() => void transitionFact(candidate.id, "VERIFIED")}>Verify</button><button className={styles.rejectButton} disabled={busy === `review:${candidate.id}`} onClick={() => void transitionFact(candidate.id, "REJECTED")}>Reject</button></div>
            </article>
          ))}
          {!overview?.enrichmentQueue.length ? <p className={styles.empty}>No enrichment facts are awaiting owner review.</p> : null}
        </div>
        <div className={styles.verifiedHeading}><h3>Current verified facts</h3><span>{overview?.verifiedFacts.length ?? 0} recent</span></div>
        <div className={styles.queue}>
          {(overview?.verifiedFacts ?? []).map((fact) => (
            <article key={fact.id} className={styles.queueRow}>
              <div><strong>{fact.licenseNumber} · {fact.fieldName.replaceAll("_", " ")}</strong><span>{fact.displayValue}</span><a href={fact.evidenceUrl} target="_blank" rel="noreferrer">Open evidence ↗</a></div>
              <input value={reviewReasons[fact.id] ?? ""} onChange={(event) => setReviewReasons((current) => ({ ...current, [fact.id]: event.target.value }))} placeholder="Reason if this evidence is stale" />
              <div className={styles.queueActions}><button className={styles.rejectButton} disabled={busy === `review:${fact.id}`} onClick={() => void transitionFact(fact.id, "STALE")}>Mark stale</button></div>
            </article>
          ))}
          {!overview?.verifiedFacts.length ? <p className={styles.empty}>No verified enrichment facts yet.</p> : null}
        </div>
      </section>

      <footer className={styles.footer}>Tervory · private, evidence-first, fail-closed · event times follow AmmoSync business timezone ({businessTimeZone})</footer>
    </main>
  );
}
