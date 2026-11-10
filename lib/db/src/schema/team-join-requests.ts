import { pgTable, serial, integer, text, timestamp, foreignKey, unique, index, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { membersTable } from "./members";
import { institutionsTable } from "./institutions";
import { teamPositionsTable } from "./team-positions";

// Accepted requests are the roster source of truth; filled seats are derived,
// never a separately mutable counter.
export const teamJoinRequestsTable = pgTable("team_join_requests", {
  id: serial("id").primaryKey(),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  teamId: integer("team_id").notNull(),
  positionId: integer("position_id").notNull(),
  applicantId: integer("applicant_id").notNull(),
  message: text("message").notNull().default(""),
  status: text("status", { enum: ["pending", "accepted", "declined"] }).notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("team_request_institution_idx").on(t.institutionId),
  unique("team_applicant_unique").on(t.institutionId, t.teamId, t.applicantId),
  foreignKey({ name: "team_request_position_tenant_fk", columns: [t.positionId, t.teamId, t.institutionId], foreignColumns: [teamPositionsTable.id, teamPositionsTable.teamId, teamPositionsTable.institutionId] }).onDelete("cascade"),
  foreignKey({ name: "team_request_applicant_tenant_fk", columns: [t.applicantId, t.institutionId], foreignColumns: [membersTable.id, membersTable.institutionId] }),
  check("team_request_status_valid", sql`${t.status} IN ('pending', 'accepted', 'declined')`),
]);
export const insertTeamJoinRequestSchema = createInsertSchema(teamJoinRequestsTable).omit({ id: true, createdAt: true });
export type TeamJoinRequestRecord = typeof teamJoinRequestsTable.$inferSelect;
