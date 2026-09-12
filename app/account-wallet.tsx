"use client";

import { useState } from "react";
import styles from "./account-wallet.module.css";

export type AccountWalletProps = {
  customerName: string;
  email: string;
  storeCreditCents: number;
  cashPendingCents: number;
  cashAvailableCents: number;
  payoutDelayDays: number;
  ledgerEntries: Array<{
    id: string;
    entryType: string;
    bucket: string;
    amountDeltaCents: number;
    buybackId?: string | null;
    orderId?: string | null;
    createdAt: string;
  }>;
  recentOrder?: {
    id: string;
    manufacturer: string;
    productName?: string;
    mpn: string;
    quantity: number;
    fulfillment: "STORAGE" | "PICKUP";
    status: string;
    createdAt: string;
  } | null;
  onShop: () => void;
  onWithdraw: () => void;
};

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

function money(cents: number) {
  return currency.format(cents / 100);
}

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "AS";
}

function ledgerLabel(entryType: string) {
  const labels: Record<string, string> = {
    BUYBACK_CREDIT: "Buyback credit posted",
    PURCHASE_DEBIT: "AmmoSync purchase",
    CASH_SCHEDULED: "Cash payout scheduled",
    CASH_PENDING_RELEASED: "Pending cash released",
    CASH_AVAILABLE: "Cash available",
  };
  return labels[entryType] ?? entryType.replaceAll("_", " ").toLowerCase();
}

function ledgerBucket(bucket: string) {
  return bucket.replaceAll("_", " ").toLowerCase();
}

const verificationSteps = [
  {
    shortTitle: "Account",
    title: "Account created",
    description: "Email and customer profile captured.",
    passedLabel: "TEST PASSED",
    actionLabel: "account setup",
  },
  {
    shortTitle: "Identity",
    title: "Identity check",
    description: "Ready for an approved identity-verification provider.",
    passedLabel: "DEMO VERIFIED",
    actionLabel: "identity response",
  },
  {
    shortTitle: "Age",
    title: "Age and purchase eligibility",
    description: "Test rule evaluated against the intended purchase and destination.",
    passedLabel: "DEMO ELIGIBLE",
    actionLabel: "eligibility check",
  },
  {
    shortTitle: "Address",
    title: "Address and state",
    description: "Arizona demo address recorded; production validation is not connected.",
    passedLabel: "TEST PASSED",
    actionLabel: "address check",
  },
  {
    shortTitle: "Delivery",
    title: "Delivery eligibility",
    description: "Test destination passed the seeded checkout rule set.",
    passedLabel: "DEMO ELIGIBLE",
    actionLabel: "delivery check",
  },
] as const;

export function AccountWallet({
  customerName,
  email,
  storeCreditCents,
  cashPendingCents,
  cashAvailableCents,
  payoutDelayDays,
  ledgerEntries,
  recentOrder,
  onShop,
  onWithdraw,
}: AccountWalletProps) {
  const walletTotalCents = storeCreditCents + cashPendingCents + cashAvailableCents;
  const policyDays = Math.max(0, Math.round(payoutDelayDays));
  const [verificationStage, setVerificationStage] = useState<number>(verificationSteps.length);
  const verificationComplete = verificationStage === verificationSteps.length;
  const activeVerificationStep = verificationComplete
    ? null
    : verificationSteps[verificationStage];
  const orderAllocated = recentOrder?.status === "ALLOCATED" || recentOrder?.status === "PICKUP_RESERVED";
  const orderTimestamp = recentOrder
    ? new Date(recentOrder.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
    : "AWAITING FIRST TEST ORDER";

  function replaySignupDemo() {
    setVerificationStage(0);
  }

  function advanceSignupDemo() {
    setVerificationStage((stage) => Math.min(verificationSteps.length, stage + 1));
  }

  return (
    <section className={styles.wallet} aria-labelledby="wallet-title">
      <header className={styles.hero}>
        <div className={styles.heroIdentity}>
          <div className={styles.avatar} aria-hidden="true">{initials(customerName)}</div>
          <div>
            <p>AMMOSYNC ACCOUNT</p>
            <h1 id="wallet-title">{customerName}</h1>
            <span>{email}</span>
          </div>
        </div>
        <div className={`${styles.demoStatus} ${verificationComplete ? "" : styles.demoStatusActive}`} aria-live="polite">
          <i aria-hidden="true" />
          <span>
            <b>{verificationComplete ? "DEMO VERIFIED" : "SIGNUP REPLAY"}</b>
            {verificationComplete ? "Integration-ready test account" : activeVerificationStep?.title}
          </span>
        </div>
      </header>

      <div className={styles.walletSummary}>
        <div className={styles.totalBalance}>
          <span>TOTAL WALLET POSITION</span>
          <strong>{money(walletTotalCents)}</strong>
          <small>Credit, pending cash and available cash shown separately below</small>
        </div>
        <div className={styles.walletActions}>
          <button className={styles.shopButton} type="button" onClick={onShop}>
            Use credit to shop <span aria-hidden="true">→</span>
          </button>
          <button
            className={styles.withdrawButton}
            type="button"
            onClick={onWithdraw}
            disabled={cashAvailableCents <= 0}
          >
            Withdraw available cash
          </button>
        </div>
      </div>

      <div className={styles.balanceGrid} aria-label="Wallet balances">
        <article className={styles.creditBalance}>
          <header><span aria-hidden="true">◆</span><b>AMMOSYNC CREDIT</b></header>
          <strong>{money(storeCreditCents)}</strong>
          <p>Allocated for eligible purchases on AmmoSync. This is not withdrawable cash.</p>
          <small>AVAILABLE IMMEDIATELY IN THIS DEMO</small>
        </article>
        <article>
          <header><span aria-hidden="true">◷</span><b>PENDING CASH</b></header>
          <strong>{money(cashPendingCents)}</strong>
          <p>Approved buyback proceeds still inside the configured payout waiting period.</p>
          <small>{policyDays}-DAY DEMO PAYOUT POLICY</small>
        </article>
        <article className={styles.cashBalance}>
          <header><span aria-hidden="true">↓</span><b>AVAILABLE TO WITHDRAW</b></header>
          <strong>{money(cashAvailableCents)}</strong>
          <p>Demo cash balance that has completed the configured waiting period.</p>
          <small>{cashAvailableCents > 0 ? "WITHDRAWAL ACTION AVAILABLE" : "NO CASH AVAILABLE"}</small>
        </article>
      </div>

      <p className={styles.balanceDisclosure}>
        All balances and movements on this working model are simulated. No bank account,
        stored-value account, card program or money movement is active.
      </p>

      <section className={styles.ledgerPanel} aria-labelledby="wallet-ledger-title">
        <header className={styles.sectionHeader}>
          <div>
            <p>APPEND-ONLY VALUE JOURNAL</p>
            <h2 id="wallet-ledger-title">Wallet ledger</h2>
          </div>
          <span>{ledgerEntries.length} TEST {ledgerEntries.length === 1 ? "ENTRY" : "ENTRIES"}</span>
        </header>
        {ledgerEntries.length > 0 ? (
          <div className={styles.ledgerRows}>
            {ledgerEntries.slice(0, 12).map((entry) => {
              const reference = entry.orderId ?? entry.buybackId;
              return (
                <article key={entry.id}>
                  <span className={entry.amountDeltaCents > 0 ? styles.ledgerCredit : styles.ledgerDebit} aria-hidden="true">
                    {entry.amountDeltaCents > 0 ? "+" : "−"}
                  </span>
                  <div>
                    <strong>{ledgerLabel(entry.entryType)}</strong>
                    <small>{ledgerBucket(entry.bucket)}{reference ? ` · ${reference.slice(0, 12)}` : ""}</small>
                  </div>
                  <b className={entry.amountDeltaCents > 0 ? styles.ledgerPositive : styles.ledgerNegative}>
                    {entry.amountDeltaCents > 0 ? "+" : "−"}{money(Math.abs(entry.amountDeltaCents))}
                  </b>
                  <time>{new Date(entry.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time>
                </article>
              );
            })}
          </div>
        ) : (
          <div className={styles.ledgerEmpty}><strong>No wallet movements yet.</strong><span>Buyback credits, scheduled cash and AmmoSync Credit purchases will appear here.</span></div>
        )}
        <p className={styles.ledgerDisclosure}>Demo ledger only. Entries are persisted in integer cents; they do not represent bank deposits or real money movement.</p>
      </section>

      <div className={styles.accountGrid}>
        <section className={styles.verificationPanel} aria-labelledby="verification-title">
          <header className={styles.sectionHeader}>
            <div>
              <p>ACCOUNT ONBOARDING</p>
              <h2 id="verification-title">Verification lifecycle</h2>
            </div>
            <div className={styles.verificationHeaderActions}>
              <span>{verificationStage}/5 TEST STEPS</span>
              <button type="button" onClick={replaySignupDemo}>Replay signup demo</button>
            </div>
          </header>

          <ol className={styles.signupJourney} aria-label="Demo signup progress">
            {verificationSteps.map((step, index) => {
              const isPassed = index < verificationStage;
              const isCurrent = index === verificationStage;
              return (
                <li
                  className={isPassed ? styles.journeyPassed : isCurrent ? styles.journeyCurrent : ""}
                  key={step.shortTitle}
                  aria-current={isCurrent ? "step" : undefined}
                >
                  <span aria-hidden="true">{isPassed ? "✓" : index + 1}</span>
                  <b>{step.shortTitle}</b>
                </li>
              );
            })}
            <li
              className={verificationComplete ? styles.journeyPassed : ""}
              aria-current={verificationComplete ? "step" : undefined}
            >
              <span aria-hidden="true">{verificationComplete ? "✓" : 6}</span>
              <b>Verified</b>
            </li>
          </ol>

          <div className={`${styles.verificationRunner} ${verificationComplete ? styles.runnerComplete : ""}`} aria-live="polite">
            {verificationComplete ? (
              <>
                <span className={styles.runnerIcon} aria-hidden="true">✓</span>
                <div>
                  <small>DEMO COMPLETE</small>
                  <strong>Verified account state reached</strong>
                  <p>The shared team review begins here. Replay the flow to explore every simulated step.</p>
                </div>
              </>
            ) : (
              <>
                <span className={styles.runnerIcon} aria-hidden="true">{verificationStage + 1}</span>
                <div>
                  <small>SIMULATION STEP {verificationStage + 1} OF 5</small>
                  <strong>{activeVerificationStep?.title}</strong>
                  <p>This advances local demo state only. No verification provider or external API is called.</p>
                </div>
                <button type="button" onClick={advanceSignupDemo}>
                  Simulate {activeVerificationStep?.actionLabel} <span aria-hidden="true">→</span>
                </button>
              </>
            )}
          </div>

          <ol className={styles.verificationList}>
            {verificationSteps.map((step, index) => {
              const isPassed = index < verificationStage;
              const isCurrent = index === verificationStage;
              return (
                <li
                  className={isPassed ? styles.verificationPassed : isCurrent ? styles.verificationCurrent : styles.verificationWaiting}
                  key={step.title}
                  aria-current={isCurrent ? "step" : undefined}
                >
                  <span aria-hidden="true">{isPassed ? "✓" : String(index + 1).padStart(2, "0")}</span>
                  <div><b>{step.title}</b><p>{step.description}</p></div>
                  <small>{isPassed ? step.passedLabel : isCurrent ? "CURRENT STEP" : "WAITING"}</small>
                </li>
              );
            })}
          </ol>

          <div className={styles.verificationNotice} role="note">
            <b>TEST VERIFICATION ONLY</b>
            <p>
              These states demonstrate the intended integration and review flow. They are
              not a real identity check, legal determination, delivery approval or substitute
              for transaction-specific compliance controls.
            </p>
          </div>
        </section>

        <aside className={styles.payoutPanel} aria-labelledby="payout-title">
          <div className={styles.policyBadge}>{policyDays} DAYS</div>
          <p>BUYBACK PAYOUT POLICY</p>
          <h2 id="payout-title">Credit now. Cash after review.</h2>
          <p className={styles.payoutCopy}>
            In the proposed workflow, a completed buyback can be allocated immediately as
            AmmoSync Credit. Customers choosing cash wait for the configured payout event.
          </p>
          <div className={styles.payoutFlow} aria-label="Proposed payout sequence">
            <span><b>01</b> Buyback accepted</span>
            <i aria-hidden="true">→</i>
            <span><b>02</b> Inspection and review</span>
            <i aria-hidden="true">→</i>
            <span><b>03</b> Cash becomes available</span>
          </div>
          <small>
            The current demonstration policy is {policyDays} days. Operations can configure
            this to 14, 30 or another approved period before launch.
          </small>
        </aside>
      </div>

      <section className={styles.cardConcept} aria-labelledby="card-title">
        <div className={styles.cardVisual} aria-hidden="true">
          <div className={styles.cardTopline}>
            <span><b>AMMO</b>SYNC</span>
            <em>PROGRAM CONCEPT</em>
          </div>
          <div className={styles.cardMark}>A</div>
          <div className={styles.cardNumber}>•••• &nbsp; •••• &nbsp; •••• &nbsp; 2048</div>
          <div className={styles.cardFooter}>
            <span>{customerName.toUpperCase()}</span>
            <strong>NOT ACTIVE</strong>
          </div>
        </div>
        <div className={styles.cardCopy}>
          <p>AMMOSYNC CARD EXPLORATION</p>
          <h2 id="card-title">Spend without waiting for a bank transfer.</h2>
          <p>
            The concept is a funded or rewards card connected to eligible wallet value,
            reducing payout friction while keeping every movement visible in the account ledger.
          </p>
          <ul>
            <li><span aria-hidden="true">✓</span> Potential access to eligible rewards or wallet value</li>
            <li><span aria-hidden="true">✓</span> Transaction alerts and card controls in one account</li>
            <li><span aria-hidden="true">✓</span> Clear separation between store credit and cash</li>
          </ul>
          <div className={styles.cardWarning} role="note">
            <b>PROGRAM CONCEPT — SPONSOR BANK / ISSUER REQUIRED, NOT ACTIVE</b>
            <span>
              Product structure, eligibility, custody of funds, disclosures and regulatory
              obligations remain subject to qualified counsel and approved financial partners.
            </span>
          </div>
        </div>
      </section>

      <section className={styles.deliveryPanel} aria-labelledby="delivery-title">
        <header className={styles.sectionHeader}>
          <div>
            <p>RECENT FULFILLMENT</p>
            <h2 id="delivery-title">Delivery timeline</h2>
          </div>
          <span>{recentOrder ? `TEST ORDER ${recentOrder.id.slice(0, 12)}` : "NO RECENT TEST ORDER"}</span>
        </header>
        <ol className={styles.deliveryTimeline}>
          <li className={recentOrder ? styles.completeStep : styles.activeStep}>
            <span aria-hidden="true">{recentOrder ? "✓" : "01"}</span>
            <div><b>{recentOrder ? "Order confirmed" : "Create a test order"}</b><p>{recentOrder ? `${recentOrder.manufacturer} ${recentOrder.productName ?? "exact SKU"} · SKU ${recentOrder.mpn} · ${recentOrder.quantity} boxes` : "Select exact inventory, issue a server quote and choose storage or pickup."}</p><small>{orderTimestamp}</small></div>
          </li>
          <li className={recentOrder ? styles.completeStep : ""}>
            <span aria-hidden="true">{recentOrder ? "✓" : "02"}</span>
            <div><b>Authorization recorded</b><p>{recentOrder ? "The selected demo payment rail created an auditable authorization event." : "Waiting for a successful test authorization."}</p><small>{recentOrder ? "RECORDED" : "PENDING"}</small></div>
          </li>
          <li className={orderAllocated ? styles.completeStep : recentOrder ? styles.activeStep : ""}>
            <span aria-hidden="true">{orderAllocated ? "✓" : "03"}</span>
            <div><b>Warehouse allocation</b><p>{orderAllocated ? `Inventory ${recentOrder?.fulfillment === "STORAGE" ? "added to sealed custody" : "reserved for pickup"}.` : "Capture must succeed before inventory or wallet value moves."}</p><small>{orderAllocated ? recentOrder?.status : recentOrder ? "CURRENT STEP" : "PENDING"}</small></div>
          </li>
          <li className={orderAllocated ? styles.activeStep : ""} aria-current={orderAllocated ? "step" : undefined}>
            <span aria-hidden="true">04</span>
            <div><b>Next fulfillment instruction</b><p>{orderAllocated ? "Choose continued storage, pickup, or a future RangeSync delivery workflow." : "Available after successful warehouse allocation."}</p><small>{orderAllocated ? "NEXT DECISION" : "PENDING"}</small></div>
          </li>
        </ol>
        <p className={styles.deliveryDisclosure}>
          The order and allocation states above come from the persistent test account. No ammunition has been shipped and no carrier integration is active.
        </p>
      </section>
    </section>
  );
}
