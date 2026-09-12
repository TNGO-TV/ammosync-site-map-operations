import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Group Buy · Consumer · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function ConsumerGroupBuyStubPage() {
  const access = await requireAudienceAccess("CONSUMER", "/app/group-buy");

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
      title="Group Buy"
      lede="Stub — workflow wires later. This Group Buy surface is reserved for the consumer offer path; engines remain on the VPS."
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
