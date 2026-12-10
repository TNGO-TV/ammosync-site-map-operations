"use client";

import type { MarketLabHorizon, MarketLabPricePoint } from "@/lib/api-client";

const HORIZON_TICKS: Record<MarketLabHorizon, readonly string[]> = {
  "7d": ["D-6", "D-4", "D-2", "T0", "+2d", "+5d", "+7d"],
  "30d": ["D-30", "D-20", "D-10", "T0", "+10d", "+20d", "+30d"],
  "90d": ["D-90", "D-60", "D-30", "T0", "+30d", "+60d", "+90d"],
};

export function PriceForecastChart({
  series,
  horizon,
}: {
  series: MarketLabPricePoint[];
  horizon: MarketLabHorizon;
}) {
  const width = 680;
  const height = 220;
  const padLeft = 54;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allValues = series.flatMap((p) => [
    p.tigerSpotCprCents,
    p.marketIndexCprCents,
    p.forecastCprCents,
  ]);
  const maxVal = allValues.length > 0 ? Math.max(...allValues, 10) : 100;
  const yMax = Math.ceil(maxVal / 10) * 10;
  const yTicks = [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax];

  const xTicks =
    series.length >= 2
      ? series.map((p) => p.dateLabel)
      : [...HORIZON_TICKS[horizon]];

  const mapX = (index: number, total: number) =>
    total <= 1 ? padLeft : padLeft + (index / (total - 1)) * plotW;
  const mapY = (val: number) => padTop + plotH - (Math.max(0, val) / yMax) * plotH;

  const buildPath = (getter: (p: MarketLabPricePoint) => number) => {
    if (series.length === 0) return "";
    return series
      .map((pt, i) => `${i === 0 ? "M" : "L"}${mapX(i, series.length).toFixed(1)},${mapY(getter(pt)).toFixed(1)}`)
      .join(" ");
  };

  const spotPath = buildPath((p) => p.tigerSpotCprCents);
  const indexPath = buildPath((p) => p.marketIndexCprCents);
  const forecastPath = buildPath((p) => p.forecastCprCents);

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="term-chart-svg"
        role="img"
        aria-label={`Tiger spot versus market index and ${horizon} CPR forecast chart`}
      >
        {/* Grid & Y-axis ticks */}
        {yTicks.map((tick) => {
          const y = mapY(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke={tick === 0 ? "#343e4e" : "#1c222c"}
                strokeWidth={tick === 0 ? 1.25 : 1}
              />
              <text
                x={padLeft - 8}
                y={y + 3}
                textAnchor="end"
                fill="#8a95a5"
                fontSize="10"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                ${(tick / 100).toFixed(2)}
              </text>
            </g>
          );
        })}

        {/* Y-axis spine */}
        <line
          x1={padLeft}
          y1={padTop}
          x2={padLeft}
          y2={padTop + plotH}
          stroke="#343e4e"
          strokeWidth="1"
        />

        {/* X-axis ticks */}
        {xTicks.map((label, idx) => {
          const step = xTicks.length > 7 ? Math.ceil(xTicks.length / 7) : 1;
          if (idx % step !== 0 && idx !== xTicks.length - 1) return null;
          const x = mapX(idx, xTicks.length);
          return (
            <text
              key={`${label}-${idx}`}
              x={x}
              y={height - 8}
              textAnchor="middle"
              fill="#626d7d"
              fontSize="10"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            >
              {label}
            </text>
          );
        })}

        {/* Zero baseline when empty, or live series paths */}
        {series.length === 0 ? (
          <>
            <line
              x1={padLeft}
              y1={mapY(0)}
              x2={width - padRight}
              y2={mapY(0)}
              stroke="#d98a4e"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            <text
              x={padLeft + plotW / 2}
              y={padTop + plotH / 2}
              textAnchor="middle"
              fill="#626d7d"
              fontSize="11"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            >
              0.000 CPR · AWAITING LIVE MARKET LAB FEED ({horizon.toUpperCase()})
            </text>
          </>
        ) : (
          <>
            <path d={indexPath} fill="none" stroke="#8a95a5" strokeWidth="1.5" />
            <path d={spotPath} fill="none" stroke="#d98a4e" strokeWidth="2" />
            <path
              d={forecastPath}
              fill="none"
              stroke="#22c55e"
              strokeWidth="1.5"
              strokeDasharray="5 3"
            />
          </>
        )}
      </svg>

      <div className="term-chart-legend" style={{ marginBlockStart: 8 }}>
        <span className="term-legend-item">
          <span className="term-legend-swatch" style={{ background: "#d98a4e" }} />
          Tiger Spot CPR
        </span>
        <span className="term-legend-item">
          <span className="term-legend-swatch" style={{ background: "#8a95a5" }} />
          Market Index CPR
        </span>
        <span className="term-legend-item">
          <span className="term-legend-swatch" style={{ background: "#22c55e" }} />
          {horizon.toUpperCase()} Forecast Curve
        </span>
      </div>
    </div>
  );
}

export function ShortageProbabilityChart({
  series,
  horizon,
}: {
  series: MarketLabPricePoint[];
  horizon: MarketLabHorizon;
}) {
  const width = 680;
  const height = 220;
  const padLeft = 46;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const yTicks = [0, 25, 50, 75, 100];
  const xTicks =
    series.length >= 2
      ? series.map((p) => p.dateLabel)
      : [...HORIZON_TICKS[horizon]];

  const mapX = (index: number, total: number) =>
    total <= 1 ? padLeft : padLeft + (index / (total - 1)) * plotW;
  const mapY = (val: number) =>
    padTop + plotH - (Math.min(100, Math.max(0, val)) / 100) * plotH;

  const probPath =
    series.length > 0
      ? series
          .map(
            (pt, i) =>
              `${i === 0 ? "M" : "L"}${mapX(i, series.length).toFixed(1)},${mapY(pt.shortageProbabilityPct).toFixed(1)}`,
          )
          .join(" ")
      : "";

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="term-chart-svg"
        role="img"
        aria-label={`Shortage probability percentage over ${horizon} horizon`}
      >
        {yTicks.map((tick) => {
          const y = mapY(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke={tick === 0 ? "#343e4e" : "#1c222c"}
                strokeWidth={tick === 0 ? 1.25 : 1}
              />
              <text
                x={padLeft - 8}
                y={y + 3}
                textAnchor="end"
                fill="#8a95a5"
                fontSize="10"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                {tick}%
              </text>
            </g>
          );
        })}

        <line
          x1={padLeft}
          y1={padTop}
          x2={padLeft}
          y2={padTop + plotH}
          stroke="#343e4e"
          strokeWidth="1"
        />

        {xTicks.map((label, idx) => {
          const step = xTicks.length > 7 ? Math.ceil(xTicks.length / 7) : 1;
          if (idx % step !== 0 && idx !== xTicks.length - 1) return null;
          const x = mapX(idx, xTicks.length);
          return (
            <text
              key={`${label}-${idx}`}
              x={x}
              y={height - 8}
              textAnchor="middle"
              fill="#626d7d"
              fontSize="10"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            >
              {label}
            </text>
          );
        })}

        {series.length === 0 ? (
          <>
            <line
              x1={padLeft}
              y1={mapY(0)}
              x2={width - padRight}
              y2={mapY(0)}
              stroke="#ef4444"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            <text
              x={padLeft + plotW / 2}
              y={padTop + plotH / 2}
              textAnchor="middle"
              fill="#626d7d"
              fontSize="11"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            >
              0.0% SHORTAGE PROBABILITY · BASELINE ({horizon.toUpperCase()})
            </text>
          </>
        ) : (
          <path d={probPath} fill="none" stroke="#ef4444" strokeWidth="2" />
        )}
      </svg>

      <div className="term-chart-legend" style={{ marginBlockStart: 8 }}>
        <span className="term-legend-item">
          <span className="term-legend-swatch" style={{ background: "#ef4444" }} />
          Shortage Probability % ({horizon.toUpperCase()})
        </span>
      </div>
    </div>
  );
}
