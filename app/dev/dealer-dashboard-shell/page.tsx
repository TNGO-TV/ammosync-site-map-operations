import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { DealerDashboard, DEALER_DESK_HREFS } from "@/app/dealer-dashboard";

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
      dealerName="Preview shop"
      accountDisplayName="Preview FFL"
      accountEmail="preview@localhost"
      environmentMode="DEMO"
      variant="embedded"
      dataLabel="PLACEHOLDER LAYOUT — not a live book"
      signals={[
        {
          id: "placeholder-customer-signal",
          source: "CUSTOMER_SEARCH",
          manufacturer: "Placeholder",
          mpn: "PLACEHOLDER-9MM",
          caliber: "9mm",
          boxes: 0,
          amountCents: 0,
          warehouseCode: "FP-AZ-01",
          status: "OPEN",
        },
        {
          id: "placeholder-listed-for-shops",
          source: "DEALER_OFFER",
          manufacturer: "Placeholder",
          mpn: "PLACEHOLDER-OFFER",
          caliber: "9mm",
          boxes: 0,
          amountCents: 0,
          warehouseCode: "FP-AZ-01",
          status: "OPEN",
        },
        {
          id: "placeholder-shop-request",
          source: "DEALER_NEED",
          manufacturer: "Placeholder",
          mpn: "PLACEHOLDER-NEED",
          caliber: "9mm",
          boxes: 0,
          amountCents: 0,
          warehouseCode: "FP-WY-01",
          status: "OPEN",
        },
        {
          id: "placeholder-sold-from-vault",
          source: "CONSUMER_ORDER",
          manufacturer: "Placeholder",
          mpn: "PLACEHOLDER-VAULT",
          caliber: "9mm",
          boxes: 0,
          amountCents: 0,
          warehouseCode: "FP-FL-01",
          status: "OPEN",
        },
      ]}
      payouts={[]}
      consignments={[]}
      batches={[]}
      deskLinks={{
        signals: { href: DEALER_DESK_HREFS.signals },
        buy: { href: DEALER_DESK_HREFS.buy },
        consign: { href: DEALER_DESK_HREFS.consign },
        batch: { href: DEALER_DESK_HREFS.batch },
        payouts: { href: DEALER_DESK_HREFS.payouts },
        pos: { href: DEALER_DESK_HREFS.pos },
        tiers: { href: DEALER_DESK_HREFS.tiers },
        map: { href: DEALER_DESK_HREFS.map },
        claim: { href: DEALER_DESK_HREFS.claim },
      }}
    />
  );
}
