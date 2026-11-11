import { pgTable, serial, integer, text, unique, foreignKey } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { institutionsTable } from "./institutions";

export const directorySectionsTable = pgTable("directory_sections", {
  id: serial("id").primaryKey(),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  name: text("name").notNull(),
  parentId: integer("parent_id"),
}, (t) => [
  unique("section_id_tenant_unique").on(t.id, t.institutionId),
  foreignKey({ name: "section_parent_tenant_fk", columns: [t.parentId, t.institutionId], foreignColumns: [t.id, t.institutionId] }),
]);
export const insertDirectorySectionSchema = createInsertSchema(directorySectionsTable).omit({ id: true });
export type DirectorySectionRecord = typeof directorySectionsTable.$inferSelect;
