// Pure helpers for the dealer map. No network, no data.
// Dots sit at their true projected point. Only when two name + dot labels would overlap on screen
// (dealers that share a city fallback point, or sit very close at this zoom) is a dot nudged down,
// just far enough that no label stacks on another.
export type NudgeDealer = { id: string; x: number; y: number; name: string };
export type NudgeSlot = { id: string; dx: number; dy: number };

export const LABEL_ROW_PX = 18;
export const labelWidth = (name: string) => 22 + Math.ceil(name.length * 6.6);

export function nudgeApart(dealers: readonly NudgeDealer[], rowPx = LABEL_ROW_PX): NudgeSlot[] {
  const order = [...dealers].sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
  const placed: { x: number; y: number; w: number }[] = [];
  const out: NudgeSlot[] = [];
  for (const d of order) {
    const w = labelWidth(d.name);
    let y = d.y;
    for (let guard = 0; guard < 500; guard++) {
      const hit = placed.find((p) => Math.abs(p.y - y) < rowPx && d.x < p.x + p.w && p.x < d.x + w);
      if (!hit) break;
      y = hit.y + rowPx;
    }
    placed.push({ x: d.x, y, w });
    out.push({ id: d.id, dx: 0, dy: y - d.y });
  }
  return out;
}
