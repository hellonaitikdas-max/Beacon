import { pgTable, serial, integer, text, timestamp, index, foreignKey, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { institutionsTable } from "./institutions";
import { membersTable } from "./members";
import { directorySectionsTable } from "./directory-sections";

export const campusGroupsTable = pgTable("campus_groups", {
  id: serial("id").primaryKey(),
  sectionId: integer("section_id"),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  submittedBy: integer("submitted_by").notNull(),
  name: text("name").notNull(),
  category: text("category", { enum: ["club", "hostel", "academic", "other"] }).notNull(),
  description: text("description").notNull(),
  inviteUrl: text("invite_url").notNull(),
  status: text("status", { enum: ["pending", "approved", "rejected"] }).notNull().default("pending"),
  reviewedBy: integer("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ name: "group_section_tenant_fk", columns: [t.sectionId, t.institutionId], foreignColumns: [directorySectionsTable.id, directorySectionsTable.institutionId] }),
  index("campus_groups_tenant_status_idx").on(t.institutionId, t.status),
  foreignKey({ name: "campus_group_submitter_tenant_fk", columns: [t.submittedBy, t.institutionId], foreignColumns: [membersTable.id, membersTable.institutionId] }),
  foreignKey({ name: "campus_group_reviewer_tenant_fk", columns: [t.reviewedBy, t.institutionId], foreignColumns: [membersTable.id, membersTable.institutionId] }),
  check("campus_group_category_valid", sql`${t.category} IN ('club', 'hostel', 'academic', 'other')`),
  check("campus_group_status_valid", sql`${t.status} IN ('pending', 'approved', 'rejected')`),
  check("campus_group_text_valid", sql`length(trim(${t.name})) BETWEEN 2 AND 120 AND length(${t.description}) <= 500`),
  check("campus_group_link_valid", sql`${t.inviteUrl} ~ '^https://chat[.]whatsapp[.]com/[A-Za-z0-9]{22}$'`),
  check("campus_group_review_valid", sql`(${t.status} = 'pending' AND ${t.reviewedBy} IS NULL AND ${t.reviewedAt} IS NULL) OR (${t.status} <> 'pending' AND ${t.reviewedBy} IS NOT NULL AND ${t.reviewedAt} IS NOT NULL)`),
]);
export const insertCampusGroupSchema = createInsertSchema(campusGroupsTable).omit({ id: true, createdAt: true });
export type CampusGroupRecord = typeof campusGroupsTable.$inferSelect;
