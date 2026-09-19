import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { DEALER_DESK_HREFS, DealerDashboard } from "@/app/dealer-dashboard";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Dealer dashboard shell preview · AmmoSync",
  robots: { index: false, follow: false },
};

function isLocalHost(host: string) {
  const hostname = host.split(",")[0].trim().split(":")[0].toLowerCase();
  return hostname === "localhost" || hostname === "127.0.0.1";
}

export default async function DealerDashboardShellPreviewPage() {
  const host = (await headers()).get("host") ?? "";
  if (!isLocalHost(host)) notFound();

  return (
    <DealerDashboard
      shopName="Preview shop"
      dealerName="Jonathan"
      accountEmail="preview@localhost"
      environmentMode="DEMO"
      dataLabel="PLACEHOLDER LAYOUT — not a live book"
      tierLabel="Verified"
      signals={[
        {
          id: "placeholder-request",
          source: "CUSTOMER_SEARCH",
          manufacturer: "Placeholder",
          mpn: "PLACEHOLDER-9MM",
          caliber: "9mm",
          boxes: 4,
          warehouseCode: "FP-AZ-01",
          status: "OPEN",
        },
        {
          id: "placeholder-signal",
          source: "DEALER_NEED",
          manufacturer: "Placeholder",
          mpn: "PLACEHOLDER-556",
          caliber: "5.56 NATO",
          boxes: 10,
          warehouseCode: "FP-AZ-01",
          status: "OPEN",
        },
      ]}
      consignments={[
        {
          id: "placeholder-consign",
          manufacturer: "Placeholder",
          mpn: "PLACEHOLDER-CONSIGN",
          quantity: 6,
          askUnitPriceCents: 0,
          status: "PLACEHOLDER",
        },
      ]}
      payouts={[
        {
          id: "placeholder-payout",
          boxes: 4,
          amountCents: 0,
          status: "ACCRUED",
        },
      ]}
      bulkBatches={[
        {
          id: "placeholder-batch",
          title: "Placeholder Bulk Batch",
          status: "OPEN",
          committedBoxes: 12,
          openingThresholdBoxes: 40,
          boxesRemaining: 28,
        },
      ]}
      offers={[]}
      deskLinks={{
        signals: { href: DEALER_DESK_HREFS.signals },
        buy: { href: DEALER_DESK_HREFS.buy },
        consign: { href: DEALER_DESK_HREFS.consign },
        groups: { href: DEALER_DESK_HREFS.groups },
        payouts: { href: DEALER_DESK_HREFS.payouts },
        pos: { href: DEALER_DESK_HREFS.pos },
        tiers: { href: DEALER_DESK_HREFS.tiers },
        map: { href: DEALER_DESK_HREFS.map },
        claim: { href: DEALER_DESK_HREFS.claim },
      }}
    />
  );
}
