import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "POS · Dealer · AmmoSync",
  robots: { index: false, follow: false },
};

/**
 * Dealer POS read-only feed first-path (Ops Web M19).
 * Orientation only — no real POS integrations / credential vault / payments.
 * Product truth: later connect/sync so AmmoSync can show read-only sales & inventory
 * visibility; this page explains the path. Engines stay on VPS.
 */
export default async function DealerPosPage() {
  const access = await requireAudienceAccess("DEALER", "/dealer/pos");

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
      title="POS"
      lede="Dealer-side first-path for a read-only POS / sales & inventory feed connection—what it means later when AmmoSync can show read-only sales and inventory visibility. This page explains the path at a high level. Real POS integrations, credential vault, sync, and payments are not live here."
      cards={[
        {
          label: "What read-only POS connection is",
          title: "Sales & inventory visibility later",
          body: "A read-only POS connection is how a dealer later connects or syncs so AmmoSync can show read-only sales and inventory visibility. It is not a live connector desk on this page—orientation only.",
        },
        {
          label: "Benefits",
          title: "Why the feed path matters",
          body: "Read-only sales and inventory feeds support the Connected and Performance tier story of regular/live sales & inventory data, and give better signals for group-buy, stock-request, and network participation. Still orientation only on this page.",
        },
        {
          label: "How it relates to tiers",
          title: "Connected / Performance live-data story",
          body: "Open /dealer/tiers for the Verified → Buying Group → Connected → Performance → Strategic overview. Connected and Performance describe contribution of live sales & inventory data. Membership still stores CONSUMER|DEALER only—no stored dealer tier.",
          href: "/dealer/tiers",
          cta: "Open dealer tiers",
        },
        {
          label: "Live now vs coming next",
          title: "Orientation first-path",
          body: "Live now: this DEALER-gated POS read-only explanation and navigation back to the dealer portal. Coming next: real POS connectors, credential vault, inventory/sales sync, and webhooks—none of those workflows are wired on this page.",
        },
        {
          label: "Out of scope here",
          title: "No real POS · no vault · no payments",
          body: "This Worker path stays orientation. No real POS integrations, no credential capture or vault, no sync, and no payments, bank, or commission—engines stay on the VPS.",
        },
        {
          label: "Nearby",
          title: "Questionnaire",
          body: "Dealer-side orientation for the tier-gate questionnaire that later gates higher participation benefits.",
          href: "/dealer/questionnaire",
          cta: "Open Questionnaire",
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
          body: "Return to the dealer network entry—map, claim, directory, tiers, Questionnaire, Group Buy, Stock request, and this POS path.",
          href: "/dealer",
          cta: "Back to /dealer",
        },
      ]}
    />
  );
}
