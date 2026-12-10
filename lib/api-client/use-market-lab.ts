"use client";

import { useCallback, useEffect, useState } from "react";
import { apiGet } from "./http";
import type {
  ApiState,
  MarketLabHorizon,
  MarketLabMacroDriver,
  MarketLabPayload,
  MarketLabPricePoint,
  MarketLabSkuForecast,
} from "./types";

function emptyMacroDrivers(): MarketLabMacroDriver[] {
  return [
    {
      category: "SHIPPING",
      title: "Shipping Disruptions",
      metricLabel: "Freight Lead Delta",
      metricValue: "0.0d",
      impactScore: 0,
      direction: "FLAT",
      summary: "Awaiting live ocean & domestic hazmat lane telemetry.",
    },
    {
      category: "WEATHER",
      title: "Weather & Corridor Risk",
      metricLabel: "Hub Corridor Impact",
      metricValue: "0.0%",
      impactScore: 0,
      direction: "FLAT",
      summary: "No active severe weather corridor disruptions reported.",
    },
    {
      category: "GEOPOLITICS",
      title: "Geopolitics & Supply Chain",
      metricLabel: "Raw Material Risk Index",
      metricValue: "0.0",
      impactScore: 0,
      direction: "FLAT",
      summary: "Awaiting live nitrocellulose, copper, and export-control signals.",
    },
  ];
}

function emptyMarketLab(horizon: MarketLabHorizon): MarketLabPayload {
  return {
    horizon,
    tigerSpotCprCents: 0,
    marketIndexCprCents: 0,
    spreadBps: 0,
    shortageProbabilityPct: 0,
    series: [],
    skuForecasts: [],
    macroDrivers: emptyMacroDrivers(),
  };
}

async function fetchMarketLabPayload(
  horizon: MarketLabHorizon,
  signal?: AbortSignal,
): Promise<MarketLabPayload | null> {
  const [labRes, intelRes] = await Promise.all([
    apiGet<Record<string, unknown>>(
      `/api/operations/market-lab?horizon=${encodeURIComponent(horizon)}`,
      signal,
    ),
    apiGet<Record<string, unknown>>(
      `/api/intelligence?horizon=${encodeURIComponent(horizon)}`,
      signal,
    ),
  ]);

  if (signal?.aborted) return null;

  const base = emptyMarketLab(horizon);
  const source =
    labRes.ok && labRes.data
      ? labRes.data
      : intelRes.ok && intelRes.data
        ? intelRes.data
        : null;

  if (source) {
    if (typeof source.tigerSpotCprCents === "number") {
      base.tigerSpotCprCents = Math.max(0, source.tigerSpotCprCents);
    }
    if (typeof source.marketIndexCprCents === "number") {
      base.marketIndexCprCents = Math.max(0, source.marketIndexCprCents);
    }
    if (typeof source.spreadBps === "number") {
      base.spreadBps = Math.round(source.spreadBps);
    } else if (base.marketIndexCprCents > 0) {
      base.spreadBps = Math.round(
        ((base.tigerSpotCprCents - base.marketIndexCprCents) / base.marketIndexCprCents) * 10000,
      );
    }
    if (typeof source.shortageProbabilityPct === "number") {
      base.shortageProbabilityPct = Math.min(100, Math.max(0, source.shortageProbabilityPct));
    }

    if (Array.isArray(source.series)) {
      const parsedSeries: MarketLabPricePoint[] = [];
      for (const item of source.series) {
        if (!item || typeof item !== "object") continue;
        const r = item as Record<string, unknown>;
        parsedSeries.push({
          dateLabel: typeof r.dateLabel === "string" ? r.dateLabel : "—",
          tigerSpotCprCents: Math.max(0, Number(r.tigerSpotCprCents ?? 0)),
          marketIndexCprCents: Math.max(0, Number(r.marketIndexCprCents ?? 0)),
          forecastCprCents: Math.max(0, Number(r.forecastCprCents ?? 0)),
          shortageProbabilityPct: Math.min(100, Math.max(0, Number(r.shortageProbabilityPct ?? 0))),
        });
      }
      base.series = parsedSeries;
    }

    if (Array.isArray(source.skuForecasts)) {
      const parsedForecasts: MarketLabSkuForecast[] = [];
      for (const item of source.skuForecasts) {
        if (!item || typeof item !== "object") continue;
        const r = item as Record<string, unknown>;
        parsedForecasts.push({
          caliber: typeof r.caliber === "string" ? r.caliber : "—",
          mpn: typeof r.mpn === "string" ? r.mpn : "—",
          tigerSpotCprCents: Math.max(0, Number(r.tigerSpotCprCents ?? 0)),
          marketIndexCprCents: Math.max(0, Number(r.marketIndexCprCents ?? 0)),
          spreadBps: Math.round(Number(r.spreadBps ?? 0)),
          forecast7dCprCents: Math.max(0, Number(r.forecast7dCprCents ?? 0)),
          forecast30dCprCents: Math.max(0, Number(r.forecast30dCprCents ?? 0)),
          forecast90dCprCents: Math.max(0, Number(r.forecast90dCprCents ?? 0)),
          shortageProbabilityPct: Math.min(100, Math.max(0, Number(r.shortageProbabilityPct ?? 0))),
          regime:
            r.regime === "SURPLUS" ||
            r.regime === "BALANCED" ||
            r.regime === "TIGHTENING" ||
            r.regime === "SHORTAGE"
              ? r.regime
              : "NEUTRAL",
        });
      }
      base.skuForecasts = parsedForecasts;
    }

    if (Array.isArray(source.macroDrivers) && source.macroDrivers.length > 0) {
      const parsedDrivers: MarketLabMacroDriver[] = [];
      for (const item of source.macroDrivers) {
        if (!item || typeof item !== "object") continue;
        const r = item as Record<string, unknown>;
        const cat =
          r.category === "SHIPPING" || r.category === "WEATHER" || r.category === "GEOPOLITICS"
            ? r.category
            : "SHIPPING";
        parsedDrivers.push({
          category: cat,
          title: typeof r.title === "string" ? r.title : cat,
          metricLabel: typeof r.metricLabel === "string" ? r.metricLabel : "Index",
          metricValue: typeof r.metricValue === "string" ? r.metricValue : "0.0",
          impactScore: Math.max(0, Math.min(100, Number(r.impactScore ?? 0))),
          direction: r.direction === "UP" || r.direction === "DOWN" ? r.direction : "FLAT",
          summary: typeof r.summary === "string" ? r.summary : "—",
        });
      }
      if (parsedDrivers.length > 0) {
        base.macroDrivers = parsedDrivers;
      }
    }
  }

  return base;
}

export function useMarketLabData(horizon: MarketLabHorizon): ApiState<MarketLabPayload> {
  const [data, setData] = useState<MarketLabPayload>(() => emptyMarketLab(horizon));
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchMarketLabPayload(horizon, controller.signal).then((result) => {
      if (!result || controller.signal.aborted) return;
      setData(result);
      setError(null);
      setLastUpdatedAt(new Date().toISOString());
      setLoading(false);
    });
    return () => controller.abort();
  }, [horizon]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await fetchMarketLabPayload(horizon);
    if (!result) return;
    setData(result);
    setLastUpdatedAt(new Date().toISOString());
    setLoading(false);
  }, [horizon]);

  return { data, loading, error, lastUpdatedAt, refresh };
}
