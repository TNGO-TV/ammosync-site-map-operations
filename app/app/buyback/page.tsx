import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Buyback · Consumer · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function ConsumerBuybackStubPage() {
  const access = await requireAudienceAccess("CONSUMER", "/app/buyback");

  return (
    <AudienceShell
      audience="consumer"
      user={access.identity}
      accessVia={access.accessVia}
      membershipLabel={
        access.membership
          ? `${access.membership.accountType} membership`
          : access.accessVia === "owner"
            ? "Owner privilege"
            : null
      }
      title="Buyback"
      lede="Stub — workflow wires later. This Buyback surface is reserved for the consumer offer path; engines remain on the VPS."
      cards={[
        {
          label: "Home",
          title: "Back to consumer home",
          body: "Return to your AmmoSync account summary and the six offer tiles.",
          href: "/app",
          cta: "Back to /app",
        },
      ]}
    />
  );
}
