import { pgTable, serial, text, integer, boolean, timestamp, index, check, unique } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { institutionsTable } from "./institutions";

export const inviteCodesTable = pgTable("invite_codes", {
  id: serial("id").primaryKey(),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  code: text("code").notNull().unique(),
  roleAssigned: text("role_assigned", { enum: ["member", "faculty"] }).notNull(),
  maxUses: integer("max_uses").notNull(),
  usedCount: integer("used_count").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("invite_institution_idx").on(t.institutionId),
  unique("invite_id_institution_unique").on(t.id, t.institutionId),
  check("invite_role_valid", sql`${t.roleAssigned} IN ('member', 'faculty')`),
  check("invite_usage_valid", sql`${t.maxUses} BETWEEN 1 AND 10000 AND ${t.usedCount} BETWEEN 0 AND ${t.maxUses}`),
]);
export const insertInviteSchema = createInsertSchema(inviteCodesTable).omit({ id: true, usedCount: true, createdAt: true });
export type Invite = typeof inviteCodesTable.$inferSelect;
