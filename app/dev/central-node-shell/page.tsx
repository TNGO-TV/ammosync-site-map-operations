import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { CentralNodeBoard } from "@/app/operations/central-node/central-node-board";
import { assembleCentralNodeSnapshot } from "@/lib/central-node";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Central node shell preview · AmmoSync",
  robots: { index: false, follow: false },
};

function isLocalHost(host: string) {
  const hostname = host.split(",")[0].trim().split(":")[0].toLowerCase();
  return hostname === "localhost" || hostname === "127.0.0.1";
}

export default async function CentralNodeShellPreviewPage() {
  const host = (await headers()).get("host") ?? "";
  if (!isLocalHost(host)) notFound();

  const snapshot = await assembleCentralNodeSnapshot({
    now: new Date("2026-09-19T12:00:00.000Z"),
    stripeSandboxConfigured: false,
  });

  return (
    <main style={{ minHeight: "100vh", background: "#0b0f14", color: "#e8eef7", padding: "1.25rem" }}>
      <p style={{ margin: "0 0 1rem", letterSpacing: "0.14em", textTransform: "uppercase", color: "#8aa0b8", fontSize: 12 }}>
        PLACEHOLDER LAYOUT — localhost only. Not a live book.
      </p>
      <CentralNodeBoard snapshot={snapshot} />
    </main>
  );
}
