// Pure helpers for the dealer map. No network, no data.
export type StackDealer = { id: string; lat: number; lon: number };
export type StackSlot = { id: string; lat: number; lon: number; dx: number; dy: number };

// Dealers sharing one city centroid stack as name + dot rows (pixel offsets from the true point),
// wrapping into columns so every dealer keeps its own dot and name.
export function stackByCity(dealers: readonly StackDealer[], rowPx = 18, colPx = 210, maxRows = 12): StackSlot[] {
  const groups = new Map<string, StackDealer[]>();
  for (const d of dealers) {
    const key = `${d.lat},${d.lon}`;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const out: StackSlot[] = [];
  for (const members of groups.values()) {
    const rows = Math.min(members.length, Math.max(1, maxRows));
    members.forEach((d, j) => {
      const col = Math.floor(j / rows), row = j % rows;
      out.push({ id: d.id, lat: d.lat, lon: d.lon, dx: col * colPx, dy: members.length === 1 ? 0 : (row - (rows - 1) / 2) * rowPx });
    });
  }
  return out;
}
