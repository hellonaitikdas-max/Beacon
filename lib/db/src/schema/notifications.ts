import { pgTable, serial, integer, text, timestamp, foreignKey, unique, index, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { institutionsTable } from "./institutions";
import { membersTable } from "./members";

export const notificationsTable = pgTable("notifications", {
  id: serial("id").primaryKey(),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  recipientId: integer("recipient_id").notNull(),
  kind: text("kind", { enum: ["event_status", "team_join_request", "team_application_accepted", "external_team_created", "poc_invitation", "poc_response", "travel_match", "travel_link_request"] }).notNull(),
  sourceKey: text("source_key").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  href: text("href").notNull(),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("notification_source_unique").on(t.institutionId, t.recipientId, t.sourceKey),
  index("notification_inbox_idx").on(t.institutionId, t.recipientId, t.createdAt),
  foreignKey({ columns: [t.recipientId, t.institutionId], foreignColumns: [membersTable.id, membersTable.institutionId], name: "notification_recipient_tenant_fk" }).onDelete("cascade"),
  check("notification_kind_supported", sql`${t.kind} IN ('event_status','team_join_request','team_application_accepted','external_team_created','poc_invitation','poc_response','travel_match','travel_link_request')`),
  check("notification_text_valid", sql`length(trim(${t.title})) BETWEEN 1 AND 180 AND length(trim(${t.body})) BETWEEN 1 AND 500 AND ${t.href} LIKE '/workspace/%'`),
]);

export const insertNotificationSchema = createInsertSchema(notificationsTable).omit({ id: true, createdAt: true });
export type NotificationRecord = typeof notificationsTable.$inferSelect;
