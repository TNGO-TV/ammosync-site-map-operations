import { notFound } from "next/navigation";
import { QuickResearchCapture } from "@/app/quick-research-capture";
import { requireOwnerUser } from "@/lib/owner-user";
import { requireOwnerResearchMember } from "@/lib/review";
import { isTervoryOwnerEmail } from "@/lib/tervory/access";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Research capture · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function ResearchCapturePage() {
  const user = await requireOwnerUser("/operations/research-capture");
  if (!isTervoryOwnerEmail(user.email)) notFound();
  await requireOwnerResearchMember();
  return <QuickResearchCapture />;
}
