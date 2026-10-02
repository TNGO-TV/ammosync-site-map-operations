import { requireAudienceAccess } from "@/lib/audience-access";
import { HelpDesk } from "./help-desk";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Help desk · Client · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function HelpDeskPage() {
  const access = await requireAudienceAccess("CONSUMER", "/app/help");
  return <HelpDesk email={access.identity.email} />;
}
