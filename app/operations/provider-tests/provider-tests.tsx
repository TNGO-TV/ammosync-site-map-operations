"use client";
import { useState } from "react";
import Link from "next/link";
import type { DiagnosticReport } from "@/lib/provider-diagnostics/contracts";
import styles from "./provider-tests.module.css";
const utc = (value: string) => new Date(value).toISOString().replace("T", " ").slice(0,19) + " UTC";
const labels: Record<string, string> = { status: "Status", item: "Single item", updates: "Updates", products: "Products", dump: "Catalogue", images: "Images" };

export function ProviderTests({ initialReport }: { initialReport: DiagnosticReport }) {
  const [report, setReport] = useState(initialReport);
  const [query, setQuery] = useState(""); const [tab, setTab] = useState<"feeds"|"history">("feeds");
  const [pending,setPending] = useState(false); const [message,setMessage] = useState(""); const [error,setError] = useState("");
  const counts = report.checks.reduce((all,check) => ({...all,[check.state]:all[check.state]+1}),{PASS:0,WARNING:0,FAIL:0});
  const feeds = report.feeds.filter(feed => feed.code.toLowerCase().includes(query.trim().toLowerCase()));
  async function validate() {
    setPending(true);setError("");setMessage("");
    try {
      const response = await fetch("/api/operations/provider-tests", { method:"POST", headers:{"content-type":"application/json"},body:"{}",cache:"no-store" });
      if(!response.ok) throw new Error(response.status===401||response.status===403 ? "Your owner session is required. Sign in again to continue." : "The saved response could not be checked. Your previous results are still shown.");
      const next = await response.json() as DiagnosticReport;
      setReport(next);setMessage("Saved response checked. No provider request was made; acquisition time is unchanged.");
    } catch(e) {setError(e instanceof Error?e.message:"The check could not be completed.");} finally {setPending(false);}
  }
  function download() {
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
    const link=document.createElement("a");link.href=url;link.download="provider-diagnostics.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <main className={styles.workspace}>
    <header className={styles.topbar}><Link href="/" className={styles.brand}>Ammo<span>Sync</span></Link><span>OPERATIONS / PROVIDER TESTS</span><span className={styles.private}>Owner access</span></header>
    <div className={styles.content}>
      <div className={styles.heading}><div><p className={styles.eyebrow}>INTEGRATION WORKSPACE</p><h1>Provider test room</h1><p className={styles.subtitle}>{report.provider} <span>·</span> Status and reliability</p></div><div className={styles.actions}><button onClick={download} className={styles.secondary}>Export report</button><button onClick={validate} disabled={pending} className={styles.primary}>{pending?"Checking…":"Validate saved response"}</button></div></div>
      <p className={styles.notice}>Saved evidence from <strong>{utc(report.acquiredAt)}</strong>. This page does not poll the provider or refresh its data.</p>
      {error && <p role="alert" className={styles.error}>{error}</p>}{message && <p role="status" className={styles.success}>{message}</p>}
      <section className={styles.summary} aria-label="Test summary">
        <div><span>Connection</span><strong className={report.httpStatus===200?styles.good:styles.bad}>HTTP {report.httpStatus}</strong><small>Authenticated status request</small></div>
        <div><span>Diagnostic checks</span><strong>{counts.PASS}<small> / {report.checks.length} passed</small></strong><small>{counts.WARNING} warning · {counts.FAIL} failures</small></div>
        <div><span>Distributor feeds</span><strong>{report.feeds.length}</strong><small>Listed in the saved response</small></div>
        <div><span>Product coverage</span><strong className={styles.unknown}>Not tested</strong><small>No product data acquired</small></div>
      </section>
      <div className={styles.columns}>
        <section className={styles.panel}><div className={styles.panelHeading}><h2>Checks</h2><span>Saved response validation</span></div><ul className={styles.checks}>{report.checks.map(check=><li key={check.id}><span className={check.state==="PASS"?styles.pass:check.state==="WARNING"?styles.warning:styles.fail}>{check.state==="PASS"?"✓":check.state==="WARNING"?"!":"×"}</span><div><h3>{check.label}</h3><p>{check.detail}</p></div><span className={styles.state}>{check.state}</span></li>)}</ul><p className={styles.footnote}>Validated {utc(report.validatedAt)}. Feed observations retain their original timestamps.</p></section>
        <section className={styles.panel}><div className={styles.panelHeading}><h2>Reported allowances</h2><span>At acquisition</span></div><div className={styles.quotas}>{report.quotas.map(q=><div className={styles.quota} key={q.key}><div><h3>{labels[q.key]??q.key}</h3><span><strong>{q.remaining??"Unknown"}</strong> / {q.limit??"?"} remaining</span></div><progress aria-label={`${labels[q.key]??q.key} remaining allowance`} max={q.limit&&q.limit>0?q.limit:1} value={q.remaining??0} /><small>{q.used??"Unknown"} used{!q.consistent?" · Needs review":""}</small></div>)}</div><p className={styles.footnote}>Catalogue and images: one pull per day per the trial email. Reset times and exact trial expiry were not returned.</p></section>
      </div>
      <section className={styles.panel}><div className={styles.tableHeading}><div className={styles.tabs} role="tablist" aria-label="Evidence views"><button role="tab" id="feed-tab" aria-controls="feed-panel" aria-selected={tab==="feeds"} onClick={()=>setTab("feeds")}>Distributor feeds <span>{report.feeds.length}</span></button><button role="tab" id="history-tab" aria-controls="history-panel" aria-selected={tab==="history"} onClick={()=>setTab("history")}>Connection history <span>{report.runs.length}</span></button></div>{tab==="feeds"&&<label className={styles.search}><span>Find distributor</span><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search distributor" /></label>}</div>
      {tab==="feeds"?<div role="tabpanel" id="feed-panel" aria-labelledby="feed-tab"><p className={styles.tableNote}>Provider timestamps are shown as supplied. A missing timezone prevents an exact freshness calculation.</p><div className={styles.tableScroll}><table><thead><tr><th>Distributor</th><th>Provider timestamp</th><th>Source role</th><th>Time basis</th></tr></thead><tbody>{feeds.map(feed=><tr key={feed.code}><td>{feed.code}</td><td className={styles.mono}>{feed.reportedAt??"Not supplied"}</td><td>{feed.source??"Unknown"}</td><td><span className={styles.softBadge}>{feed.timeZoneKnown?"Timezone supplied":"Timezone unspecified"}</span></td></tr>)}</tbody></table></div>{feeds.length===0&&<p className={styles.empty}>No distributors match “{query}”.</p>}<p className={styles.footnote}>{feeds.length} of {report.feeds.length} distributors · Listing a feed does not verify its underlying records.</p></div>:<div role="tabpanel" id="history-panel" aria-labelledby="history-tab"><p className={styles.tableNote}>Historical results are retained. An expected rejection is a successful negative test.</p><div className={styles.tableScroll}><table><thead><tr><th>Test</th><th>Acquired at</th><th>HTTP</th><th>Outcome</th></tr></thead><tbody>{report.runs.map(run=><tr key={run.id}><td>{run.label}</td><td className={styles.mono}>{utc(run.acquiredAt)}</td><td>{run.httpStatus}</td><td><span className={run.httpStatus===run.expectedStatus?styles.resultPass:styles.resultFail}>{run.httpStatus===run.expectedStatus?"Expected response":"Failed authentication"}</span></td></tr>)}</tbody></table></div></div>}
      </section>
      <footer className={styles.footer}><span>Endpoint: <code>GET {report.endpoint}</code></span><details><summary>Evidence fingerprint</summary><code>{report.responseHash}</code><p>SHA-256 of the retained provider response. Private source credentials and raw response files are excluded from this report.</p></details><a href="/tervory">Back to Tervory</a></footer>
    </div>
  </main>;
}
