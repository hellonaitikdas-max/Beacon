import { and, asc, eq, ilike, inArray, sql } from "drizzle-orm";
import { db, eventContactsTable as contacts, eventsTable, membersTable, notificationsTable, type Member } from "@workspace/db";
import { HttpError } from "./tenant";
import { insertNotification } from "./notifications";
import type { CampusTx } from "./venues";

export async function contactCandidates(m: Member, q = "") {
  const term = q.trim().replace(/[\\%_]/g, "\\$&");
  return db.select({ id: membersTable.id, name: membersTable.name }).from(membersTable).where(and(
    eq(membersTable.institutionId, m.institutionId), term ? ilike(membersTable.name, `%${term}%`) : undefined,
  )).orderBy(asc(membersTable.name), asc(membersTable.id));
}
export async function eventContacts(m: Member, eventId: number, privateView: boolean) {
  return db.select({ id: contacts.id, memberId: contacts.memberId, name: membersTable.name, status: contacts.status })
    .from(contacts).innerJoin(membersTable, and(eq(membersTable.id, contacts.memberId), eq(membersTable.institutionId, contacts.institutionId)))
    .where(and(eq(contacts.institutionId, m.institutionId), eq(contacts.eventId, eventId), privateView ? undefined : eq(contacts.status, "accepted")));
}
export async function syncContacts(tx: CampusTx, m: Member, event: { id: number; title: string }, ids?: number[]) {
  if (ids === undefined) return;
  const selected = [...new Set(ids)];
  if (selected.length > 20) throw new HttpError(400, "Choose at most 20 POCs.");
  const members = selected.length ? await tx.select({ id: membersTable.id }).from(membersTable)
    .where(and(eq(membersTable.institutionId, m.institutionId), inArray(membersTable.id, selected))) : [];
  if (members.length !== selected.length) throw new HttpError(400, "All POCs must be members of your institution.");
  const existing = await tx.select().from(contacts).where(and(eq(contacts.institutionId, m.institutionId), eq(contacts.eventId, event.id)));
  for (const old of existing.filter((c) => !selected.includes(c.memberId))) {
    await tx.delete(notificationsTable).where(and(eq(notificationsTable.institutionId, m.institutionId), eq(notificationsTable.kind, "poc_invitation"), eq(notificationsTable.sourceKey, `poc:${old.id}`)));
    await tx.delete(contacts).where(and(eq(contacts.institutionId, m.institutionId), eq(contacts.id, old.id)));
  }
  for (const memberId of selected.filter((id) => !existing.some((c) => c.memberId === id))) {
    const [contact] = await tx.insert(contacts).values({ institutionId: m.institutionId, eventId: event.id, memberId }).returning();
    await insertNotification(tx, { institutionId: m.institutionId, recipientId: memberId, kind: "poc_invitation",
      sourceKey: `poc:${contact!.id}`, title: "Invitation to be an event POC",
      body: `${m.name} invited you to be a point of contact for “${event.title}”. Accept or decline here.`,
      href: `/workspace/events/${event.id}` });
  }
}
export async function respondContact(m: Member, id: number, decision: "accepted" | "declined") {
  return db.transaction(async (tx) => {
    const [row] = await tx.update(contacts).set({ status: decision }).where(and(
      eq(contacts.id, id), eq(contacts.institutionId, m.institutionId), eq(contacts.memberId, m.id), eq(contacts.status, "pending"),
    )).returning();
    if (!row) throw new HttpError(409, "This invitation was already answered or is no longer available to you.");
    const [event] = await tx.select().from(eventsTable).where(and(eq(eventsTable.id, row.eventId), eq(eventsTable.institutionId, m.institutionId)));
    if (!event) throw new HttpError(404, "Event no longer available.");
    await tx.update(notificationsTable).set({ readAt: new Date() }).where(and(eq(notificationsTable.institutionId, m.institutionId), eq(notificationsTable.recipientId, m.id), eq(notificationsTable.sourceKey, `poc:${id}`)));
    await insertNotification(tx, { institutionId: m.institutionId, recipientId: event.organiserId, kind: "poc_response",
      sourceKey: `poc-response:${id}`, title: `POC invitation ${decision}`,
      body: `${m.name} ${decision} your invitation for “${event.title}”.`, href: `/workspace/events/${event.id}` });
    return { id: row.id, memberId: m.id, name: m.name, status: row.status };
  });
}
