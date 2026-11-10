import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db, notificationsTable, type Member } from "@workspace/db";
import { HttpError } from "./tenant";

export type NotificationInput = Pick<
  typeof notificationsTable.$inferInsert,
  "institutionId" | "recipientId" | "kind" | "sourceKey" | "title" | "body" | "href"
>;

export async function insertNotification(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], input: NotificationInput) {
  await tx.insert(notificationsTable).values(input).onConflictDoNothing({
    target: [notificationsTable.institutionId, notificationsTable.recipientId, notificationsTable.sourceKey],
  });
}

function serialize(row: typeof notificationsTable.$inferSelect) {
  return { ...row, readAt: row.readAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(), isRead: row.readAt !== null };
}

export async function listNotifications(actor: Member) {
  const rows = await db.select().from(notificationsTable).where(and(
    eq(notificationsTable.institutionId, actor.institutionId),
    eq(notificationsTable.recipientId, actor.id),
  )).orderBy(desc(notificationsTable.createdAt), desc(notificationsTable.id));
  return rows.map(serialize);
}

export async function setNotificationRead(actor: Member, id: number, isRead: boolean) {
  const [row] = await db.update(notificationsTable)
    .set({ readAt: isRead ? sql`coalesce(${notificationsTable.readAt}, now())` : null })
    .where(and(
      eq(notificationsTable.id, id),
      eq(notificationsTable.institutionId, actor.institutionId),
      eq(notificationsTable.recipientId, actor.id),
    )).returning();
  if (!row) throw new HttpError(404, "Notification not found.");
  return serialize(row);
}

export async function markAllNotificationsRead(actor: Member) {
  await db.update(notificationsTable).set({ readAt: new Date() }).where(and(
    eq(notificationsTable.institutionId, actor.institutionId),
    eq(notificationsTable.recipientId, actor.id),
    isNull(notificationsTable.readAt),
  ));
  return listNotifications(actor);
}
