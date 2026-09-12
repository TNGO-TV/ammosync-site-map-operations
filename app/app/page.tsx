import { headers } from "next/headers";
import { requireAudienceAccess } from "@/lib/audience-access";
import { portalMappingForHost } from "@/lib/portal-hosts";
import { AudienceShell } from "../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Member desk · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function ConsumerAppHomePage() {
  const access = await requireAudienceAccess("CONSUMER", "/app");

  const requestHeaders = await headers();
  const requestHost = (requestHeaders.get("host") ?? requestHeaders.get("x-forwarded-host") ?? "")
    .split(",", 1)[0]
    .trim();
  const portal = portalMappingForHost(requestHost);
  const onClientPortalHost = portal?.kind === "client";

  const membershipNote = access.membership
    ? `${access.membership.accountType} membership`
    : access.accessVia === "owner"
      ? "Owner privilege"
      : "CONSUMER membership";

  const accessChipValue =
    access.accessVia === "owner"
      ? "Owner privilege (allowlist)"
      : membershipNote;

  return (
    <AudienceShell
      audience="consumer"
      user={access.identity}
      accessVia={access.accessVia}
      membershipLabel={membershipNote}
      deskMode
      roleLabelOverride={onClientPortalHost ? "Client portal" : "Consumer app"}
      title="Member desk"
      lede={
        onClientPortalHost
          ? "Signed-in home on the client portal—status, next actions, and six member paths. Open any card for the path; checkout, pooling, and engines stay Coming next on the VPS."
          : "Your signed-in member desk—status, next actions, and six real paths (Buy, Group Buy, Trade, Buyback, Deliver, Store). Open any card for the path; checkout, pooling, and engines stay Coming next on the VPS."
      }
      statusChips={[
        { label: "Signed in", value: access.identity.email },
        { label: "Access", value: accessChipValue },
        {
          label: "Auth",
          value: `${access.identity.authProvider} · session live`,
        },
        {
          label: "Surface",
          value: onClientPortalHost ? "clients.ammosync.com · /app" : "Member desk · /app",
        },
      ]}
      nextActionsTitle="Next actions"
      nextActions={[
        {
          label: "Open Buy",
          body: "Compare clear price signals across verified supply—start here when you want the first member path.",
          href: "/app/buy",
          cta: "Go to Buy",
          badge: "Live orientation",
        },
        {
          label: "Scan Group Buy",
          body: "See how volume commitments work before pooling and payments land on the VPS.",
          href: "/app/group-buy",
          cta: "Go to Group Buy",
          badge: "Live orientation",
        },
        {
          label: "Check Store + Deliver",
          body: "Vault positions and FFL/custody handoff remain orientation shells—use them to learn the exit and custody story.",
          href: "/app/store",
          cta: "Go to Store",
          badge: "Live orientation",
        },
        {
          label: "Expect engines later",
          body: "Checkout, payments, pooling, and matching stay Coming next on the VPS—this desk is orientation-honest, not a live commerce engine.",
          badge: "Coming next · VPS",
        },
      ]}
      workflowNote="What happens next: open a Live orientation path from Next actions or the cards below. Checkout, payments, pooling, and matching stay Coming next on the VPS—this desk orients; it does not run commerce engines."
      cards={[
        {
          label: "BUY",
          title: "Buy",
          body: "Compare clear price signals across verified supply—not ad-weighted listings—so you know when an offer is actually strong. Use this path to learn the buy story before checkout exists.",
          href: "/app/buy",
          cta: "Open Buy path",
          meta: "Orientation live · checkout / payments Coming next on VPS",
        },
        {
          label: "GROUP BUY",
          title: "Group Buy",
          body: "Commit boxes together on community buys—volume commitments, not headcount quotas—when collective demand unlocks better supply. Pooling and settlement stay off this Worker.",
          href: "/app/group-buy",
          cta: "Open Group Buy path",
          meta: "Orientation live · pooling / payments Coming next on VPS",
        },
        {
          label: "TRADE",
          title: "Trade",
          body: "Move eligible sealed lots privately through AmmoSync-verified counterparties—no meetups, no exchanging personal details. Live trade execution is not on this desk yet.",
          href: "/app/trade",
          cta: "Open Trade path",
          meta: "Orientation live · marketplace / execution Coming next on VPS",
        },
        {
          label: "BUYBACK",
          title: "Buyback",
          body: "Request an illustrated exit price with inspection and settlement when you need a transparent path out of a position. Appraisal engines stay Coming next.",
          href: "/app/buyback",
          cta: "Open Buyback path",
          meta: "Orientation live · appraisal / payout Coming next on VPS",
        },
        {
          label: "DELIVER",
          title: "Deliver",
          body: "Route purchases and exits through compliant custody and FFL handoff—not fragile peer-to-peer shipping. Carriers and logistics engines stay on the VPS.",
          href: "/app/deliver",
          cta: "Open Deliver path",
          meta: "Orientation live · custody / logistics Coming next on VPS",
        },
        {
          label: "STORE",
          title: "Store",
          body: "Keep sealed inventory in verified vault positions so cost basis, lot identity, and availability stay intact. Warehouse inventory sync is not live here.",
          href: "/app/store",
          cta: "Open Store path",
          meta: "Orientation live · vault / inventory Coming next on VPS",
        },
      ]}
    />
  );
}
