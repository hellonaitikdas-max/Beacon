import { pgTable, serial, integer, text, jsonb, unique } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { institutionsTable } from "./institutions";

export const sampleRecordsTable = pgTable("sample_records", {
  id: serial("id").primaryKey(),
  institutionId: integer("institution_id").notNull().references(() => institutionsTable.id),
  tableName: text("table_name").notNull(),
  recordId: integer("record_id").notNull(),
  snapshot: jsonb("snapshot").notNull(),
}, (t) => [unique("sample_record_unique").on(t.institutionId, t.tableName, t.recordId)]);
export const insertSampleRecordSchema = createInsertSchema(sampleRecordsTable).omit({ id: true });
