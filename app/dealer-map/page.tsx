import { DealerMap } from "./dealer-map";
export const metadata = {
  title: "Dealer map · AmmoSync",
  description:
    "ATF name and premise address file. Grey until claimed. Green when the shop joins AmmoSync. Not a live FFL headcount.",
};
export default function DealerMapPage() { return <DealerMap />; }
