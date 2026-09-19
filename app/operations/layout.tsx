import type { ReactNode } from "react";
import { OperationsLayoutChrome } from "./operations-layout-chrome";

export const dynamic = "force-dynamic";

const OWNER_NAV = [
  { href: "/operations", label: "Hub" },
  { href: "/operations/central-node", label: "Central node" },
  { href: "/operations/research-capture", label: "Research capture" },
  { href: "/operations/provider-tests", label: "Provider tests" },
  { href: "/operations/feeds", label: "Feeds" },
  { href: "/tervory", label: "Tervory" },
  { href: "/dealer-map/claim", label: "Dealer claim" },
  { href: "/auth/sign-out", label: "Sign out" },
] as const;

export default function OperationsLayout({ children }: { children: ReactNode }) {
  return (
    <OperationsLayoutChrome ariaLabel="Owner operations" nav={OWNER_NAV}>
      {children}
    </OperationsLayoutChrome>
  );
}
