"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import heroImage from "../public/ammosync-home-hero.png";
import styles from "./public-demo-experience.module.css";

type MarketSignal = "BETTER_OFFERS" | "GREAT_OPPORTUNITY" | "WITHIN_MARKET";
type ExitRoute = "PRIVATE_TRADE" | "BUYBACK" | null;

type DemoProduct = {
  id: string;
  brand: string;
  name: string;
  caliber: string;
  specification: string;
  packSize: number;
  offerCents: number;
  marketCents: number;
  signal: MarketSignal;
  comparison?: string;
};

type DemoSession = {
  stage: number;
  productId: string;
  exitRoute: ExitRoute;
  quoteId: string;
  paymentId: string;
  vaultReceiptId: string;
  exitId: string;
  counterpartyAlias: string;
  settlementId: string;
  failureNotice: string;
};

const STORAGE_KEY = "ammosync-public-full-circle-demo-v1";
const DEMO_QUANTITY = 12;
const COMMISSION_BPS = 300;

const PRODUCTS: DemoProduct[] = [
  {
    id: "norma-9mm-training-demo",
    brand: "Norma",
    name: "Range & Training",
    caliber: "9mm Luger",
    specification: "115 gr FMJ",
    packSize: 50,
    offerCents: 1549,
    marketCents: 1425,
    signal: "BETTER_OFFERS",
    comparison: "A comparable training option is available in this demo from $13.49 per box.",
  },
  {
    id: "federal-9mm-training-demo",
    brand: "Federal",
    name: "American Eagle Training",
    caliber: "9mm Luger",
    specification: "115 gr FMJ",
    packSize: 50,
    offerCents: 1349,
    marketCents: 1425,
    signal: "GREAT_OPPORTUNITY",
  },
  {
    id: "winchester-9mm-training-demo",
    brand: "Winchester",
    name: "USA Training",
    caliber: "9mm Luger",
    specification: "115 gr FMJ",
    packSize: 50,
    offerCents: 1425,
    marketCents: 1425,
    signal: "WITHIN_MARKET",
  },
];

const DEFAULT_SESSION: DemoSession = {
  stage: 0,
  productId: PRODUCTS[0].id,
  exitRoute: null,
  quoteId: "",
  paymentId: "",
  vaultReceiptId: "",
  exitId: "",
  counterpartyAlias: "",
  settlementId: "",
  failureNotice: "",
};

const SIGNAL_LABELS: Record<MarketSignal, string> = {
  BETTER_OFFERS: "Better offers available",
  GREAT_OPPORTUNITY: "Great opportunity",
  WITHIN_MARKET: "Within market price",
};

function money(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

function localId(prefix: string): string {
  const suffix = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()
    : Math.random().toString(36).slice(2, 10).toUpperCase();
  return `${prefix}-${suffix}`;
}

function restoreSession(value: string | null): DemoSession | null {
  if (!value) return null;
  try {
    const candidate = JSON.parse(value) as Partial<DemoSession>;
    const stringKeys: Array<Exclude<keyof DemoSession, "stage" | "exitRoute">> = [
      "productId",
      "quoteId",
      "paymentId",
      "vaultReceiptId",
      "exitId",
      "counterpartyAlias",
      "settlementId",
      "failureNotice",
    ];
    if (
      !Number.isInteger(candidate.stage) ||
      Number(candidate.stage) < 0 ||
      Number(candidate.stage) > 9 ||
      !PRODUCTS.some((product) => product.id === candidate.productId) ||
      ![null, "PRIVATE_TRADE", "BUYBACK"].includes(candidate.exitRoute ?? null) ||
      stringKeys.some((key) => typeof candidate[key] !== "string" || String(candidate[key]).length > 180)
    ) return null;
    const restored = {
      ...DEFAULT_SESSION,
      ...candidate,
      stage: Number(candidate.stage),
      exitRoute: candidate.exitRoute ?? null,
    };
    if (restored.stage >= 1 && !restored.quoteId) return null;
    if (restored.stage >= 3 && !restored.paymentId) return null;
    if (restored.stage >= 4 && !restored.vaultReceiptId) return null;
    if (restored.stage < 5 && restored.exitRoute !== null) return null;
    if (restored.stage >= 5 && (!restored.exitRoute || !restored.exitId)) return null;
    if (restored.stage >= 6 && restored.exitRoute === "PRIVATE_TRADE" && !restored.counterpartyAlias) return null;
    if (restored.stage >= 9 && !restored.settlementId) return null;
    return restored;
  } catch {
    return null;
  }
}

function readStoredSession(): DemoSession | null {
  try {
    return restoreSession(window.sessionStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function writeStoredSession(session: DemoSession): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // The walkthrough remains functional when browser storage is unavailable.
  }
}

function clearStoredSession(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // There is no durable demo state to clear when storage is unavailable.
  }
}

function marketSignalClass(signal: MarketSignal): string {
  if (signal === "GREAT_OPPORTUNITY") return styles.signalOpportunity;
  if (signal === "BETTER_OFFERS") return styles.signalBetter;
  return styles.signalWithin;
}

export function PublicDemoExperience() {
  const [session, setSession] = useState<DemoSession>(DEFAULT_SESSION);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const restored = readStoredSession();
      if (restored) setSession(restored);
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    writeStoredSession(session);
  }, [hydrated, session]);

  const product = PRODUCTS.find((item) => item.id === session.productId) ?? PRODUCTS[0];
  const merchandiseCents = product.offerCents * DEMO_QUANTITY;
  const listingUnitCents = product.marketCents;
  const listingTotalCents = listingUnitCents * DEMO_QUANTITY;
  const commissionCents = Math.round((listingTotalCents * COMMISSION_BPS) / 10_000);
  const sellerProceedsCents = listingTotalCents - commissionCents;

  const stepLabels = useMemo(() => {
    const trade = session.exitRoute === "PRIVATE_TRADE";
    const buyback = session.exitRoute === "BUYBACK";
    return [
      "Select SKU",
      "Dummy quote",
      "Eligibility",
      "Payment hold",
      "Vault receipt",
      trade ? "Private listing" : buyback ? "Buyback offer" : "Exit route",
      trade ? "Buyer match" : buyback ? "Inspection" : "Match / inspect",
      "Funds held",
      "Custody transfer",
      "Settlement",
    ];
  }, [session.exitRoute]);

  const eventLabels = stepLabels.slice(0, Math.max(session.stage + 1, 1));

  function resetDemo(): void {
    clearStoredSession();
    setSession({ ...DEFAULT_SESSION });
  }

  function chooseProduct(productId: string): void {
    if (session.stage !== 0) return;
    setSession((current) => ({ ...current, productId, failureNotice: "" }));
  }

  function advance(nextStage: number, values: Partial<DemoSession> = {}): void {
    setSession((current) => ({
      ...current,
      ...values,
      stage: nextStage,
      failureNotice: "",
    }));
  }

  function chooseExitRoute(exitRoute: Exclude<ExitRoute, null>): void {
    advance(5, {
      exitRoute,
      exitId: localId(exitRoute === "PRIVATE_TRADE" ? "LISTING" : "BUYBACK"),
    });
  }

  function simulateFailedMatch(): void {
    setSession((current) => ({
      ...current,
      stage: 5,
      counterpartyAlias: "",
      failureNotice:
        "The simulated reservation was released in full. No custody or value moved, and the private listing remains available.",
    }));
  }

  function renderStage() {
    switch (session.stage) {
      case 0:
        return (
          <>
            <StageHeading number="01" eyebrow="Selected market item" title="Start with an exact, comparable SKU." />
            <TransactionSummary product={product} quantity={DEMO_QUANTITY} totalCents={merchandiseCents} />
            <p className={styles.stageCopy}>
              This creates an itemized quote inside this browser tab only. No account, stock reservation, or server record is created.
            </p>
            <PrimaryButton onClick={() => advance(1, { quoteId: localId("QUOTE") })}>
              Create dummy quote <span>→</span>
            </PrimaryButton>
          </>
        );
      case 1:
        return (
          <>
            <StageHeading number="02" eyebrow="Quote locked" title="The complete price is visible before commitment." />
            <ReceiptGrid rows={[
              ["Dummy quote", session.quoteId],
              ["Merchandise", money(merchandiseCents)],
              ["Quantity", `${DEMO_QUANTITY} sealed boxes`],
              ["Market indicator", SIGNAL_LABELS[product.signal]],
            ]} />
            <Disclosure>Illustrative USD values only. Taxes, shipping, eligibility and real availability are not calculated.</Disclosure>
            <PrimaryButton onClick={() => advance(2)}>
              Run simulated eligibility <span>→</span>
            </PrimaryButton>
          </>
        );
      case 2:
        return (
          <>
            <StageHeading number="03" eyebrow="Eligibility simulated" title="Verified by AmmoSync. Private to counterparties." />
            <div className={styles.checkList}>
              <CheckRow label="Identity and age gate" value="SIMULATED PASS" />
              <CheckRow label="Destination policy gate" value="SIMULATED PASS" />
              <CheckRow label="Customer terms" value="SIMULATED ACCEPTED" />
            </div>
            <Disclosure>
              In a live workflow, AmmoSync would retain the compliance evidence. A private buyer or seller would see only “Verified participant.”
            </Disclosure>
            <PrimaryButton onClick={() => advance(3, { paymentId: localId("PAY") })}>
              Authorize dummy payment <span>→</span>
            </PrimaryButton>
          </>
        );
      case 3:
        return (
          <>
            <StageHeading number="04" eyebrow="Simulated payment hold" title="Payment is controlled by AmmoSync, never by the counterparty." />
            <ReceiptGrid rows={[
              ["Dummy authorization", session.paymentId],
              ["Amount held", money(merchandiseCents)],
              ["Card data collected", "NONE"],
              ["Real funds moved", "NO"],
            ]} />
            <Disclosure>No PAN, CVV, bank account or payment credential is requested or stored in this demo.</Disclosure>
            <PrimaryButton onClick={() => advance(4, { vaultReceiptId: localId("VAULT") })}>
              Allocate to the dummy Vault <span>→</span>
            </PrimaryButton>
          </>
        );
      case 4:
        return (
          <>
            <StageHeading number="05" eyebrow="Vault position created" title="The position is ready to hold, buy back, or trade." />
            <ReceiptGrid rows={[
              ["Vault receipt", session.vaultReceiptId],
              ["Position", `${DEMO_QUANTITY} sealed boxes`],
              ["Custody", "AMMOSYNC CONTROLLED"],
              ["Real inventory moved", "NO"],
            ]} />
            <div className={styles.exitChoices}>
              <button type="button" onClick={() => chooseExitRoute("PRIVATE_TRADE")}>
                <span>Recommended demo route</span>
                <strong>Private Counterparty Trade</strong>
                <small>List Vault-held boxes without meeting or identifying either party.</small>
              </button>
              <button type="button" onClick={() => chooseExitRoute("BUYBACK")}>
                <span>Alternate route</span>
                <strong>AmmoSync Buyback</strong>
                <small>Request an illustrated offer, inspection and settlement.</small>
              </button>
            </div>
          </>
        );
      case 5:
        return session.exitRoute === "PRIVATE_TRADE" ? (
          <>
            <StageHeading number="06" eyebrow="Private listing staged" title="The market sees inventory—not the owner." />
            <ReceiptGrid rows={[
              ["Private listing", session.exitId],
              ["Seller label", "VERIFIED PRIVATE SELLER"],
              ["Ask", `${money(listingUnitCents)} × ${DEMO_QUANTITY}`],
              ["3% commission", money(commissionCents)],
              ["Seller proceeds", money(sellerProceedsCents)],
            ]} />
            {session.failureNotice && <p className={styles.safeNotice}>{session.failureNotice}</p>}
            <Disclosure>No name, member ID, contact detail, payment detail or exact custody location appears in the listing.</Disclosure>
            <PrimaryButton onClick={() => advance(6, { counterpartyAlias: `PRIVATE-BUYER-${localId("V").slice(-4)}` })}>
              Simulate a verified buyer match <span>→</span>
            </PrimaryButton>
          </>
        ) : (
          <>
            <StageHeading number="06" eyebrow="Dummy buyback offer" title="A transparent exit price is presented." />
            <ReceiptGrid rows={[
              ["Buyback request", session.exitId],
              ["Indicative unit value", money(product.marketCents - 75)],
              ["Indicative total", money((product.marketCents - 75) * DEMO_QUANTITY)],
              ["Real offer", "NO"],
            ]} />
            <PrimaryButton onClick={() => advance(6)}>
              Simulate custody inspection <span>→</span>
            </PrimaryButton>
          </>
        );
      case 6:
        return session.exitRoute === "PRIVATE_TRADE" ? (
          <>
            <StageHeading number="07" eyebrow="Counterparty matched" title="Both sides are verified. Neither side is identified." />
            <div className={styles.counterparties}>
              <CounterpartyCard title="Your position" label="VERIFIED SELLER" />
              <span className={styles.matchLink}>AMMOSYNC<br />MATCH</span>
              <CounterpartyCard title="Private counterparty" label={session.counterpartyAlias} />
            </div>
            <div className={styles.secondaryActions}>
              <button type="button" onClick={simulateFailedMatch}>Simulate failed match</button>
              <PrimaryButton onClick={() => advance(7)}>
                Secure dummy buyer funds <span>→</span>
              </PrimaryButton>
            </div>
          </>
        ) : (
          <>
            <StageHeading number="07" eyebrow="Inspection simulated" title="Sealed quantity and exact SKU are confirmed." />
            <div className={styles.checkList}>
              <CheckRow label="Exact SKU" value="MATCHED" />
              <CheckRow label="Sealed quantity" value={`${DEMO_QUANTITY} CONFIRMED`} />
              <CheckRow label="Custody exception" value="NONE" />
            </div>
            <PrimaryButton onClick={() => advance(7)}>
              Reserve dummy settlement <span>→</span>
            </PrimaryButton>
          </>
        );
      case 7:
        return (
          <>
            <StageHeading number="08" eyebrow="Value secured" title="Custody cannot transfer until the value side is protected." />
            <ReceiptGrid rows={session.exitRoute === "PRIVATE_TRADE" ? [
              ["Buyer funds", "SIMULATED HELD"],
              ["Seller proceeds", money(sellerProceedsCents)],
              ["Direct payment", "BLOCKED"],
              ["Self-trade guard", "PASSED"],
            ] : [
              ["Settlement value", money((product.marketCents - 75) * DEMO_QUANTITY)],
              ["Value status", "SIMULATED RESERVED"],
              ["Custody status", "AWAITING RELEASE"],
              ["Real funds", "NONE"],
            ]} />
            <PrimaryButton onClick={() => advance(8)}>
              Transfer dummy custody title <span>→</span>
            </PrimaryButton>
          </>
        );
      case 8:
        return (
          <>
            <StageHeading number="09" eyebrow="Custody reassigned" title="The boxes stay controlled while ownership changes." />
            <div className={styles.transferDiagram}>
              <span>SELLER VAULT</span>
              <i>→</i>
              <b>AMMOSYNC LEDGER</b>
              <i>→</i>
              <span>{session.exitRoute === "PRIVATE_TRADE" ? "BUYER VAULT" : "AMMOSYNC INVENTORY"}</span>
            </div>
            <Disclosure>No meetup, direct shipment, messaging channel or exchange of private details is created.</Disclosure>
            <PrimaryButton onClick={() => advance(9, { settlementId: localId("SETTLED") })}>
              Complete simulated settlement <span>→</span>
            </PrimaryButton>
          </>
        );
      default:
        return (
          <>
            <StageHeading number="10" eyebrow="Full circle complete" title="The transaction closes with two auditable receipts." />
            <div className={styles.finalReceipts}>
              <article>
                <small>Custody receipt</small>
                <strong>{session.exitRoute === "PRIVATE_TRADE" ? "BUYER VAULT CREDITED" : "POSITION RELEASED"}</strong>
                <span>{DEMO_QUANTITY} boxes · exact SKU preserved</span>
              </article>
              <article>
                <small>Value receipt</small>
                <strong>SELLER PROCEEDS CREDITED</strong>
                <span>{session.exitRoute === "PRIVATE_TRADE" ? money(sellerProceedsCents) : money((product.marketCents - 75) * DEMO_QUANTITY)} simulated</span>
              </article>
            </div>
            <ReceiptGrid rows={[
              ["Settlement receipt", session.settlementId],
              ["Counterparty identities shared", "NO"],
              ["Real money or inventory moved", "NO"],
              ["Server record created", "NO"],
            ]} />
            <button type="button" className={styles.completeButton} onClick={resetDemo}>
              Reset and run another dummy transaction
            </button>
          </>
        );
    }
  }

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <a href="#top" className={styles.brand} aria-label="AmmoSync public demo home">
          <span className={styles.brandMark} aria-hidden="true" />
          <strong>Ammo</strong><span>Sync</span>
        </a>
        <nav aria-label="AmmoSync introduction">
          <a href="/dealer-map">Dealer map</a>
          <a href="#how">How it works</a>
          <a href="#market">Fair pricing</a>
          <a href="#trade">Private trade</a>
        </nav>
        <a className={styles.headerAction} href="#market">Explore AmmoSync <span>→</span></a>
      </header>

      <section className={styles.hero} id="top">
        <div className={styles.heroContent}>
          <span className={styles.previewPill}>PUBLIC PRODUCT PREVIEW · MOBILE APP IN DEVELOPMENT</span>
          <p className={styles.eyebrow}>A smarter way to buy ammunition</p>
          <h1>Buy ammo smarter. <em>Trade it easier.</em></h1>
          <p className={styles.heroCopy}>
            Preview how AmmoSync is being built to show fair pricing, connect verified supply, unlock Community Buys, and support anonymous trading of eligible vaulted ammunition for U.S. buyers.
          </p>
          <div className={styles.heroActions}>
            <a className={styles.heroAction} href="#market">Explore AmmoSync <span>→</span></a>
            <a className={styles.heroSecondaryAction} href="#how">See how it works <span>↓</span></a>
          </div>
          <p className={styles.heroNote}><i /> Offers are ranked by price and availability—not advertising spend.</p>
        </div>
        <aside className={styles.heroVisual} aria-label="Illustrative AmmoSync offer">
          <Image src={heroImage} alt="Sealed ammunition cartons arranged in a clean, secure fulfillment setting" priority sizes="(max-width: 1040px) 90vw, 46vw" unoptimized />
          <div className={styles.heroVisualScrim} />
          <div className={styles.heroSignalCard}>
            <small>ILLUSTRATIVE 9MM TRAINING OFFER</small>
            <strong>$13.49 <span>/ box</span></strong>
            <b className={`${styles.signal} ${styles.signalOpportunity}`}>Great opportunity</b>
          </div>
          <div className={styles.heroNeutralCard}>
            <span>✓</span>
            <div><small>NEUTRAL RANKING</small><strong>No paid placement</strong></div>
          </div>
        </aside>
      </section>

      <section className={styles.trustStrip} aria-label="Why buyers can trust AmmoSync">
        <span><i>✓</i><strong>Neutral pricing</strong><small>No paid rankings</small></span>
        <span><i>✓</i><strong>Verified supply</strong><small>Clear product identity</small></span>
        <span><i>✓</i><strong>Buying power</strong><small>Community quantity targets</small></span>
        <span><i>✓</i><strong>Private trade</strong><small>Verified, anonymous parties</small></span>
        <b>BUILT FOR THE U.S. MARKET</b>
      </section>

      <section className={styles.howSection} id="how">
        <div className={styles.sectionHeading}>
          <div>
            <p className={styles.eyebrow}>Simple from the first search</p>
            <h2>From “what should this cost?” to ready to buy.</h2>
          </div>
          <p>AmmoSync makes the decision clear first. The deeper market data is there when you want it.</p>
        </div>
        <div className={styles.howGrid}>
          <article>
            <span>01</span>
            <div><small>FIND IT</small><h3>Search the exact ammo you need.</h3><p>Compare the same caliber, use and box size without bouncing between countless stores.</p></div>
          </article>
          <article>
            <span>02</span>
            <div><small>KNOW IT</small><h3>See one clear price signal.</h3><p>“Great opportunity,” “Within market price,” or “Better offers available” tells you where you stand.</p></div>
          </article>
          <article>
            <span>03</span>
            <div><small>CHOOSE IT</small><h3>Buy, join together, hold, or trade.</h3><p>Choose the path that fits you—without learning a complicated system first.</p></div>
          </article>
        </div>
      </section>

      <section className={styles.marketSection} id="market">
        <div className={styles.sectionHeading}>
          <div>
            <p className={styles.eyebrow}>A fair-price example</p>
            <h2>See better value at a glance.</h2>
          </div>
          <p>Pick an illustrative offer below. AmmoSync explains the value in plain language and points to a comparable option when one is stronger.</p>
        </div>
        <div className={styles.productGrid}>
          {PRODUCTS.map((item) => {
            const selected = item.id === product.id;
            return (
              <button
                type="button"
                key={item.id}
                className={`${styles.productCard} ${selected ? styles.productSelected : ""}`}
                onClick={() => chooseProduct(item.id)}
                disabled={session.stage !== 0}
                aria-pressed={selected}
              >
                <div className={styles.productVisual} aria-hidden="true">
                  <span>{item.brand}</span>
                  <strong>{item.caliber}</strong>
                  <small>{item.packSize} ROUND BOX · DUMMY</small>
                </div>
                <div className={styles.productBody}>
                  <small>{item.brand}</small>
                  <h3>{item.name}</h3>
                  <p>{item.specification} · {item.packSize} rounds</p>
                  <div className={styles.priceRow}>
                    <strong>{money(item.offerCents)}</strong>
                    <span>Illustrative / box</span>
                  </div>
                  <b className={`${styles.signal} ${marketSignalClass(item.signal)}`}>
                    {SIGNAL_LABELS[item.signal]}
                  </b>
                </div>
              </button>
            );
          })}
        </div>
        {product.signal === "BETTER_OFFERS" && (
          <div className={styles.betterOfferNotice}>
            <div>
              <small>NEUTRAL MARKET PROMPT</small>
              <strong>Better offers available</strong>
              <p>{product.comparison}</p>
            </div>
            <button type="button" disabled={session.stage !== 0} onClick={() => chooseProduct(PRODUCTS[1].id)}>
              View comparable option <span>→</span>
            </button>
          </div>
        )}
      </section>

      <section className={styles.featureSection} id="trade">
        <article className={styles.communityCard}>
          <div>
            <p className={styles.eyebrow}>Community Buy</p>
            <h2>Better buying power, without needing a giant crowd.</h2>
            <p>Committed boxes—not a fixed number of people—move the group toward realistic volume pricing.</p>
          </div>
          <div className={styles.communityProgress}>
            <span><small>COMMITTED</small><strong>720 boxes</strong></span>
            <span><small>TARGET</small><strong>1,000 boxes</strong></span>
            <i><b /></i>
            <p><strong>72%</strong> of the illustrative target reached</p>
          </div>
        </article>
        <article className={styles.tradeCard}>
          <p className={styles.eyebrow}>Eligible Vault trade</p>
          <h2>Trade without meeting a stranger.</h2>
          <p>In the live platform, AmmoSync will verify both sides and coordinate the controlled transaction. The buyer and seller will not meet, message, pay, ship to, or identify themselves to one another.</p>
          <div className={styles.tradeParties}>
            <span><i>✓</i><small>SELLER</small><strong>Verified private</strong></span>
            <b>Private to each other.<br />Verified by AmmoSync.</b>
            <span><i>✓</i><small>BUYER</small><strong>Verified private</strong></span>
          </div>
        </article>
      </section>

      <section className={styles.mobileSection} id="mobile">
        <div>
          <p className={styles.eyebrow}>AmmoSync in your pocket</p>
          <h2>Search, buy, manage, and trade from anywhere.</h2>
          <p>The AmmoSync mobile experience is coming. Until launch, explore the browser experience and see exactly how the platform will work.</p>
          <div className={styles.mobileActions}>
            <a href="#demo">Try the browser experience <span>→</span></a>
            <b>Mobile app coming</b>
          </div>
        </div>
        <ul aria-label="Planned mobile capabilities">
          <li><span>⌕</span><div><small>SEARCH</small><strong>Find exact ammunition</strong></div></li>
          <li><span>◎</span><div><small>PRICE SIGNAL</small><strong>Know the value quickly</strong></div></li>
          <li><span>+</span><div><small>COMMUNITY BUY</small><strong>Commit boxes together</strong></div></li>
          <li><span>⇄</span><div><small>PRIVATE TRADE</small><strong>Manage eligible listings</strong></div></li>
        </ul>
      </section>

      <section className={styles.demoSection} id="demo">
        <div className={styles.demoBanner} role="status">
          <span>DUMMY TRANSACTION</span>
          <i />
          <span>NO REAL MONEY</span>
          <i />
          <span>NO INVENTORY MOVE</span>
          <i />
          <span>BROWSER SESSION ONLY</span>
        </div>
        <div className={styles.sectionHeading}>
          <div>
            <p className={styles.eyebrow}>Want to see every step?</p>
            <h2>Try the complete transaction experience.</h2>
          </div>
          <button type="button" className={styles.resetButton} onClick={resetDemo}>↻ Reset demo</button>
        </div>

        <ol className={styles.stepRail} aria-label="Dummy transaction progress">
          {stepLabels.map((label, index) => (
            <li
              key={`${index}-${label}`}
              className={index < session.stage ? styles.stepComplete : index === session.stage ? styles.stepActive : ""}
              aria-current={index === session.stage ? "step" : undefined}
            >
              <span>{index < session.stage ? "✓" : String(index + 1).padStart(2, "0")}</span>
              <small>{label}</small>
            </li>
          ))}
        </ol>

        <div className={styles.demoGrid}>
          <section className={styles.transactionPanel} aria-live="polite">
            <div className={styles.panelBar}>
              <span><i /> LOCAL DEMO SESSION</span>
              <b>STEP {String(session.stage + 1).padStart(2, "0")} / 10</b>
            </div>
            <div className={styles.stageBody}>{renderStage()}</div>
          </section>

          <aside className={styles.ledgerPanel}>
            <div className={styles.privacyShield}>
              <small>COUNTERPARTY PRIVACY SHIELD</small>
              <strong>No meeting.<br />No messaging.<br />No identity exchange.</strong>
              <p>AmmoSync is the controlled layer between verified participants, value and custody.</p>
            </div>
            <div className={styles.localLedger}>
              <div>
                <small>SESSION EVENT LEDGER</small>
                <span>{eventLabels.length} / 10</span>
              </div>
              <ol>
                {eventLabels.map((label, index) => (
                  <li key={`${index}-${label}`} className={index === session.stage ? styles.ledgerCurrent : ""}>
                    <i>{index < session.stage ? "✓" : "•"}</i>
                    <span><strong>{label}</strong><small>{index < session.stage ? "Completed locally" : "Current local step"}</small></span>
                  </li>
                ))}
              </ol>
            </div>
            <p className={styles.storageNote}>
              This ledger is stored only in this tab’s sessionStorage. Resetting or closing the tab removes the simulated transaction.
            </p>
          </aside>
        </div>
      </section>

      <footer className={styles.footer}>
        <span className={styles.brand}><span className={styles.brandMark} aria-hidden="true" /><strong>Ammo</strong><span>Sync</span></span>
        <p>Public product preview for the United States market · All transactions and values in the browser walkthrough are fictitious.</p>
      </footer>
    </main>
  );
}

function StageHeading({ number, eyebrow, title }: { number: string; eyebrow: string; title: string }) {
  return (
    <div className={styles.stageHeading}>
      <span>{number}</span>
      <div><small>{eyebrow}</small><h3>{title}</h3></div>
    </div>
  );
}

function PrimaryButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return <button type="button" className={styles.primaryButton} onClick={onClick}>{children}</button>;
}

function Disclosure({ children }: { children: React.ReactNode }) {
  return <p className={styles.disclosure}><i>i</i><span>{children}</span></p>;
}

function CheckRow({ label, value }: { label: string; value: string }) {
  return <div><span>{label}</span><strong><i>✓</i>{value}</strong></div>;
}

function ReceiptGrid({ rows }: { rows: string[][] }) {
  return (
    <dl className={styles.receiptGrid}>
      {rows.map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}

function TransactionSummary({ product, quantity, totalCents }: { product: DemoProduct; quantity: number; totalCents: number }) {
  return (
    <div className={styles.transactionSummary}>
      <div><small>{product.brand}</small><strong>{product.name}</strong><span>{product.caliber} · {product.specification}</span></div>
      <div><small>{quantity} boxes</small><strong>{money(totalCents)}</strong><span>Illustrative merchandise</span></div>
    </div>
  );
}

function CounterpartyCard({ title, label }: { title: string; label: string }) {
  return (
    <article><span aria-hidden="true">✓</span><small>{title}</small><strong>{label}</strong><p>Verified by AmmoSync</p></article>
  );
}
