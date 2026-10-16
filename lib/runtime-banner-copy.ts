/**
 * Runtime banner copy. Renders nothing in PRODUCTION.
 * Production hosts never show the word "demo": a refused DEMO resolves to LIVE_BLOCKED there.
 * Figma: bVqvNlazATZxZRQiWl0N4f, "Runtime banner" frames (Review pending).
 */
export type RuntimeBannerCopy = { tone: "error" | "locked" | "info"; text: string };

export function runtimeBannerCopy(mode: string, production: boolean): RuntimeBannerCopy | null {
  if (mode === "PRODUCTION") return null;
  if (mode === "PILOT") return { tone: "locked", text: "Payments locked: no money moves yet" };
  if (mode === "DEMO" && !production) return { tone: "info", text: "Demo: no real money moves" };
  return { tone: "error", text: "Configuration error: transactions disabled" };
}
