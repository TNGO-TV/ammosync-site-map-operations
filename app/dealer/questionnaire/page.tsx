import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Questionnaire · Dealer · AmmoSync",
  robots: { index: false, follow: false },
};

/**
 * Dealer QUESTIONNAIRE / tier-gate first-path (Ops Web M18).
 * Orientation only — no scoring engine, no answer persistence that unlocks tiers,
 * no POS/payments/bank wiring.
 * Product truth: a questionnaire later gates higher tier benefits; this page explains
 * the path. Engines stay on VPS.
 */
export default async function DealerQuestionnairePage() {
  const access = await requireAudienceAccess("DEALER", "/dealer/questionnaire");

  return (
    <AudienceShell
      audience="dealer"
      user={access.identity}
      accessVia={access.accessVia}
      membershipLabel={
        access.membership
          ? `${access.membership.accountType} membership`
          : access.accessVia === "owner"
            ? "Owner privilege"
            : null
      }
      title="Questionnaire"
      lede="Dealer-side first-path for the tier-gate questionnaire—how you later qualify for higher participation benefits on the tiers ladder. This page explains the path at a high level. Scoring, answer persistence that unlocks tiers, POS, bank connection, and payments are not live here."
      cards={[
        {
          label: "What the questionnaire is",
          title: "A gate for higher tier benefits",
          body: "The questionnaire is how a dealer later shows readiness for higher rungs on the participation ladder (beyond the default Verified entry). It is not a live scoring desk and does not unlock tiers on this page.",
        },
        {
          label: "How it relates to tiers",
          title: "Pairs with the read-only ladder",
          body: "Open /dealer/tiers for the Verified → Buying Group → Connected → Performance → Strategic overview. Membership still stores CONSUMER|DEALER only—no stored dealer tier—so Verified remains the default “you are here” label until a scoring engine ships on VPS.",
          href: "/dealer/tiers",
          cta: "Open dealer tiers",
        },
        {
          label: "Live now vs coming next",
          title: "Orientation first-path",
          body: "Live now: this DEALER-gated questionnaire / tier-gate explanation and navigation back to the dealer portal and tiers. Coming next: scoring engine, answer persistence that unlocks tiers, POS, bank connection, and commission—none of those workflows are wired on this page.",
        },
        {
          label: "Out of scope here",
          title: "No scoring · no unlock persistence",
          body: "This Worker path stays orientation. Engines that score answers, persist unlocks, connect POS/bank, or calculate commission stay on the VPS—not live on this page.",
        },
        {
          label: "Nearby",
          title: "POS",
          body: "Dealer-side orientation for later read-only POS / sales & inventory feed connection—feeds the Connected/Performance live-data story.",
          href: "/dealer/pos",
          cta: "Open POS",
        },
        {
          label: "Nearby",
          title: "Stock request",
          body: "Dealer-side orientation for network stock requests and partner FFL fulfillment.",
          href: "/dealer/requests",
          cta: "Open Stock request",
        },
        {
          label: "Nearby",
          title: "Group Buy",
          body: "Dealer-side orientation for network/community volume buys—host, fulfill, allocate.",
          href: "/dealer/group-buy",
          cta: "Open Group Buy",
        },
        {
          label: "Nearby",
          title: "Dealer map",
          body: "Green joined / grey claimable map and directory for the dealer network.",
          href: "/dealer-map",
          cta: "Open dealer map",
        },
        {
          label: "Nearby",
          title: "Public dealers story",
          body: "Public network narrative and map teaser—joined dealers vs claimable locations.",
          href: "/dealers",
          cta: "Open /dealers",
        },
        {
          label: "Home",
          title: "Back to dealer portal",
          body: "Return to the dealer network entry—map, claim, directory, tiers, Group Buy, Stock request, POS, and this questionnaire path.",
          href: "/dealer",
          cta: "Back to /dealer",
        },
      ]}
    />
  );
}
