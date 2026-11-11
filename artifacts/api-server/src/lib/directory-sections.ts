import { and, asc, eq, sql } from "drizzle-orm";
import { db, directorySectionsTable as sections, campusGroupsTable, type Member } from "@workspace/db";
import type { DirectorySectionInput } from "@workspace/api-zod";
import { HttpError } from "./tenant";

const whereTenant = (m: Member) => eq(sections.institutionId, m.institutionId);
function manage(m: Member) {
  if (!["admin", "faculty"].includes(m.role)) throw new HttpError(403, "Faculty or administrator access required.");
}
export const listSections = (m: Member) => db.select({ id: sections.id, name: sections.name, parentId: sections.parentId })
  .from(sections).where(whereTenant(m)).orderBy(asc(sections.name));
export async function saveSection(m: Member, input: DirectorySectionInput, id?: number) {
  manage(m);
  const name = input.name.trim();
  if (name.length < 2 || name.length > 100) throw new HttpError(400, "Section names must be 2–100 characters.");
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"directory:" + m.institutionId}))`);
    const rows = await tx.select().from(sections).where(whereTenant(m));
    if (id && !rows.some((s) => s.id === id)) throw new HttpError(404, "Section not found.");
    let parentId = input.parentId;
    const seen = new Set<number>();
    while (parentId !== null) {
      if (parentId === id || seen.has(parentId)) throw new HttpError(400, "A section cannot be moved inside itself or its descendants.");
      seen.add(parentId);
      const parent = rows.find((s) => s.id === parentId);
      if (!parent) throw new HttpError(404, "Parent section not found in this institution.");
      parentId = parent.parentId;
    }
    if (rows.some((s) => s.id !== id && s.parentId === input.parentId && s.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, "A section with that name already exists here.");
    const [row] = id ? await tx.update(sections).set({ name, parentId: input.parentId }).where(and(whereTenant(m), eq(sections.id, id))).returning()
      : await tx.insert(sections).values({ institutionId: m.institutionId, name, parentId: input.parentId }).returning();
    return row!;
  });
}
export async function deleteSection(m: Member, id: number) {
  manage(m);
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"directory:" + m.institutionId}))`);
    const [row] = await tx.select().from(sections).where(and(whereTenant(m), eq(sections.id, id))).for("update");
    if (!row) throw new HttpError(404, "Section not found.");
    const [child] = await tx.select().from(sections).where(and(whereTenant(m), eq(sections.parentId, id))).limit(1);
    const [link] = await tx.select().from(campusGroupsTable).where(and(eq(campusGroupsTable.institutionId, m.institutionId), eq(campusGroupsTable.sectionId, id))).limit(1);
    if (child || link) throw new HttpError(409, "This section is not empty. Move or remove its subsections and group links first.");
    await tx.delete(sections).where(and(whereTenant(m), eq(sections.id, id)));
  });
}
