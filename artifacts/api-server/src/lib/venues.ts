import { and, asc, eq, ne, sql } from "drizzle-orm";
import { db, venuesTable, eventsTable, type Member } from "@workspace/db";
import type { VenueEditInput } from "@workspace/api-zod";
import { HttpError } from "./tenant";

export type CampusTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export const venueKey = (s: string) => s.trim().replace(/\s+/gu, " ").toLocaleLowerCase("en-IN");
const isOnlineVenue = (name: string) => venueKey(name) === "online";
export function requireAdmin(m: Member) {
  if (m.role !== "admin") throw new HttpError(403, "Administrator access required.");
}
export async function lockSchedule(tx: CampusTx, institutionId: number) {
  // One consistent lock before event/venue row locks also protects venue moves,
  // create/edit/approval races and retirement without deadlock-prone lock ordering.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"event-schedule:" + institutionId}))`);
}
export function venueNames(names: string[]) {
  if (!names.length || names.length > 1000) throw new HttpError(400, "Add between 1 and 1,000 venues.");
  const seen = new Set<string>();
  return names.map((name) => name.trim().replace(/\s+/gu, " ")).filter((name) => {
    if (name.length < 2 || name.length > 120) throw new HttpError(400, "Venue names must be 2–120 characters.");
    const key = venueKey(name);
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
}
export const listVenues = (m: Member) => db.select({ id: venuesTable.id, name: venuesTable.name, active: venuesTable.active })
  .from(venuesTable).where(eq(venuesTable.institutionId, m.institutionId)).orderBy(asc(venuesTable.name));
export async function addVenueNames(tx: CampusTx, institutionId: number, names: string[]) {
  await tx.insert(venuesTable).values(venueNames(names).map((name) => ({ institutionId, name, nameKey: venueKey(name) })))
    .onConflictDoNothing({ target: [venuesTable.institutionId, venuesTable.nameKey] });
}
export async function addVenues(m: Member, names: string[]) {
  requireAdmin(m);
  await db.transaction(async (tx) => { await lockSchedule(tx, m.institutionId); await addVenueNames(tx, m.institutionId, names); });
  return listVenues(m);
}
export async function editVenue(m: Member, id: number, input: VenueEditInput) {
  requireAdmin(m);
  const name = venueNames([input.name])[0]!;
  return db.transaction(async (tx) => {
    await lockSchedule(tx, m.institutionId);
    const [duplicate] = await tx.select().from(venuesTable).where(and(eq(venuesTable.institutionId, m.institutionId), eq(venuesTable.nameKey, venueKey(name)), ne(venuesTable.id, id)));
    if (duplicate) throw new HttpError(409, "A venue with this name already exists.");
    const [venue] = await tx.update(venuesTable).set({ name, nameKey: venueKey(name), active: input.active })
      .where(and(eq(venuesTable.id, id), eq(venuesTable.institutionId, m.institutionId))).returning();
    if (!venue) throw new HttpError(404, "Venue not found.");
    return venue;
  });
}
export async function resolveVenue(tx: CampusTx, institutionId: number, input: { venue: string; venueId?: number | null }) {
  if (input.venueId == null && isOnlineVenue(input.venue)) return { venueId: null, venue: "Online" };
  const [venue] = await tx.select().from(venuesTable).where(and(
    eq(venuesTable.institutionId, institutionId),
    input.venueId ? eq(venuesTable.id, input.venueId) : eq(venuesTable.nameKey, venueKey(input.venue)),
  ));
  if (!venue || !venue.active) throw new HttpError(400, "Choose an active venue from your institution's venue list.");
  return { venueId: venue.id, venue: venue.name };
}
export async function assertVenueAvailable(tx: CampusTx, institutionId: number, draft: {
  venueId: number | null; venue: string; date: string; startTime: string; endTime: string;
}, excludeId = 0) {
  if (draft.venueId === null && isOnlineVenue(draft.venue)) return;
  const rows = await tx.select().from(eventsTable).where(and(
    eq(eventsTable.institutionId, institutionId), eq(eventsTable.date, draft.date), ne(eventsTable.id, excludeId),
    sql`${eventsTable.status} IN ('pending','approved')`,
    sql`${eventsTable.startTime} < ${draft.endTime} AND ${eventsTable.endTime} > ${draft.startTime}`,
  ));
  const conflict = rows.find((e) => draft.venueId !== null && e.venueId !== null
    ? e.venueId === draft.venueId : venueKey(e.venue) === venueKey(draft.venue));
  if (conflict) throw new HttpError(409, `Venue unavailable: ${draft.venue} is reserved by “${conflict.title}” on ${conflict.date}, ${conflict.startTime}–${conflict.endTime} IST. Choose another venue or time.`);
}
export async function venueConflicts(m: Member) {
  if (!["faculty", "admin"].includes(m.role)) throw new HttpError(403, "Faculty or administrator access required.");
  const events = await db.select().from(eventsTable).where(and(eq(eventsTable.institutionId, m.institutionId), sql`${eventsTable.status} IN ('pending','approved')`));
  return events.flatMap((a, i) => events.slice(i + 1).filter((b) => a.date === b.date && a.startTime < b.endTime && a.endTime > b.startTime &&
    !isOnlineVenue(a.venue) && !isOnlineVenue(b.venue) &&
    (a.venueId !== null && b.venueId !== null ? a.venueId === b.venueId : venueKey(a.venue) === venueKey(b.venue))).map((b) => ({
      eventId: a.id, eventTitle: a.title, otherEventId: b.id, otherEventTitle: b.title,
      venue: a.venue, date: a.date, startTime: a.startTime, endTime: a.endTime,
    })));
}
