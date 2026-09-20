import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { OperationsDashboard, OPERATIONS_DESK_HREFS } from "@/app/operations-dashboard";
import { OPERATIONS_MISSION_CONTROL } from "@/lib/operations-mission-control";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Operations dashboard shell preview · AmmoSync",
  robots: { index: false, follow: false },
};

function isLocalHost(host: string) {
  const hostname = host.split(",")[0].trim().split(":")[0].toLowerCase();
  return hostname === "localhost" || hostname === "127.0.0.1";
}

export default async function OperationsDashboardShellPreviewPage() {
  const host = (await headers()).get("host") ?? "";
  if (!isLocalHost(host)) notFound();

  return (
    <OperationsDashboard
      operatorName="Preview ops"
      accountEmail="preview@localhost"
      environmentMode="DEMO"
      variant="embedded"
      dataLabel="PLACEHOLDER LAYOUT — not a live book"
      feeds={[
        {
          id: "placeholder-feed",
          status: "DRAFT",
          slug: "placeholder-layout",
          title: "Placeholder feed row",
          source: "AMMOSYNC",
        },
      ]}
      providerChecks={[
        {
          id: "placeholder-check",
          label: "Shell badge",
          state: "WARNING",
          detail: "Placeholder layout only. Not a live provider result.",
        },
      ]}
      providerLabel="Placeholder provider"
      captureQueued={0}
      captures={[]}
      portalHealthLabel="Shell"
      portalHealthDetail="Placeholder layout only. Launch-readiness is not live here."
      notices={[
        {
          id: "placeholder-notice",
          title: "Shell only",
          detail: "No PRODUCTION capture. No feed publish.",
          tone: "pending",
        },
      ]}
      centralNode={[
        {
          id: "stripe",
          label: "Stripe",
          status: "sandbox",
          ok: true,
          summary: "Placeholder frame. PRODUCTION capture off.",
          seriesCount: 0,
          honesty: "sandbox",
        },
        {
          id: "delivery",
          label: "Delivery",
          status: "sandbox",
          ok: true,
          summary: "Placeholder frame. Carrier dispatch off.",
          seriesCount: 0,
          honesty: "sandbox",
        },
        {
          id: "tervory-base",
          label: "Tervory Base",
          status: "planned",
          ok: true,
          summary: "Placeholder frame. Engine stays off this Worker.",
          seriesCount: 0,
          honesty: "planned",
        },
        {
          id: "tervory-tiger",
          label: "Tervory Tiger",
          status: "planned",
          ok: true,
          summary: "Placeholder frame. Engine stays off this Worker.",
          seriesCount: 0,
          honesty: "planned",
        },
        {
          id: "tervory-market-lab",
          label: "Tervory Market Lab",
          status: "planned",
          ok: true,
          summary: "Placeholder frame. No invented headlines.",
          seriesCount: 0,
          honesty: "planned",
        },
        {
          id: "dealers",
          label: "Dealers",
          status: "sandbox",
          ok: true,
          summary: "Placeholder frame. Customers never see /dealer.",
          seriesCount: 0,
          honesty: "sandbox",
        },
      ]}
      missionControl={OPERATIONS_MISSION_CONTROL.panels}
      deskLinks={{
        feeds: { href: OPERATIONS_DESK_HREFS.feeds },
        providerTests: { href: OPERATIONS_DESK_HREFS.providerTests },
        researchCapture: { href: OPERATIONS_DESK_HREFS.researchCapture },
        centralNode: { href: OPERATIONS_DESK_HREFS.centralNode },
      }}
    />
  );
}
