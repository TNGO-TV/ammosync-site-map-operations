import { requireAudienceAccess } from "@/lib/audience-access";
import { AudienceShell } from "../../audience-shell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Deliver · Consumer · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function ConsumerDeliverStubPage() {
  const access = await requireAudienceAccess("CONSUMER", "/app/deliver");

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
      title="Deliver"
      lede="Stub — workflow wires later. This Deliver surface is reserved for the consumer offer path; engines remain on the VPS."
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
