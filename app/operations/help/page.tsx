import { requireOwnerUser } from "@/lib/owner-user";
import { HelpQueue } from "./help-queue";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Help desk · Operations · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function OperationsHelpPage() {
  const owner = await requireOwnerUser("/operations/help");
  return <HelpQueue email={owner.email} />;
}
