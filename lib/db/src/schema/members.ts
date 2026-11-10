import { pgTable, serial, text, integer, timestamp, index, check, foreignKey, unique } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { institutionsTable } from "./institutions";
import { inviteCodesTable } from "./invites";

export const membersTable = pgTable("members", {
  id: serial("id").primaryKey(),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  authId: text("auth_id").notNull().unique(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  skills: text("skills").notNull().default(""),
  role: text("role", { enum: ["member", "organiser", "faculty", "admin"] }).notNull(),
  joinedViaCodeId: integer("joined_via_code_id"),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("member_institution_idx").on(t.institutionId),
  unique("member_id_institution_unique").on(t.id, t.institutionId),
  check("member_role_valid", sql`${t.role} IN ('member', 'organiser', 'faculty', 'admin')`),
  check("member_skills_length_valid", sql`length(${t.skills}) <= 1000`),
  foreignKey({
    columns: [t.joinedViaCodeId, t.institutionId],
    foreignColumns: [inviteCodesTable.id, inviteCodesTable.institutionId],
    name: "member_code_tenant_fk",
  }),
]);
export const insertMemberSchema = createInsertSchema(membersTable).omit({ id: true, joinedAt: true });
export type Member = typeof membersTable.$inferSelect;
