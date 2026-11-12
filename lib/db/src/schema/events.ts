import { pgTable, serial, text, integer, timestamp, date, index, check, foreignKey, unique } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { institutionsTable } from "./institutions";
import { membersTable } from "./members";
import { venuesTable } from "./venues";

export const eventsTable = pgTable("events", {
  id: serial("id").primaryKey(),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  organiserId: integer("organiser_id").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  category: text("category", { enum: ["hackathon", "competition", "workshop", "seminar", "cultural", "sports", "other"] }).notNull(),
  customCategory: text("custom_category"),
  date: date("date", { mode: "string" }).notNull(),
  startTime: text("start_time").notNull(),
  endTime: text("end_time").notNull(),
  venue: text("venue").notNull(),
  venueId: integer("venue_id"),
  registrationDeadline: timestamp("registration_deadline", { withTimezone: true }).notNull(),
  participationType: text("participation_type", { enum: ["individual", "team", "volunteer"] }).notNull(),
  minTeamSize: integer("min_team_size"),
  maxTeamSize: integer("max_team_size"),
  status: text("status", { enum: ["pending", "approved", "rejected", "changes_requested"] }).notNull().default("pending"),
  adminFeedback: text("admin_feedback"),
  reviewedBy: integer("reviewed_by"),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("event_id_institution_unique").on(t.id, t.institutionId),
  index("event_tenant_status_date_idx").on(t.institutionId, t.status, t.date),
  index("event_tenant_organiser_idx").on(t.institutionId, t.organiserId),
  foreignKey({ name: "event_venue_tenant_fk", columns: [t.venueId, t.institutionId], foreignColumns: [venuesTable.id, venuesTable.institutionId] }),
  foreignKey({ columns: [t.organiserId, t.institutionId], foreignColumns: [membersTable.id, membersTable.institutionId], name: "event_organiser_tenant_fk" }),
  foreignKey({ columns: [t.reviewedBy, t.institutionId], foreignColumns: [membersTable.id, membersTable.institutionId], name: "event_reviewer_tenant_fk" }),
  check("event_status_valid", sql`${t.status} IN ('pending','approved','rejected','changes_requested')`),
  check("event_category_valid", sql`${t.category} IN ('hackathon','competition','workshop','seminar','cultural','sports','other')`),
  check("event_custom_category_valid", sql`${t.customCategory} IS NULL OR (${t.category} = 'other' AND length(trim(${t.customCategory})) BETWEEN 2 AND 80)`),
  check("event_team_size_valid", sql`(${t.participationType} IN ('individual','volunteer') AND ${t.maxTeamSize} IS NULL) OR (${t.participationType} = 'team' AND ${t.maxTeamSize} IS NOT NULL AND ${t.maxTeamSize} BETWEEN 2 AND 100)`),
  check("event_min_team_size_valid", sql`(${t.participationType} IN ('individual','volunteer') AND ${t.minTeamSize} IS NULL) OR (${t.participationType} = 'team' AND ${t.minTeamSize} IS NOT NULL AND ${t.minTeamSize} BETWEEN 1 AND ${t.maxTeamSize})`),
  check("event_time_valid", sql`${t.startTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND ${t.endTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND ${t.endTime} > ${t.startTime}`),
  check("event_version_valid", sql`${t.version} > 0`),
  check("event_feedback_required", sql`${t.status} NOT IN ('rejected','changes_requested') OR (${t.adminFeedback} IS NOT NULL AND length(trim(${t.adminFeedback})) > 0)`),
]);
export const insertEventSchema = createInsertSchema(eventsTable).omit({ id: true, createdAt: true, updatedAt: true, version: true });
export type CampusEventRecord = typeof eventsTable.$inferSelect;
