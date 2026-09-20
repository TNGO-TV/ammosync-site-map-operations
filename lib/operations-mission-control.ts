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
  asOf: "2026-09-20T21:20:00+02:00",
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
        "Anonymous probe on ammosync-site-staging: / /dealers /assets /dealer-map = 200. /app /dealer /operations /join = 307 → /auth/sign-in. #55 branded sign-in is on main (c7e1aa16). Worker deploy of that page is Command — this book does not claim staging already serves the branded 200.",
    },
    {
      id: "open-prs",
      label: "Open PRs",
      status: "HOLD · Jonathan merge",
      tone: "pending",
      detail:
        "On main already: #59 #57 #61 #62 #54 #56 #58 #60 #64 #55. Open Site: #65 Mission Control restore-and-splice (this PR), then #46 homepage rebase. Site thread does not merge.",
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
