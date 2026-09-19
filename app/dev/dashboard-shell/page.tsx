import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { CustomerDashboard } from "@/app/customer-dashboard";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Dashboard shell preview · AmmoSync",
  robots: { index: false, follow: false },
};

function isLocalHost(host: string) {
  const hostname = host.split(",")[0].trim().split(":")[0].toLowerCase();
  return hostname === "localhost" || hostname === "127.0.0.1";
}

export default async function DashboardShellPreviewPage() {
  const host = (await headers()).get("host") ?? "";
  if (!isLocalHost(host)) notFound();

  const noop = () => undefined;
  return (
    <CustomerDashboard
      audience="CONSUMER"
      accountDisplayName="Preview book"
      customerName="Jonathan"
      accountEmail="preview@localhost"
      storedMarketCents={0}
      storeCreditCents={0}
      cashPendingCents={0}
      cashAvailableCents={0}
      activeBuybacks={0}
      environmentMode="DEMO"
      dataLabel="PLACEHOLDER LAYOUT — not a live book"
      verification={{
        tone: "pending",
        label: "Shell badge",
        detail: "Placeholder layout only. Not a live KYC result. Identity-provider sandbox wires next.",
      }}
      vaultLots={[
        {
          id: "placeholder-9mm",
          manufacturer: "Placeholder",
          productName: "9mm layout lot",
          caliber: "9mm",
          specification: "Layout only",
          packSize: 50,
          mpn: "PLACEHOLDER-9MM",
          sealedBoxes: 12,
          availableBoxes: 12,
          reservedBoxes: 0,
          marketReferenceCents: 0,
          status: "PLACEHOLDER",
        },
        {
          id: "placeholder-556",
          manufacturer: "Placeholder",
          productName: "5.56 layout lot",
          caliber: "5.56 NATO",
          specification: "Layout only",
          packSize: 20,
          mpn: "PLACEHOLDER-556",
          sealedBoxes: 8,
          availableBoxes: 6,
          reservedBoxes: 2,
          marketReferenceCents: 0,
          status: "PLACEHOLDER",
        },
      ]}
      groupBuys={[
        {
          id: "placeholder-gb",
          title: "Placeholder Community Buy",
          caliber: "9mm",
          manufacturer: "Placeholder",
          committedBoxes: 24,
          openingThresholdBoxes: 40,
          boxesRemaining: 16,
          offerPricePerBoxCents: 0,
          status: "OPEN",
          experienceLabel: "Community Buy",
        },
      ]}
      quoteRows={[
        {
          id: "placeholder-ask",
          side: "ask",
          manufacturer: "Placeholder",
          productName: "Layout ask",
          mpn: "PLACEHOLDER-ASK",
          caliber: "9mm",
          quantityBoxes: 4,
          unitPriceCents: 0,
          status: "PLACEHOLDER",
        },
      ]}
      hotDeals={[]}
      recentActivity={[]}
      deskLinks={{
        vault: { href: "/app/vault" },
        groups: { href: "/app/group-buy" },
        trade: { href: "/app/trade" },
        account: { href: "/app/account" },
        buy: { href: "/app/buy" },
        deliver: { href: "/app/deliver" },
        range: { href: "/app/range" },
      }}
      onShop={noop}
      onStored={noop}
      onAccount={noop}
      onActivity={noop}
      onIntelligence={noop}
      onHotDeal={noop}
      onRange={noop}
      onGroupBuy={noop}
    />
  );
}
