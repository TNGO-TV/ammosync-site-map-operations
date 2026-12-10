import type { Metadata } from "next";
import { MarketLabView } from "./market-lab-portal";

export const metadata: Metadata = {
  title: "Market Lab · AmmoSync",
  description:
    "7d / 30d / 90d shortage and price forecast dashboard, Tiger spot vs. market index, shortage probability %, and macro supply drivers.",
};

export default function MarketLabPage() {
  return <MarketLabView />;
}
