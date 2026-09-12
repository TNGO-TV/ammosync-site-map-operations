"use client";

import { useState } from "react";
import { PARTICIPATION } from "@/lib/dealer-map/contracts";
import { DEMO_LOCATIONS } from "@/lib/dealer-map/demo";
import { MapCanvas } from "../dealer-map/map-canvas";
import styles from "./dealers.module.css";

export function DealersMapTeaser() {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  return (
    <div className={styles.teaser}>
      <div className={styles.legend} aria-label="Participation legend">
        {Object.entries(PARTICIPATION).map(([key, item]) => (
          <span key={key}>
            <i style={{ backgroundColor: item.color }} aria-hidden />
            {item.label}
            {key === "JOINED" ? " · AmmoSync" : null}
            {key === "UNJOINED" ? " · claimable" : null}
          </span>
        ))}
      </div>
      <div className={styles.mapFrame}>
        <MapCanvas
          locations={DEMO_LOCATIONS}
          selectedId={selectedId}
          onSelect={setSelectedId}
          state="NV"
          reset={0}
        />
      </div>
      <p className={styles.teaserNote}>
        Preview only — green pins are joined AmmoSync dealers; grey pins are not yet joined
        and stay claimable on the full map. Open the directory when you are ready to claim.
      </p>
    </div>
  );
}
