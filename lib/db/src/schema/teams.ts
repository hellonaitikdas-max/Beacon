import { pgTable, serial, integer, text, timestamp, foreignKey, unique, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { institutionsTable } from "./institutions";
import { membersTable } from "./members";
import { eventsTable } from "./events";

// Null eventId identifies an external-event team; details live in external_events.
export const teamsTable = pgTable("teams", {
  id: serial("id").primaryKey(),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  leaderId: integer("leader_id").notNull(),
  eventId: integer("event_id"),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("team_institution_idx").on(t.institutionId),
  unique("team_id_institution_unique").on(t.id, t.institutionId),
  unique("team_registration_identity_unique").on(t.id, t.eventId, t.leaderId, t.institutionId),
  unique("team_leader_event_unique").on(t.institutionId, t.eventId, t.leaderId),
  foreignKey({ columns: [t.leaderId, t.institutionId], foreignColumns: [membersTable.id, membersTable.institutionId], name: "team_leader_tenant_fk" }),
  foreignKey({ columns: [t.eventId, t.institutionId], foreignColumns: [eventsTable.id, eventsTable.institutionId], name: "team_event_tenant_fk" }).onDelete("cascade"),
]);
export const insertTeamSchema = createInsertSchema(teamsTable).omit({ id: true, createdAt: true });
export type EventTeamRecord = typeof teamsTable.$inferSelect;
