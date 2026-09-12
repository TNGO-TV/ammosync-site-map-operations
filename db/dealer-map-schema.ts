import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// Site-owned participation/claims only. Tervory registry and research remain VPS-owned.
export const dealerMapProfiles = sqliteTable("dealer_map_profiles", {
  licenseId: text("license_id").primaryKey(), addressKey: text("address_key").notNull(),
  participation: text("participation").notNull().default("UNJOINED"),
  latitudeE6: integer("latitude_e6"), longitudeE6: integer("longitude_e6"), precision: text("precision"),
  coordinateSource: text("coordinate_source"), coordinatesPublic: integer("coordinates_public").notNull().default(0),
  updatedAt: text("updated_at").notNull(), updatedBy: text("updated_by").notNull(), version: integer("version").notNull(),
}, t => [
  check("dealer_map_participation", sql`${t.participation} in ('JOINED','UNJOINED','PAUSED')`),
  check("dealer_map_coordinates", sql`(${t.latitudeE6} is null and ${t.longitudeE6} is null and ${t.precision} is null and ${t.coordinatesPublic} = 0) or (${t.latitudeE6} is not null and ${t.longitudeE6} is not null and ${t.precision} is not null and ${t.coordinateSource} is not null and ${t.latitudeE6} between -90000000 and 90000000 and ${t.longitudeE6} between -180000000 and 180000000 and ${t.precision} in ('ADDRESS','AREA') and length(${t.coordinateSource}) >= 8)`),
  check("dealer_map_public", sql`${t.coordinatesPublic} in (0,1)`),
]);
export const dealerMapEvents = sqliteTable("dealer_map_events", {
  id: text("id").primaryKey(), licenseId: text("license_id").notNull(), version: integer("version").notNull(),
  actorId: text("actor_id").notNull(), recordedAt: text("recorded_at").notNull(), note: text("note").notNull(), profileJson: text("profile_json").notNull(),
}, t => [uniqueIndex("dealer_map_event_version").on(t.licenseId, t.version)]);
export const dealerMapClaims = sqliteTable("dealer_map_claims", {
  id: text("id").primaryKey(), licenseId: text("license_id").notNull(), addressKey: text("address_key").notNull(),
  claimantId: text("claimant_id").notNull(), claimantEmail: text("claimant_email").notNull(),
  status: text("status").notNull().default("PENDING"), version: integer("version").notNull().default(0),
  licenseNumber: text("license_number"), stateCode: text("state_code"), businessName: text("business_name"), reviewedAt: text("reviewed_at"),
  contactName: text("contact_name").notNull(), businessRole: text("business_role").notNull(), note: text("note").notNull(), createdAt: text("created_at").notNull(),
}, t => [uniqueIndex("dealer_map_claim_identity").on(t.licenseId, t.claimantId), index("dealer_map_claimant").on(t.claimantId), index("dealer_claim_inbox").on(t.status,t.createdAt,t.id)]);

export const dealerClaimEvents = sqliteTable("dealer_claim_events", {
  id: text("id").primaryKey(), claimId: text("claim_id").notNull().references(() => dealerMapClaims.id),
  version: integer("version").notNull(), status: text("status").notNull(),
  actorId: text("actor_id").notNull(), recordedAt: text("recorded_at").notNull(), note: text("note").notNull(),
}, t => [uniqueIndex("dealer_claim_event_version").on(t.claimId,t.version), check("dealer_claim_event_status",sql`${t.status} in ('PENDING','NEEDS_INFO','VERIFIED','REJECTED')`)]);
