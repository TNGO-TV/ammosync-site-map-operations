import type { Metadata } from "next";
import { ClientPortalView } from "./client-portal";

export const metadata: Metadata = {
  title: "Client Portal · AmmoSync",
  description: "Live SKU trading desk sorted by True Landed CPR, Vault custody management, and 2A-friendly checkout.",
};

export default function ClientPortalPage() {
  return <ClientPortalView />;
}
