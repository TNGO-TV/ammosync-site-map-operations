import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { OPERATIONS_DESK_HREFS, OperationsDashboard } from "@/app/operations-dashboard";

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
      operatorName="Jonathan"
      accountEmail="preview@localhost"
      environmentMode="DEMO"
      dataLabel="PLACEHOLDER LAYOUT — not a live book"
      readyForPilot={false}
      feeds={[
        {
          id: "placeholder-feed",
          slug: "placeholder-brief",
          title: "Placeholder feed row",
          status: "PUBLISHED",
          source: "AMMOSYNC",
        },
      ]}
      providerChecks={[
        {
          id: "placeholder-check",
          label: "Placeholder diagnostic",
          state: "PASS",
          detail: "Layout only. Not a live provider result.",
        },
      ]}
      providerLabel="Placeholder provider"
      captureCounts={{ queued: 1, reading: 0, needsYou: 0, ready: 0, issue: 0 }}
      captures={[
        {
          submissionId: "placeholder-capture",
          status: "QUEUED",
          safeCode: "LAYOUT",
        },
      ]}
      healthGates={[
        {
          key: "placeholder-gate",
          label: "Placeholder launch gate",
          status: "BLOCKED",
          evidence: "Layout only. Not a live readiness result.",
        },
      ]}
      deskLinks={{
        feeds: { href: OPERATIONS_DESK_HREFS.feeds },
        providers: { href: OPERATIONS_DESK_HREFS.providers },
        research: { href: OPERATIONS_DESK_HREFS.research },
        claim: { href: OPERATIONS_DESK_HREFS.claim },
      }}
    />
  );
}
