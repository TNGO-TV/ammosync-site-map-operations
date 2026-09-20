/**
 * Honest Mission Control book for /operations.
 *
 * This is a snapshot book, not a live Hermes pane and not a live GitHub poll.
 * Do not mark Hermes attached. Do not claim Stripe live. Do not invent smoke.
 */

export type MissionControlTone = "blocked" | "pending" | "verified";

export type MissionControlPanel = {
  id: "hermes" | "stripe" | "last-smoke" | "open-prs";
  label: string;
  status: string;
  tone: MissionControlTone;
  detail: string;
};

export type MissionControlBook = {
  asOf: string;
  worker: string;
  panels: readonly MissionControlPanel[];
};

export const OPERATIONS_MISSION_CONTROL: MissionControlBook = {
  asOf: "2026-09-20T20:46:00+02:00",
  worker: "ammosync-site-staging",
  panels: [
    {
      id: "hermes",
      label: "Hermes",
      status: "NOT ATTACHED",
      tone: "blocked",
      detail:
        "Hermes-ammosync is not attached to this Worker. This desk is not a live agent pane. Do not stand it up until Jonathan go after the build.",
    },
    {
      id: "stripe",
      label: "Stripe",
      status: "TEST",
      tone: "pending",
      detail:
        "TEST only. Production capture is OFF. Live cash stays locked. Deposit/delivery without a signed owner session fail closed (401/403).",
    },
    {
      id: "last-smoke",
      label: "Last smoke",
      status: "2026-09-20 20:46 SAST",
      tone: "pending",
      detail:
        "Anonymous probe on ammosync-site-staging: / /dealers /assets /dealer-map = 200. /app /dealer /operations /join = 307 → /auth/sign-in. /auth/sign-in still 302 → Google (M37 branded page is PR #55, not on main).",
    },
    {
      id: "open-prs",
      label: "Open PRs",
      status: "HOLD · Jonathan merge",
      tone: "pending",
      detail:
        "Land-now stack still open on main: #55 branded sign-in, #59 robots/favicon, #57 dealer tier honesty, #61 security headers, #62 OG demo shelf. Also open: #54 vault NaN, #56 release-requires-lot, #58 smoke renames, #60 marketing aliases, #46 homepage. Site thread does not merge.",
    },
  ],
};

export function missionControlPanel(id: MissionControlPanel["id"]): MissionControlPanel {
  const panel = OPERATIONS_MISSION_CONTROL.panels.find((row) => row.id === id);
  if (!panel) {
    throw new Error(`Unknown Mission Control panel: ${id}`);
  }
  return panel;
}
