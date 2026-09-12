import { notFound } from "next/navigation";
import { requireOwnerUser } from "@/lib/owner-user";
import { isTervoryOwnerEmail } from "@/lib/tervory/access";
import { requireOwnerResearchMember } from "@/lib/review";
import { getProviderDiagnosticReport } from "@/lib/provider-diagnostics/server";
import { ProviderTests } from "./provider-tests";

export const dynamic = "force-dynamic";
export const metadata = { title: "Provider tests · AmmoSync", robots: { index: false, follow: false } };
export default async function ProviderTestsPage() {
  const user = await requireOwnerUser("/operations/provider-tests");
  if (!isTervoryOwnerEmail(user.email)) notFound();
  await requireOwnerResearchMember();
  return <ProviderTests initialReport={getProviderDiagnosticReport()} />;
}
