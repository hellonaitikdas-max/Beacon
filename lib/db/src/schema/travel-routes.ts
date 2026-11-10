import { pgTable, serial, integer, text, date, timestamp, index, unique, foreignKey, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { institutionsTable } from "./institutions";
import { membersTable } from "./members";
import { eventsTable } from "./events";

export const travelRoutesTable = pgTable("travel_routes", {
  id: serial("id").primaryKey(),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  creatorId: integer("creator_id").notNull(),
  origin: text("origin").notNull(),
  destination: text("destination").notNull(),
  destinationKey: text("destination_key").notNull(),
  travelDate: date("travel_date", { mode: "string" }).notNull(),
  travelTime: text("travel_time").notNull(),
  type: text("type", { enum: ["ride_needed", "ride_offered"] }).notNull(),
  seatsAvailable: integer("seats_available").notNull(),
  budgetPaise: integer("budget_paise").notNull(),
  eventId: integer("event_id"),
  // External event identity is official URL + event date, not a team-owned
  // listing ID. A listing's deletion must not destroy another member's trip.
  externalEventKey: text("external_event_key"),
  externalEventName: text("external_event_name"),
  externalEventDate: date("external_event_date", { mode: "string" }),
  externalEventLink: text("external_event_link"),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("travel_route_id_tenant_unique").on(t.id, t.institutionId),
  index("travel_route_tenant_match_idx").on(t.institutionId, t.destinationKey, t.travelDate, t.travelTime),
  foreignKey({ name: "travel_route_creator_tenant_fk", columns: [t.creatorId, t.institutionId], foreignColumns: [membersTable.id, membersTable.institutionId] }),
  foreignKey({ name: "travel_route_event_tenant_fk", columns: [t.eventId, t.institutionId], foreignColumns: [eventsTable.id, eventsTable.institutionId] }),
  check("travel_route_kind_valid", sql`${t.type} IN ('ride_needed', 'ride_offered')`),
  check("travel_route_seats_valid", sql`${t.seatsAvailable} BETWEEN 1 AND 100`),
  check("travel_route_budget_valid", sql`${t.budgetPaise} BETWEEN 0 AND 100000000`),
  check("travel_route_time_valid", sql`${t.travelTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
  check("travel_route_version_valid", sql`${t.version} > 0`),
  check("travel_route_places_valid", sql`length(trim(${t.origin})) BETWEEN 2 AND 200 AND length(trim(${t.destination})) BETWEEN 2 AND 200 AND length(${t.destinationKey}) > 0`),
  check("travel_route_event_valid", sql`(${t.externalEventKey} IS NULL AND ${t.externalEventName} IS NULL AND ${t.externalEventDate} IS NULL AND ${t.externalEventLink} IS NULL) OR (${t.eventId} IS NULL AND ${t.externalEventKey} IS NOT NULL AND ${t.externalEventName} IS NOT NULL AND ${t.externalEventDate} IS NOT NULL AND ${t.externalEventLink} IS NOT NULL)`),
]);
export const insertTravelRouteSchema = createInsertSchema(travelRoutesTable).omit({ id: true, createdAt: true, updatedAt: true, version: true });
export type TravelRouteRecord = typeof travelRoutesTable.$inferSelect;
