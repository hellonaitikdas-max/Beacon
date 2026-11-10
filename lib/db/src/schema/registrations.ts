import { pgTable, serial, integer, timestamp, foreignKey, unique, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { institutionsTable } from "./institutions";
import { membersTable } from "./members";
import { eventsTable } from "./events";
import { teamsTable } from "./teams";

export const registrationsTable = pgTable("registrations", {
  id: serial("id").primaryKey(),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  eventId: integer("event_id").notNull(),
  memberId: integer("member_id").notNull(),
  teamId: integer("team_id"),
  registeredAt: timestamp("registered_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("registration_member_event_unique").on(t.institutionId, t.eventId, t.memberId),
  index("registration_event_tenant_idx").on(t.institutionId, t.eventId),
  foreignKey({ columns: [t.eventId, t.institutionId], foreignColumns: [eventsTable.id, eventsTable.institutionId], name: "registration_event_tenant_fk" }).onDelete("cascade"),
  foreignKey({ columns: [t.memberId, t.institutionId], foreignColumns: [membersTable.id, membersTable.institutionId], name: "registration_member_tenant_fk" }),
  foreignKey({ columns: [t.teamId, t.eventId, t.memberId, t.institutionId], foreignColumns: [teamsTable.id, teamsTable.eventId, teamsTable.leaderId, teamsTable.institutionId], name: "registration_team_leader_tenant_fk" }),
]);
export const insertRegistrationSchema = createInsertSchema(registrationsTable).omit({ id: true, registeredAt: true });
export type RegistrationRecord = typeof registrationsTable.$inferSelect;
