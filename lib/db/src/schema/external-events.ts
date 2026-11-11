import { pgTable, serial, integer, text, date, boolean, foreignKey, unique, index, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { institutionsTable } from "./institutions";
import { teamsTable } from "./teams";

export const externalEventsTable = pgTable("external_events", {
  id: serial("id").primaryKey(),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  postedByTeamId: integer("posted_by_team_id").notNull(),
  eventName: text("event_name").notNull(),
  eventDate: date("event_date", { mode: "string" }).notNull(),
  externalLink: text("external_link").notNull(),
  description: text("description").notNull().default(""),
  location: text("location").notNull().default(""),
  isExternal: boolean("is_external").notNull().default(true),
}, (t) => [
  index("external_event_institution_idx").on(t.institutionId),
  unique("external_team_unique").on(t.postedByTeamId, t.institutionId),
  foreignKey({ name: "external_event_team_tenant_fk", columns: [t.postedByTeamId, t.institutionId], foreignColumns: [teamsTable.id, teamsTable.institutionId] }).onDelete("cascade"),
  check("external_event_label_required", sql`${t.isExternal} = true`),
]);
export const insertExternalEventSchema = createInsertSchema(externalEventsTable).omit({ id: true });
export type ExternalEventRecord = typeof externalEventsTable.$inferSelect;
