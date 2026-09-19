import { requireOwnerUser } from "@/lib/owner-user";
import { loadCentralNodeSnapshot } from "@/lib/central-node/server";
import { CentralNodeBoard } from "./central-node-board";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Central node · Operations · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function CentralNodePage() {
  await requireOwnerUser("/operations/central-node");
  const snapshot = await loadCentralNodeSnapshot();
  return <CentralNodeBoard snapshot={snapshot} />;
}
