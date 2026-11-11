import { pgTable, serial, integer, text, boolean, unique, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { institutionsTable } from "./institutions";

export const venuesTable = pgTable("venues", {
  id: serial("id").primaryKey(),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  name: text("name").notNull(),
  nameKey: text("name_key").notNull(),
  active: boolean("active").notNull().default(true),
}, (t) => [
  unique("venue_id_tenant_unique").on(t.id, t.institutionId),
  unique("venue_name_tenant_unique").on(t.institutionId, t.nameKey),
  check("venue_name_valid", sql`length(trim(${t.name})) BETWEEN 2 AND 120`),
]);
export const insertVenueSchema = createInsertSchema(venuesTable).omit({ id: true });
export type VenueRecord = typeof venuesTable.$inferSelect;
