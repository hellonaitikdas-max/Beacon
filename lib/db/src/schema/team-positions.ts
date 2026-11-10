import { pgTable, serial, integer, text, foreignKey, unique, index, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { teamsTable } from "./teams";
import { institutionsTable } from "./institutions";

export const teamPositionsTable = pgTable("team_positions", {
  id: serial("id").primaryKey(),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  teamId: integer("team_id").notNull(),
  roleTitle: text("role_title").notNull(),
  skillsRequired: text("skills_required").notNull().default(""),
  spotsTotal: integer("spots_total").notNull(),
}, (t) => [
  index("team_position_institution_idx").on(t.institutionId),
  unique("position_team_tenant_unique").on(t.id, t.teamId, t.institutionId),
  foreignKey({ name: "team_position_team_tenant_fk", columns: [t.teamId, t.institutionId], foreignColumns: [teamsTable.id, teamsTable.institutionId] }).onDelete("cascade"),
  check("position_capacity_valid", sql`${t.spotsTotal} BETWEEN 1 AND 99`),
]);
export const insertTeamPositionSchema = createInsertSchema(teamPositionsTable).omit({ id: true });
export type TeamPositionRecord = typeof teamPositionsTable.$inferSelect;
