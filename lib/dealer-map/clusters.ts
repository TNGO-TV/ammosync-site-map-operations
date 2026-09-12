import type { DealerLocation } from "./contracts";
export type PinGroup = { locations: DealerLocation[]; x:number; y:number };
// Group only the already-authorized public projection. Pixel positions are supplied
// by the map's active projection; no extra registry reads or invented coordinates.
export function groupPins(locations:DealerLocation[], project:(latitude:number,longitude:number)=>{x:number;y:number}, selectedId:string|null, radius=48):PinGroup[] {
  const groups:PinGroup[]=[];
  for(const location of [...locations].sort((a,b)=>a.id.localeCompare(b.id))){
    const c=location.coordinates;if(!c)continue;
    const point=project(c.latitude,c.longitude);
    if(!Number.isFinite(point.x)||!Number.isFinite(point.y))continue;
    const nearby=location.id===selectedId?undefined:groups.find(g=>g.locations[0].id!==selectedId&&Math.hypot(g.x-point.x,g.y-point.y)<=radius);
    if(nearby)nearby.locations.push(location);else groups.push({locations:[location],...point});
  }
  return groups;
}
export function groupSummary(locations:DealerLocation[]):string {
  const counts={JOINED:0,UNJOINED:0,PAUSED:0};for(const l of locations)counts[l.participation]++;
  return `${locations.length} dealers · ${counts.JOINED} joined · ${counts.UNJOINED} unjoined · ${counts.PAUSED} paused`;
}
