import type { Metadata } from "next";
import { OpsPortalView } from "./ops-portal";

export const metadata: Metadata = {
  title: "Operations Portal · AmmoSync",
  description:
    "6-hub inventory overview, FFL verification queue, buyback inspection & settlement queue, signal routing monitor, and daily reconciliation.",
  robots: { index: false, follow: false },
};

export default function OpsPortalPage() {
  return <OpsPortalView />;
}
