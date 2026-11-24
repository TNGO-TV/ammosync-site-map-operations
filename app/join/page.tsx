import Link from "next/link";
import { redirect } from "next/navigation";
import {
  parseAudienceParam,
} from "@/lib/audience-access";
import {
  findActiveAudienceMembership,
  type CommerceAudience,
} from "@/lib/commerce-audience";
import {
  audienceJoinPath,
  ownerSignInPath,
  ownerSignOutPath,
  safeRelativeReturnPath,
} from "@/lib/owner-auth-paths";
import { getGoogleIdentity, getOwnerUser } from "@/lib/owner-user";
import { requireActiveMember } from "@/lib/review";
import { MarketingChrome } from "../marketing-chrome";
import styles from "./join.module.css";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Join AmmoSync · membership",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstParam(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return null;
}

function defaultReturnTo(audience: CommerceAudience | null): string {
  if (audience === "DEALER") return "/dealer";
  if (audience === "CONSUMER") return "/app";
  return "/app";
}

export default async function JoinAudiencePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const requestedAudience = parseAudienceParam(firstParam(params.audience));
  const returnTo = safeRelativeReturnPath(
    firstParam(params.return_to) ?? defaultReturnTo(requestedAudience),
  );

  const identity = await getGoogleIdentity();
  if (!identity) {
    redirect(ownerSignInPath(audienceJoinPath(requestedAudience ?? "CONSUMER", returnTo)));
  }

  const owner = await getOwnerUser();
  if (owner) {
    // Owners do not need a join step for shell access.
    redirect(returnTo);
  }

  const member = await requireActiveMember(identity);
  if (requestedAudience) {
    const existing = await findActiveAudienceMembership(member.id, requestedAudience);
    if (existing) redirect(returnTo);
  }

  const audiences: Array<{
    audience: CommerceAudience;
    title: string;
    body: string;
    primary: boolean;
  }> = [
    {
      audience: "CONSUMER",
      title: "Join as a client",
      body: "Scoop, Stack, Group Buy, Float, Deliver, and Release a Flare.",
      primary: requestedAudience !== "DEALER",
    },
    {
      audience: "DEALER",
      title: "Join as a dealer",
      body: "Signals, Bulk Batch, Dealer Buy, Consign, and Rescue client Flares. Customers never share this portal.",
      primary: requestedAudience === "DEALER",
    },
  ];

  return (
    <MarketingChrome surface="join" navLabel="Join" signInHref={ownerSignInPath(returnTo)}>
    <main id="main" className={styles.page}>
      <section className={styles.card} aria-labelledby="join-title">
        <p className={styles.eyebrow}>AmmoSync membership</p>
        <h1 id="join-title" className={styles.title}>Choose your audience</h1>
        <p className={styles.lede}>
          You are signed in with Google. Pick the portal you need — client or
          licensed dealer. Owner tools stay separate and allowlist-gated.
        </p>
        <p className={styles.identity}>
          Signed in as <strong>{identity.email}</strong>
        </p>
        <div className={styles.choices}>
          {audiences.map((choice) => (
            <form
              key={choice.audience}
              action="/api/audience/join"
              method="post"
            >
              <input type="hidden" name="audience" value={choice.audience} />
              <input type="hidden" name="return_to" value={returnTo} />
              <button
                type="submit"
                className={`${styles.choice}${choice.primary ? ` ${styles.choicePrimary}` : ""}`}
              >
                <strong>{choice.title}</strong>
                <span>{choice.body}</span>
              </button>
            </form>
          ))}
        </div>
        <div className={styles.links}>
          <Link href="/">Home</Link>
          <form method="post" action="/auth/sign-out" style={{ display: "inline" }}>
            <input type="hidden" name="return_to" value={returnTo} />
            <button type="submit" style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", font: "inherit", padding: 0, textDecoration: "underline" }}>Sign out</button>
          </form>
        </div>
      </section>
    </main>
    </MarketingChrome>
  );
}
