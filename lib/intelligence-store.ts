import { getD1 } from "@/db";

type IntelligenceProductRow = {
  id: string;
  manufacturer: string;
  sku: string;
  upc: string;
  segment: "HANDGUN" | "RIFLE" | "RIMFIRE" | "SHOTSHELL";
  family: string;
  caliber: string;
  load: string;
  useCase: string;
  rawDescription: string;
  roundsPerBox: number;
  boxesPerCase: number;
  msrpCents: number;
  referenceLabel: string;
  referencePeriod: string;
};

type RetailObservationRow = {
  id: string;
  productId: string;
  observedAt: string;
  sourceId: string;
  sourceName: string;
  retailer: string;
  sourceUrl: string;
  listedPriceCents: number;
  shippingPriceCents: number | null;
  packRounds: number;
  availability: "IN_STOCK" | "OUT_OF_STOCK" | "UNKNOWN";
  evidenceStatus: "OBSERVED_PUBLIC" | "LICENSED_BACKFILL";
  rightsBasis: "LICENSED_API" | "AFFILIATE_FEED" | "DIRECT_MERCHANT" | "PARTNER_EXPORT";
  confidencePct: number;
  retrievedAt: string;
};

const segmentLabels = {
  HANDGUN: "Handgun",
  RIFLE: "Rifle",
  RIMFIRE: "Rimfire",
  SHOTSHELL: "Shotshell",
} as const;

export async function getIntelligenceModel() {
  const db = getD1();
  const [productsResult, observationsResult] = await Promise.all([
    db.prepare(`
      SELECT id, manufacturer, manufacturer_sku AS sku, gtin AS upc, segment, family,
        caliber_display AS caliber, load_display AS load, use_case AS useCase,
        raw_description AS rawDescription, rounds_per_box AS roundsPerBox,
        boxes_per_case AS boxesPerCase, manufacturer_msrp_cents AS msrpCents,
        reference_label AS referenceLabel, reference_period AS referencePeriod
      FROM intelligence_products
      WHERE status = 'ACTIVE'
      ORDER BY CASE segment WHEN 'HANDGUN' THEN 1 WHEN 'RIFLE' THEN 2 WHEN 'RIMFIRE' THEN 3 ELSE 4 END,
        caliber_display, family, manufacturer_sku
    `).all<IntelligenceProductRow>(),
    db.prepare(`
      SELECT id, product_id AS productId, observed_at AS observedAt, source_id AS sourceId,
        source_name AS sourceName, retailer, source_url AS sourceUrl,
        listed_price_cents AS listedPriceCents, shipping_price_cents AS shippingPriceCents,
        pack_rounds AS packRounds, availability, evidence_status AS evidenceStatus,
        rights_basis AS rightsBasis, confidence_pct AS confidencePct, retrieved_at AS retrievedAt
      FROM retail_observations
      WHERE data_mode = 'SEEDED_DEMO'
        AND observed_at >= datetime('now', '-12 months')
      ORDER BY observed_at ASC, id ASC
    `).all<RetailObservationRow>(),
  ]);

  const historyByProduct = new Map<string, RetailObservationRow[]>();
  for (const row of observationsResult.results) {
    historyByProduct.set(row.productId, [...(historyByProduct.get(row.productId) ?? []), row]);
  }

  const products = productsResult.results.map((row) => ({
    id: row.id,
    manufacturer: row.manufacturer,
    sku: row.sku,
    upc: row.upc,
    segment: segmentLabels[row.segment],
    family: row.family,
    caliber: row.caliber,
    load: row.load,
    useCase: row.useCase,
    rawDescription: row.rawDescription,
    roundsPerBox: Number(row.roundsPerBox),
    boxesPerCase: Number(row.boxesPerCase),
    msrpCents: Number(row.msrpCents),
    referenceLabel: row.referenceLabel,
    referencePeriod: row.referencePeriod,
    history: (historyByProduct.get(row.id) ?? []).map((observation) => ({
      ...observation,
      listedPriceCents: Number(observation.listedPriceCents),
      shippingPriceCents: observation.shippingPriceCents === null ? null : Number(observation.shippingPriceCents),
      landedPriceCents: Number(observation.listedPriceCents) + Number(observation.shippingPriceCents ?? 0),
      packRounds: Number(observation.packRounds),
      confidencePct: Number(observation.confidencePct),
    })),
  }));

  const observations = observationsResult.results;
  const observedTimes = observations.map((item) => item.observedAt).sort();
  return {
    summary: {
      manufacturer: "Norma",
      trackedSkuCount: products.length,
      verifiedReferenceCount: products.length,
      observationCount: observations.length,
      distinctSourceCount: new Set(observations.map((item) => item.sourceId)).size,
      coverageStart: observedTimes[0] ?? null,
      coverageEnd: observedTimes.at(-1) ?? null,
      dataMode: observations.length > 0 ? "SEEDED_DEMO" : "REFERENCE_ONLY",
    },
    products,
    policy: {
      manufacturerReferenceIsMarketPrice: false,
      confidentialDealerCostExposed: false,
      interpolationEnabled: false,
      forecastMinimumObservations: 30,
      forecastMinimumSources: 5,
    },
  };
}

