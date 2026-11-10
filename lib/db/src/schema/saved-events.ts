import { pgTable, serial, integer, timestamp, unique, foreignKey } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { institutionsTable } from "./institutions";
import { membersTable } from "./members";
import { eventsTable } from "./events";

export const savedEventsTable = pgTable("saved_events", {
  id: serial("id").primaryKey(),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  memberId: integer("member_id").notNull(),
  eventId: integer("event_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("saved_event_member_unique").on(t.institutionId, t.memberId, t.eventId),
  foreignKey({ columns: [t.memberId, t.institutionId], foreignColumns: [membersTable.id, membersTable.institutionId], name: "saved_member_tenant_fk" }).onDelete("cascade"),
  foreignKey({ columns: [t.eventId, t.institutionId], foreignColumns: [eventsTable.id, eventsTable.institutionId], name: "saved_event_tenant_fk" }).onDelete("cascade"),
]);

export const insertSavedEventSchema = createInsertSchema(savedEventsTable).omit({ id: true, createdAt: true });
export type SavedEventRecord = typeof savedEventsTable.$inferSelect;
