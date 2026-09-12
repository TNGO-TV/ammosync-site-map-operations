import { notFound } from "next/navigation";
import { requireOwnerUser } from "@/lib/owner-user";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { isTervoryOwnerEmail } from "@/lib/tervory/access";
import { DEFAULT_AMMOSYNC_BUSINESS_TIME_ZONE } from "@/lib/tervory/display-time";
import { TervoryRegistry } from "./tervory-registry";

export const dynamic = "force-dynamic";

export default async function TervoryPage() {
  const user = await requireOwnerUser("/tervory");
  if (!isTervoryOwnerEmail(user.email)) notFound();
  const environment = getServerEnvironment();
  const businessTimeZone = typeof environment.AMMOSYNC_BUSINESS_TIME_ZONE === "string"
    ? environment.AMMOSYNC_BUSINESS_TIME_ZONE
    : DEFAULT_AMMOSYNC_BUSINESS_TIME_ZONE;
  return <TervoryRegistry ownerName={user.displayName} businessTimeZone={businessTimeZone} />;
}
