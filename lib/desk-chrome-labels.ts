export type DeskEnvironmentMode = "DEMO" | "PILOT" | "PRODUCTION";

/** Visible desk status. Internal mode stays DEMO | PILOT | PRODUCTION. */
export function deskModeLabel(mode: DeskEnvironmentMode = "DEMO") {
  if (mode === "PRODUCTION") return "LIVE";
  if (mode === "PILOT") return "PILOT";
  return "TEST";
}

export const DESK_CAPTURE_BADGE = "TEST · capture off";
