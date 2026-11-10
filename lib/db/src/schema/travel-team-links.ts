import { pgTable, integer, timestamp, primaryKey, foreignKey, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { travelRoutesTable } from "./travel-routes";
import { teamsTable } from "./teams";
import { institutionsTable } from "./institutions";

export const travelTeamLinksTable = pgTable("travel_team_links", {
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  routeId: integer("route_id").notNull(),
  teamId: integer("team_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ name: "travel_team_link_pk", columns: [t.institutionId, t.routeId, t.teamId] }),
  index("travel_team_link_tenant_team_idx").on(t.institutionId, t.teamId),
  foreignKey({ name: "travel_link_route_tenant_fk", columns: [t.routeId, t.institutionId], foreignColumns: [travelRoutesTable.id, travelRoutesTable.institutionId] }).onDelete("cascade"),
  foreignKey({ name: "travel_link_team_tenant_fk", columns: [t.teamId, t.institutionId], foreignColumns: [teamsTable.id, teamsTable.institutionId] }).onDelete("cascade"),
]);
export const insertTravelTeamLinkSchema = createInsertSchema(travelTeamLinksTable).omit({ createdAt: true });
export type TravelTeamLinkRecord = typeof travelTeamLinksTable.$inferSelect;
