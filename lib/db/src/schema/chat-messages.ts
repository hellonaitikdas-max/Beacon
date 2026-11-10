import { pgTable, serial, integer, text, timestamp, index, foreignKey, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { institutionsTable } from "./institutions";
import { membersTable } from "./members";

export const chatMessagesTable = pgTable("chat_messages", {
  id: serial("id").primaryKey(),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  authorId: integer("author_id").notNull(),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("chat_messages_tenant_id_idx").on(t.institutionId, t.id),
  foreignKey({ name: "chat_author_tenant_fk", columns: [t.authorId, t.institutionId], foreignColumns: [membersTable.id, membersTable.institutionId] }),
  check("chat_body_valid", sql`length(trim(${t.body})) BETWEEN 1 AND 2000`),
]);
export const insertChatMessageSchema = createInsertSchema(chatMessagesTable).omit({ id: true, createdAt: true });
export type ChatMessageRecord = typeof chatMessagesTable.$inferSelect;
