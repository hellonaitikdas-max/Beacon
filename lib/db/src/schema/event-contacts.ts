import { pgTable, serial, integer, text, unique, foreignKey, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { institutionsTable } from "./institutions";
import { membersTable } from "./members";
import { eventsTable } from "./events";

export const eventContactsTable = pgTable("event_contacts", {
  id: serial("id").primaryKey(),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  eventId: integer("event_id").notNull(),
  memberId: integer("member_id").notNull(),
  status: text("status", { enum: ["pending", "accepted", "declined"] }).notNull().default("pending"),
}, (t) => [
  unique("contact_event_member_unique").on(t.institutionId, t.eventId, t.memberId),
  foreignKey({ name: "contact_event_tenant_fk", columns: [t.eventId, t.institutionId], foreignColumns: [eventsTable.id, eventsTable.institutionId] }).onDelete("cascade"),
  foreignKey({ name: "contact_member_tenant_fk", columns: [t.memberId, t.institutionId], foreignColumns: [membersTable.id, membersTable.institutionId] }),
  check("contact_status_valid", sql`${t.status} IN ('pending','accepted','declined')`),
]);
export const insertEventContactSchema = createInsertSchema(eventContactsTable).omit({ id: true });
export type EventContactRecord = typeof eventContactsTable.$inferSelect;
