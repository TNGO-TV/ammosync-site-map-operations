import Link from "next/link";
import { headers } from "next/headers";
import { requireOwnerUser } from "@/lib/owner-user";
import { marketingHomeHref } from "@/lib/cross-portal-nav";
import { portalMappingForHost } from "@/lib/portal-hosts";
import styles from "./operations-hub.module.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Operations desk · AmmoSync",
  robots: { index: false, follow: false },
};

type DeskCard = {
  label: string;
  title: string;
  body: string;
  href?: string;
  cta?: string;
  meta?: string;
};

type NextAction = {
  label: string;
  body: string;
  href?: string;
  cta?: string;
  badge?: string;
};

export default async function OperationsHubPage() {
  const user = await requireOwnerUser("/operations");

  const requestHeaders = await headers();
  const requestHost = (requestHeaders.get("host") ?? requestHeaders.get("x-forwarded-host") ?? "")
    .split(",", 1)[0]
    .trim();
  const portal = portalMappingForHost(requestHost);
  const onOpsPortalHost = portal?.kind === "operations";
  const marketingHref = marketingHomeHref(requestHost);

  const statusChips = [
    { label: "Signed in", value: user.email },
    { label: "Access", value: "Owner allowlist" },
    {
      label: "Auth",
      value: `${user.authProvider} · session live`,
    },
    {
      label: "Surface",
      value: onOpsPortalHost
        ? "operations.ammosync.com · /operations"
        : "Operations desk · /operations",
    },
  ];

  const nextActions: NextAction[] = [
    {
      label: "Open research capture",
      body: "Private owner intake that feeds Market Lab / research. Use this path when you have evidence to capture—learning loops stay on the VPS.",
      href: "/operations/research-capture",
      cta: "Go to research capture",
      badge: "Live owner tool",
    },
    {
      label: "Run provider tests",
      body: "Owner diagnostics for launch and provider readiness. Confirm wiring before treating engines as live.",
      href: "/operations/provider-tests",
      cta: "Go to provider tests",
      badge: "Live owner tool",
    },
    {
      label: "Check Tervory + dealer claim",
      body: "FFL registry/map tools and the dealer claim path stay available for owners. Registry learning and claim engines remain Coming next on the VPS.",
      href: "/tervory",
      cta: "Go to Tervory",
      badge: "Live owner tool",
    },
    onOpsPortalHost
      ? {
          label: "Working Model on marketing hosts",
          body: "On this portal host, / redirects back here. Open workers.dev or apex while signed in as an allowlisted owner for the Working Model / ops console.",
          badge: "Marketing hosts",
        }
      : {
          label: "Open Working Model",
          body: "Allowlisted owners get the Working Model and deferred ops console / Market Lab panes on marketing hosts and workers.dev.",
          href: marketingHref,
          cta: "Go to Working Model",
          badge: "Owner Live",
        },
    {
      label: "Expect engines later",
      body: "Tervory learning, Market Lab / Tiger loops, and heavy ingest stay Coming next on the VPS—this desk is orientation-honest, not a live engine runtime.",
      badge: "Coming next · VPS",
    },
  ];

  const cards: DeskCard[] = [
    {
      label: "Research",
      title: "Research capture",
      body: "Feed the engine—private owner intake for Market Lab / research evidence. Capture here; learning loops and Tiger remain Coming next on the VPS.",
      href: "/operations/research-capture",
      cta: "Open research capture",
      meta: "Owner Live · Market Lab / Tiger engines Coming next on VPS",
    },
    {
      label: "Diagnostics",
      title: "Provider tests",
      body: "Owner diagnostics for launch and provider readiness. Use this to verify wiring before treating connectors or engines as live on the Worker.",
      href: "/operations/provider-tests",
      cta: "Open provider tests",
      meta: "Owner Live · provider connectors / engines Coming next on VPS",
    },
    {
      label: "Registry",
      title: "Tervory",
      body: "Owner FFL registry and map tools. Browse and maintain registry surfaces here—Tervory learning engines stay on the VPS, not this Worker.",
      href: "/tervory",
      cta: "Open Tervory",
      meta: "Owner Live · Tervory learning engines Coming next on VPS",
    },
    {
      label: "Claim",
      title: "Dealer claim",
      body: "Owner/dealer claim flow behind Google session. Act on grey listings when joining the network—claim workflow engines beyond the actor gate stay Coming next.",
      href: "/dealer-map/claim",
      cta: "Open dealer claim",
      meta: "Owner Live · claim workflow engines Coming next on VPS",
    },
    onOpsPortalHost
      ? {
          label: "Console",
          title: "Working Model",
          body: "Allowlisted owners get the Working Model / ops console on marketing hosts and workers.dev. On operations.ammosync.com, / maps back to this desk—open apex or workers.dev for the console.",
          meta: "Portal host · open console on workers.dev / apex",
        }
      : {
          label: "Console",
          title: "Working Model",
          body: "Signed-in Working Model for allowlisted owners on marketing hosts—commerce model plus deferred ops console and Market Lab panes. Not a public marketing page when you are allowlisted.",
          href: marketingHref,
          cta: "Open Working Model",
          meta: "Owner Live · Market Lab / Tiger engines Coming next on VPS",
        },
  ];

  return (
    <section className={`${styles.panel} ${styles.desk}`}>
      <p className={styles.role}>
        {onOpsPortalHost ? "Operations portal" : "Owner operations"}
      </p>
      <h1 className={styles.title}>Operations desk</h1>
      <p className={styles.lede}>
        {onOpsPortalHost
          ? "Signed-in home on the operations portal—status, next actions, and owner tools. Open any card for a real surface; Tervory learning, Market Lab, and Tiger stay Coming next on the VPS."
          : "Your signed-in owner desk—status, next actions, and real owner tools (research capture, provider tests, Tervory, dealer claim, Working Model). Engines stay Coming next on the VPS."}
      </p>

      <p className={styles.workflowNote} data-testid="workflow-orientation">
        What happens next: open a Live owner tool from Next actions or the cards below. Tervory learning, Market Lab / Tiger, and heavy ingest stay Coming next on the VPS—this desk orients; it does not run engines. Marketing site links use an absolute URL on portal hosts so relative `/` does not loop back here.
      </p>

      <section className={styles.statusStrip} aria-label="Owner status">
        {statusChips.map((chip) => (
          <div key={`${chip.label}:${chip.value}`} className={styles.statusChip}>
            <small>{chip.label}</small>
            <strong>{chip.value}</strong>
          </div>
        ))}
      </section>

      <section className={styles.nextActions} aria-label="Next actions">
        <div className={styles.nextActionsHeader}>
          <h2>Next actions</h2>
          <span>Orientation-honest · engines on VPS</span>
        </div>
        <ol className={styles.nextActionList}>
          {nextActions.map((action, index) => (
            <li key={action.label} className={styles.nextAction}>
              <span className={styles.nextActionIndex} aria-hidden>
                {index + 1}
              </span>
              <div className={styles.nextActionBody}>
                <div className={styles.nextActionTitleRow}>
                  <strong>{action.label}</strong>
                  {action.badge ? (
                    <em className={styles.nextActionBadge}>{action.badge}</em>
                  ) : null}
                </div>
                <p>{action.body}</p>
                {action.href ? (
                  <Link href={action.href} className={styles.nextActionLink}>
                    {action.cta || "Open"}
                  </Link>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <div className={styles.grid}>
        {cards.map((card) => (
          <article key={card.title} className={styles.card}>
            <small>{card.label}</small>
            <strong>{card.title}</strong>
            <p>{card.body}</p>
            {card.meta ? <span className={styles.cardMeta}>{card.meta}</span> : null}
            {card.href ? (
              <Link href={card.href} className={styles.cardCta}>
                {card.cta || "Open"}
              </Link>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}
