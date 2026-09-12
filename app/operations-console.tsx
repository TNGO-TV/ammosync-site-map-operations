"use client";

import { useEffect, useMemo, useState } from "react";
import styles from "./operations-console.module.css";

export type OperationsBuyback = {
  id: string;
  customerName?: string;
  manufacturer: string;
  mpn: string;
  quantity: number;
  status: string;
  indicativeTotalCents: number;
  offerTotalCents?: number | null;
  settlementMethod?: string | null;
  payoutDueAt?: string | null;
  reviewNote?: string | null;
  createdAt: string;
};

export type OperationsConsoleProps = {
  buybacks: OperationsBuyback[];
  busy: string;
  operator?: { displayName?: string } | string;
  onOffer: (id: string) => void | Promise<void>;
  onReject: (id: string, reason: string) => void | Promise<void>;
  onInspect: (id: string) => void | Promise<void>;
  onReleaseCash: (id: string) => void | Promise<void>;
  onOpenActivity: () => void;
  onOpenTestCase: () => void;
};

type LaunchReadiness = {
  readyForPilot: boolean;
  integration: {
    runtimeMode: string;
    providers: Array<{ key: string; label: string; status: "READY" | "SIMULATION" | "NOT_CONFIGURED" | "NOT_IMPLEMENTED" | "NOT_CERTIFIED"; requiredForArizonaPilot: boolean }>;
  };
  operationalGates: Array<{ key: string; label: string; status: "READY" | "BLOCKED"; evidence: string }>;
};

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const statusCopy: Record<string, { label: string; detail: string }> = {
  REVIEW_PENDING: { label: "Review pending", detail: "Four Peaks review and firm test offer required." },
  OFFERED: { label: "Offer issued", detail: "Waiting for the customer to accept or decline in the member experience." },
  ACCEPTED: { label: "Accepted", detail: "Customer acceptance recorded; inspection hand-off is being prepared." },
  INSPECTION_PENDING: { label: "Inspection pending", detail: "Confirm sealed units, create the quarantine receipt, release customer custody, and schedule test settlement." },
  PAYOUT_SCHEDULED: { label: "Cash scheduled", detail: "Custody is released; the simulated cash entry is ready to post." },
  SETTLED: { label: "Settled", detail: "Simulated settlement and custody release are complete." },
  DECLINED: { label: "Declined", detail: "The offer was declined. No inventory was released." },
  CANCELLED: { label: "Cancelled", detail: "The workflow ended without settlement." },
  EXPIRED: { label: "Expired", detail: "The offer expired without customer acceptance." },
};

const priority: Record<string, number> = {
  REVIEW_PENDING: 0,
  INSPECTION_PENDING: 1,
  PAYOUT_SCHEDULED: 2,
  ACCEPTED: 3,
  OFFERED: 4,
  SETTLED: 5,
  DECLINED: 6,
  CANCELLED: 7,
  EXPIRED: 8,
};

function formatMoney(cents: number) {
  return money.format(cents / 100);
}

function formatTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function statusClass(status: string) {
  if (status === "SETTLED") return styles.complete;
  if (["DECLINED", "CANCELLED", "EXPIRED"].includes(status)) return styles.terminal;
  if (status === "PAYOUT_SCHEDULED") return styles.cash;
  if (status === "INSPECTION_PENDING" || status === "ACCEPTED") return styles.inspection;
  if (status === "OFFERED") return styles.waiting;
  return styles.review;
}

export function OperationsConsole({
  buybacks,
  busy,
  operator,
  onOffer,
  onReject,
  onInspect,
  onReleaseCash,
  onOpenActivity,
  onOpenTestCase,
}: OperationsConsoleProps) {
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [launchReadiness, setLaunchReadiness] = useState<LaunchReadiness | null>(null);
  const [launchReadinessError, setLaunchReadinessError] = useState(false);
  useEffect(() => {
    let active = true;
    void fetch("/api/operations/launch-readiness", { headers: { accept: "application/json" }, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("readiness unavailable");
        return await response.json() as LaunchReadiness;
      })
      .then((readiness) => { if (active) setLaunchReadiness(readiness); })
      .catch(() => { if (active) setLaunchReadinessError(true); });
    return () => { active = false; };
  }, []);
  const orderedBuybacks = useMemo(() => [...buybacks].sort((a, b) => {
    const statusOrder = (priority[a.status] ?? 99) - (priority[b.status] ?? 99);
    return statusOrder || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  }), [buybacks]);

  const metrics = {
    review: buybacks.filter((item) => item.status === "REVIEW_PENDING").length,
    waiting: buybacks.filter((item) => item.status === "OFFERED").length,
    inspection: buybacks.filter((item) => ["ACCEPTED", "INSPECTION_PENDING"].includes(item.status)).length,
    cashCents: buybacks
      .filter((item) => item.status === "PAYOUT_SCHEDULED")
      .reduce((total, item) => total + (item.offerTotalCents ?? item.indicativeTotalCents), 0),
  };

  const operatorName = typeof operator === "string" ? operator : operator?.displayName;

  return (
    <section className={styles.console} aria-labelledby="operations-title">
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Four Peaks · internal test operations</p>
          <h1 id="operations-title">Operations queue.</h1>
          <p>Review offers, confirm custody events, and post simulated settlement states from one controlled workspace.</p>
        </div>
        <div className={styles.operator}>
          <span>{operatorName?.slice(0, 1).toUpperCase() || "O"}</span>
          <div><small>ACTIVE OPERATOR</small><strong>{operatorName || "Four Peaks test operator"}</strong></div>
          <b>TEST</b>
        </div>
      </header>

      <div className={styles.boundaryBanner}>
        <span aria-hidden="true">FP</span>
        <div>
          <strong>Role boundary: warehouse and merchant operations</strong>
          <p>Operations actions now require the permanent owner-controlled operator role. Other members remain customers; production provider instructions stay fail-closed until the Arizona launch gate passes.</p>
        </div>
        <b>NO CUSTOMER ACCEPTANCE CONTROL</b>
      </div>

      <section className={styles.metrics} aria-label="Buyback queue summary">
        <article><small>NEEDS REVIEW</small><strong>{metrics.review}</strong><span>Firm test offer required</span></article>
        <article><small>WITH CUSTOMER</small><strong>{metrics.waiting}</strong><span>Operator action paused</span></article>
        <article><small>INSPECTION</small><strong>{metrics.inspection}</strong><span>Custody verification queue</span></article>
        <article><small>SIMULATED CASH DUE</small><strong>{formatMoney(metrics.cashCents)}</strong><span>No real withdrawal instruction</span></article>
      </section>

      <div className={styles.workspace}>
        <section className={styles.queue} aria-labelledby="buyback-queue-title">
          <header className={styles.sectionHeader}>
            <div><p className={styles.eyebrow}>Primary workflow</p><h2 id="buyback-queue-title">Buyback operations</h2></div>
            <span>{buybacks.length} total records</span>
          </header>

          <div className={styles.buybackList} aria-live="polite">
            {orderedBuybacks.length === 0 && (
              <div className={styles.emptyQueue}>
                <span>✓</span><strong>Queue clear.</strong><p>New customer buyback requests will appear here for Four Peaks review.</p>
              </div>
            )}

            {orderedBuybacks.map((item) => {
              const copy = statusCopy[item.status] ?? { label: item.status.replaceAll("_", " "), detail: "Recorded workflow state." };
              const actionBusy = busy.endsWith(item.id);
              const value = item.offerTotalCents ?? item.indicativeTotalCents;
              return (
                <article className={styles.buybackCard} key={item.id}>
                  <header>
                    <div className={styles.identity}>
                      <span>{item.manufacturer}</span>
                      <strong>{item.mpn}</strong>
                      <small>{item.customerName || "Shared test member"} · {item.id.slice(0, 12)}</small>
                    </div>
                    <b className={`${styles.status} ${statusClass(item.status)}`}><i />{copy.label}</b>
                  </header>

                  <div className={styles.cardBody}>
                    <div className={styles.valueBlock}>
                      <small>{item.offerTotalCents != null ? "FIRM TEST OFFER" : "INDICATIVE BASIS"}</small>
                      <strong>{formatMoney(value)}</strong>
                      <span>{item.quantity} sealed {item.quantity === 1 ? "box" : "boxes"}</span>
                    </div>
                    <dl>
                      <div><dt>Submitted</dt><dd>{formatTime(item.createdAt)}</dd></div>
                      <div><dt>Settlement</dt><dd>{item.settlementMethod || "Not selected"}</dd></div>
                      <div><dt>Cash due</dt><dd>{item.payoutDueAt ? formatTime(item.payoutDueAt) : "Not scheduled"}</dd></div>
                    </dl>
                  </div>

                  <div className={styles.stateNarrative}><span>{copy.label}</span><p>{copy.detail}</p></div>
                  {item.reviewNote && <blockquote><strong>REVIEW NOTE</strong><p>{item.reviewNote}</p></blockquote>}

                  <footer>
                    {item.status === "REVIEW_PENDING" && (
                      <div className={styles.reviewActions}>
                        <label>
                          <span>Reason required only when declining</span>
                          <input
                            value={rejectionReasons[item.id] ?? ""}
                            onChange={(event) => setRejectionReasons((current) => ({ ...current, [item.id]: event.target.value }))}
                            maxLength={500}
                            placeholder="Example: sealed quantity needs correction"
                          />
                        </label>
                        <button className={styles.rejectButton} type="button" disabled={Boolean(busy) || (rejectionReasons[item.id]?.trim().length ?? 0) < 3} onClick={() => void onReject(item.id, rejectionReasons[item.id].trim())}>
                          Decline request
                        </button>
                        <button type="button" disabled={Boolean(busy)} onClick={() => void onOffer(item.id)}>
                          {actionBusy ? "Processing…" : "Issue firm test offer"}<span>→</span>
                        </button>
                      </div>
                    )}
                    {item.status === "INSPECTION_PENDING" && (
                      <button type="button" disabled={Boolean(busy)} onClick={() => void onInspect(item.id)}>
                        {actionBusy ? "Confirming…" : "Confirm inspection & release custody"}<span>→</span>
                      </button>
                    )}
                    {item.status === "PAYOUT_SCHEDULED" && (
                      <button type="button" disabled={Boolean(busy)} onClick={() => void onReleaseCash(item.id)}>
                        {actionBusy ? "Posting simulation…" : "Simulate payout release · test only"}<span>→</span>
                      </button>
                    )}
                    {item.status === "OFFERED" && <p className={styles.waitMessage}>Waiting for customer response—no operations action available.</p>}
                    {item.status === "ACCEPTED" && <p className={styles.waitMessage}>Acceptance recorded. Awaiting transition into the inspection queue.</p>}
                    {["SETTLED", "DECLINED", "CANCELLED", "EXPIRED"].includes(item.status) && <p className={styles.waitMessage}>Terminal record—no further operator action.</p>}
                  </footer>
                </article>
              );
            })}
          </div>
        </section>

        <aside className={styles.sideRail}>
          <section className={styles.secondaryQueue}>
            <header><div><small>ILLUSTRATIVE QUEUE</small><strong>Supplier sourcing / POs</strong></div><b>03</b></header>
            <article><span>SR-1042</span><div><strong>Exact-SKU source request</strong><small>Supplier evidence requested</small></div><b>OPEN</b></article>
            <article><span>PO-0088</span><div><strong>Norma pilot replenishment</strong><small>Draft quantities · no submission</small></div><b>DRAFT</b></article>
            <article><span>ASN-0014</span><div><strong>Inbound lot mapping</strong><small>Awaiting illustrative pack data</small></div><b>GATED</b></article>
          </section>

          <section className={styles.secondaryQueue}>
            <header><div><small>ILLUSTRATIVE QUEUE</small><strong>Range allocations</strong></div><b>02</b></header>
            <article><span>RA-041</span><div><strong>Member → range request</strong><small>Recipient confirmation pending</small></div><b>REVIEW</b></article>
            <article><span>RA-039</span><div><strong>Custody hand-off</strong><small>Demo reconciliation ready</small></div><b>READY</b></article>
          </section>

          <section className={styles.secondaryQueue}>
            <header><div><small>ILLUSTRATIVE QUEUE</small><strong>Group buys</strong></div><b>02</b></header>
            <article><span>GB-021</span><div><strong>Range-day 9mm group</strong><small>3 / 5 illustrative members</small></div><b>OPEN</b></article>
            <article><span>GB-018</span><div><strong>Principal offer batch</strong><small>Price confirmation required</small></div><b>GATED</b></article>
          </section>

          <section className={styles.readiness}>
            <header><small>ARIZONA LAUNCH CONTROL</small><strong>{launchReadiness?.readyForPilot ? "Pilot gate passed" : "Fail-closed readiness"}</strong></header>
            {!launchReadiness && !launchReadinessError && <div><span><i className={styles.simulated} />Loading verified launch state</span><b>CHECKING</b></div>}
            {launchReadinessError && <div><span><i />Launch-readiness service unavailable</span><b>BLOCKED</b></div>}
            {launchReadiness?.operationalGates.map((gate) => (
              <div key={gate.key} title={gate.evidence}><span><i className={gate.status === "READY" ? styles.ready : ""} />{gate.label}</span><b>{gate.status}</b></div>
            ))}
            {launchReadiness?.integration.providers.filter((provider) => provider.requiredForArizonaPilot).map((provider) => (
              <div key={provider.key}><span><i className={provider.status === "READY" ? styles.ready : provider.status === "SIMULATION" ? styles.simulated : ""} />{provider.label}</span><b>{provider.status}</b></div>
            ))}
          </section>
        </aside>
      </div>

      <footer className={styles.footer}>
        <div><strong>Need the audit story?</strong><span>Open the persistent event journal or rerun the complete test case.</span></div>
        <div><button type="button" onClick={onOpenActivity}>Open activity</button><button type="button" onClick={onOpenTestCase}>Open test case <span>→</span></button></div>
      </footer>
    </section>
  );
}

export default OperationsConsole;
