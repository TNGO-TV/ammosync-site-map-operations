import { addressKey, type MapProfile, type RegistryLocation } from "./contracts";
// Store-published coordinates reviewed against the live Nevada registry on 2026-09-08.
// A saved owner profile always takes precedence, including an explicitly removed pin.
export const NEVADA_PILOT = [
  { id:"tervory_lic_9880030106975", license:"9-88-003-01-7E-06975", identity:["BASS PRO OUTDOOR WORLD, LLC","8200 DEAN MARTIN DR","LAS VEGAS","NV","89139"], lat:36040762,lng:-115182413,source:"https://stores.basspro.com/us/nv/las-vegas/8200-dean-martin-dr.html" },
  { id:"tervory_lic_9880030102486", license:"9-88-003-01-7B-02486", identity:["SPORTSMAN'S WAREHOUSE INC","5647 CENTENNIAL CENTER BLVD","LAS VEGAS","NV","89149"],lat:36263739,lng:-115259354,source:"https://stores.sportsmans.com/sportsmans-warehouse/us/nv/las-vegas/5647-centennial-center-blvd" },
] as const;
export function pilotProfile(record:RegistryLocation,saved?:MapProfile|null):MapProfile|undefined {
  if(saved)return saved;
  const seed=NEVADA_PILOT.find(p=>p.id===record.licenseId && p.license===record.licenseNumber && JSON.stringify(p.identity)===addressKey(record));
  return seed ? {license_id:seed.id,address_key:addressKey(record),participation:"UNJOINED",latitude_e6:seed.lat,longitude_e6:seed.lng,precision:"ADDRESS",coordinate_source:seed.source,coordinates_public:1,updated_at:"2026-09-08T21:00:00.000Z",version:0} : undefined;
}
