import type { DealerLocation } from "./contracts";
// Fictional locations, arbitrary demonstration coordinates. Never used by a server data route.
export const DEMO_LOCATIONS: DealerLocation[] = [
  { id: "demo-north", licenseNumber: "DEMO", name: "Example Northern Dealer", city: "Reno area", state: "NV", participation: "JOINED", coordinates: { latitude: 39.55, longitude: -119.8, precision: "AREA" }, website: null, updatedAt: null, demo: true },
  { id: "demo-carson", licenseNumber: "DEMO", name: "Example Carson Dealer", city: "Carson City area", state: "NV", participation: "UNJOINED", coordinates: { latitude: 39.16, longitude: -119.72, precision: "AREA" }, website: null, updatedAt: null, demo: true },
  { id: "demo-east", licenseNumber: "DEMO", name: "Example Eastern Dealer", city: "Elko area", state: "NV", participation: "UNJOINED", coordinates: { latitude: 40.84, longitude: -115.76, precision: "AREA" }, website: null, updatedAt: null, demo: true },
  { id: "demo-south", licenseNumber: "DEMO", name: "Example Southern Dealer", city: "Las Vegas area", state: "NV", participation: "JOINED", coordinates: { latitude: 36.18, longitude: -115.18, precision: "AREA" }, website: null, updatedAt: null, demo: true },
  { id: "demo-paused", licenseNumber: "DEMO", name: "Example Paused Dealer", city: "Henderson area", state: "NV", participation: "PAUSED", coordinates: { latitude: 36.03, longitude: -114.95, precision: "AREA" }, website: null, updatedAt: null, demo: true },
];
