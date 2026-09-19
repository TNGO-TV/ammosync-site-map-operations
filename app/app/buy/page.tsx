import { requireAudienceAccess } from "@/lib/audience-access";
import { BuyDesk } from "./buy-desk";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Place order · Client · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function ConsumerBuyPage() {
  const access = await requireAudienceAccess("CONSUMER", "/app/buy");
  return (
    <BuyDesk
      email={access.identity.email}
      accessVia={access.accessVia}
      membershipLabel={
        access.membership
          ? `${access.membership.accountType} membership`
          : access.accessVia === "owner"
            ? "Owner privilege"
            : null
      }
    />
  );
}
