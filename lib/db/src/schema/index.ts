// Export your models here. Add one export per file
// export * from "./posts";
//
// Each model/table should ideally be split into different files.
// Each model/table should define a Drizzle table, insert schema, and types:
//
//   import { pgTable, text, serial } from "drizzle-orm/pg-core";
//   import { createInsertSchema } from "drizzle-zod";
//   import { z } from "zod/v4";
//
//   export const postsTable = pgTable("posts", {
//     id: serial("id").primaryKey(),
//     title: text("title").notNull(),
//   });
//
//   export const insertPostSchema = createInsertSchema(postsTable).omit({ id: true });
//   export type InsertPost = z.infer<typeof insertPostSchema>;
//   export type Post = typeof postsTable.$inferSelect;

export * from "./institutions";
export * from "./invites";
export * from "./members";
export * from "./events";
export * from "./saved-events";
export * from "./teams";
export * from "./registrations";
export * from "./team-positions";
export * from "./team-join-requests";
export * from "./external-events";
export * from "./travel-routes";
export * from "./travel-team-links";
export * from "./chat-messages";
export * from "./campus-groups";
export * from "./notifications";
export * from "./venues";
export * from "./directory-sections";
export * from "./event-contacts";
export * from "./sample-records";