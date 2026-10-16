// Pure layout helpers for the dealer map. No network, no data. Tested in tests/dealer-map-street-search.test.mjs.
export type PlotDealer = { id: string; name: string; lat: number; lon: number };
export type PlotPoint = { id: string; name: string; x: number; y: number; showLabel: boolean; label?: string; labelLeft?: boolean };

// Equirectangular fit of city/state centroids into a width x height box, with latitude correction.
// Dealers sharing one centroid stack as rows so each keeps its own dot and name.
export function layoutDealers(dealers: readonly PlotDealer[], width: number, height: number, zoom = 1, pad = 48): PlotPoint[] {
  if (dealers.length === 0 || width <= 0 || height <= 0) return [];
  const lats = dealers.map((d) => d.lat), lons = dealers.map((d) => d.lon);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const k = Math.cos((midLat * Math.PI) / 180) || 1;
  const minX = Math.min(...lons) * k, maxX = Math.max(...lons) * k;
  const minY = -Math.max(...lats), maxY = -Math.min(...lats);
  const spanX = Math.max(maxX - minX, 0.05), spanY = Math.max(maxY - minY, 0.05);
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY) * zoom;
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  // Dealers sharing a centroid stack in columns of name + dot rows, centred on that city.
  const groups = new Map<string, number[]>();
  dealers.forEach((d, i) => {
    const key = `${d.lat},${d.lon}`;
    groups.set(key, [...(groups.get(key) ?? []), i]);
  });
  const ROW = 17, COL = 200;
  const perCol = Math.max(1, Math.floor((height - 16) / ROW));
  const points: PlotPoint[] = new Array(dealers.length);
  for (const members of groups.values()) {
    const d0 = dealers[members[0]];
    const baseX = width / 2 + (d0.lon * k - cx) * scale;
    const baseY = height / 2 + (-d0.lat - cy) * scale;
    const rows = Math.min(members.length, perCol);
    const cols = Math.ceil(members.length / perCol);
    const top = Math.min(Math.max(baseY - ((rows - 1) * ROW) / 2, 8), Math.max(8, height - 8 - (rows - 1) * ROW));
    const left = Math.max(8, Math.min(baseX, width - cols * COL));
    members.forEach((idx, j) => {
      const d = dealers[idx];
      const solo = members.length === 1;
      points[idx] = {
        id: d.id,
        name: d.name,
        x: solo ? baseX : left + Math.floor(j / perCol) * COL,
        y: solo ? baseY : top + (j % perCol) * ROW,
        showLabel: true,
      };
    });
  }
  return cullLabels(points, width, height);
}

// Hide a name only when it would print on top of another name at this zoom. Its dot stays,
// and the name is still in the list and on hover. Zoom in to see every name.
export function cullLabels(points: PlotPoint[], width: number, height: number, charWidth = 7.2, lineHeight = 14): PlotPoint[] {
  const boxes: Array<[number, number, number, number]> = [];
  return points.map((p) => {
    let name = p.name;
    let w = name.length * charWidth + 10;
    const roomRight = width - p.x - 14, roomLeft = p.x - 14;
    const labelLeft = w > roomRight && roomLeft > roomRight;
    const room = labelLeft ? roomLeft : roomRight;
    if (w > room) {
      const chars = Math.max(3, Math.floor((room - 10) / charWidth) - 1);
      name = `${p.name.slice(0, chars).trimEnd()}…`;
      w = name.length * charWidth + 10;
    }
    const box: [number, number, number, number] = labelLeft ? [p.x - w - 8, p.y - lineHeight / 2, p.x - 6, p.y + lineHeight / 2] : [p.x + 6, p.y - lineHeight / 2, p.x + w + 8, p.y + lineHeight / 2];
    const inside = p.x >= 0 && p.y >= 0 && p.x <= width && p.y <= height;
    const clash = boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
    if (!inside || clash) return { ...p, showLabel: false, labelLeft };
    boxes.push(box);
    return { ...p, label: name, labelLeft };
  });
}
