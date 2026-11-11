import { and, desc, eq, ilike, lt, or, sql } from "drizzle-orm";
import { db, chatMessagesTable as messages, campusGroupsTable as groups, directorySectionsTable, membersTable, type Member } from "@workspace/db";
import type { CampusGroupInput } from "@workspace/api-zod";
import { HttpError } from "./tenant";

const manages = (m: Member) => m.role === "faculty" || m.role === "admin";
function moderator(m: Member) {
  if (!manages(m)) throw new HttpError(403, "Faculty or administrator access required.");
}
const messageFields = {
  id: messages.id, authorId: messages.authorId, authorName: membersTable.name,
  authorRole: membersTable.role, body: messages.body, createdAt: messages.createdAt,
};
const groupFields = {
  id: groups.id, name: groups.name, category: groups.category, description: groups.description,
  sectionId: groups.sectionId,
  status: groups.status, submittedBy: groups.submittedBy, submittedByName: membersTable.name,
  createdAt: groups.createdAt, reviewedAt: groups.reviewedAt,
};
const authorJoin = and(eq(membersTable.id, messages.authorId), eq(membersTable.institutionId, messages.institutionId));
const submitterJoin = and(eq(membersTable.id, groups.submittedBy), eq(membersTable.institutionId, groups.institutionId));
const messageJson = <T extends { createdAt: Date }>(row: T) => ({ ...row, createdAt: row.createdAt.toISOString() });
const groupJson = <T extends { createdAt: Date; reviewedAt: Date | null }>(row: T) => ({
  ...row, createdAt: row.createdAt.toISOString(), reviewedAt: row.reviewedAt?.toISOString() ?? null,
});

export async function listChat(m: Member, beforeId?: number) {
  const rows = await db.select(messageFields).from(messages).innerJoin(membersTable, authorJoin)
    .where(and(eq(messages.institutionId, m.institutionId), beforeId ? lt(messages.id, beforeId) : undefined))
    .orderBy(desc(messages.id)).limit(100);
  return rows.map(messageJson);
}
export async function postChat(m: Member, body: string) {
  body = body.trim();
  if (body.length < 1 || body.length > 2000) throw new HttpError(400, "Write a message between 1 and 2,000 characters.");
  const [row] = await db.insert(messages).values({ institutionId: m.institutionId, authorId: m.id, body }).returning();
  return messageJson({ id: row!.id, authorId: m.id, authorName: m.name, authorRole: m.role, body: row!.body, createdAt: row!.createdAt });
}
export async function deleteChat(m: Member, id: number) {
  moderator(m);
  const rows = await db.delete(messages).where(and(eq(messages.id, id), eq(messages.institutionId, m.institutionId))).returning({ id: messages.id });
  if (!rows.length) throw new HttpError(404, "Message not found.");
}

export function normalizeWhatsAppLink(raw: string) {
  let url: URL;
  try { url = new URL(raw.trim()); } catch { throw new HttpError(400, "Enter a valid WhatsApp group invite link."); }
  if (url.protocol !== "https:" || url.hostname !== "chat.whatsapp.com" || url.port || url.username || url.password ||
      !/^\/[A-Za-z0-9]{22}\/?$/.test(url.pathname)) {
    throw new HttpError(400, "Use an https://chat.whatsapp.com/ group invite link with a 22-character invite code.");
  }
  // WhatsApp share links can carry app parameters; persist only the canonical invite.
  return `https://chat.whatsapp.com/${url.pathname.split("/")[1]}`;
}
export async function listGroups(m: Member, scope: "directory" | "mine" | "review", q = "") {
  if (scope === "review") moderator(m);
  const term = q.trim().replace(/[\\%_]/g, "\\$&");
  const rows = await db.select(groupFields).from(groups).innerJoin(membersTable, submitterJoin).where(and(
    eq(groups.institutionId, m.institutionId),
    scope === "directory" ? eq(groups.status, "approved") :
      scope === "mine" ? eq(groups.submittedBy, m.id) : eq(groups.status, "pending"),
    term ? or(ilike(groups.name, `%${term}%`), ilike(groups.description, `%${term}%`), ilike(groups.category, `%${term}%`)) : undefined,
  )).orderBy(desc(groups.id));
  return rows.map(groupJson);
}
export async function submitGroup(m: Member, input: CampusGroupInput) {
  const name = input.name.trim(), description = input.description.trim();
  if (name.length < 2 || name.length > 120 || description.length > 500) throw new HttpError(400, "Check the group name and description.");
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"directory:" + m.institutionId}))`);
    if (input.sectionId) {
      const [section] = await tx.select().from(directorySectionsTable).where(and(eq(directorySectionsTable.id, input.sectionId), eq(directorySectionsTable.institutionId, m.institutionId)));
      if (!section) throw new HttpError(400, "Choose a directory section from your institution.");
    }
    const [row] = await tx.insert(groups).values({
      sectionId: input.sectionId ?? null,
      institutionId: m.institutionId, submittedBy: m.id, name, description, category: input.category,
      inviteUrl: normalizeWhatsAppLink(input.inviteUrl), status: "pending",
    }).returning();
    return groupJson({ ...row!, submittedByName: m.name });
  });
}
export async function reviewGroup(m: Member, id: number, decision: "approved" | "rejected") {
  moderator(m);
  const [row] = await db.update(groups).set({ status: decision, reviewedBy: m.id, reviewedAt: new Date() })
    .where(and(eq(groups.id, id), eq(groups.institutionId, m.institutionId), eq(groups.status, "pending"))).returning();
  if (!row) {
    const [exists] = await db.select({ id: groups.id }).from(groups).where(and(eq(groups.id, id), eq(groups.institutionId, m.institutionId)));
    throw new HttpError(exists ? 409 : 404, exists ? "This submission was already reviewed. Refresh the queue." : "Group not found.");
  }
  const [submitter] = await db.select({ name: membersTable.name }).from(membersTable)
    .where(and(eq(membersTable.id, row.submittedBy), eq(membersTable.institutionId, m.institutionId)));
  return groupJson({ ...row, submittedByName: submitter!.name });
}
export async function deleteGroup(m: Member, id: number) {
  moderator(m);
  const rows = await db.delete(groups).where(and(eq(groups.id, id), eq(groups.institutionId, m.institutionId))).returning({ id: groups.id });
  if (!rows.length) throw new HttpError(404, "Group not found.");
}
export async function groupLink(m: Member, id: number) {
  const [row] = await db.select().from(groups).where(and(eq(groups.id, id), eq(groups.institutionId, m.institutionId)));
  if (!row || (row.status !== "approved" && row.submittedBy !== m.id && !manages(m))) throw new HttpError(404, "Group not found.");
  return { url: row.inviteUrl };
}
