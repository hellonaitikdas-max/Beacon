import { and, asc, desc, eq, gte, ilike, like, lte, or, sql, type SQL } from "drizzle-orm";
import { db, eventsTable, membersTable, savedEventsTable, registrationsTable, notificationsTable, teamsTable, type Member, type CampusEventRecord } from "@workspace/db";
import type { EventInput, EventReviewInput, ListEventsParams } from "@workspace/api-zod";
import { HttpError } from "./tenant";
import { insertNotification } from "./notifications";
import { assertVenueAvailable, lockSchedule, resolveVenue } from "./venues";
import { eventContacts, syncContacts } from "./event-contacts";

export const canReview = (member: Member) => member.role === "admin" || member.role === "faculty";

export function requireSubmitter(member: Member) {
  if (member.role === "member") throw new HttpError(403, "Enable Organiser mode in My membership before submitting or revising events.");
}

export function validCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Campus clock times are IST, not the browser/server's implicit timezone. */
export function validateEventDraft(input: EventInput, now = Date.now()) {
  const title = input.title.trim();
  const description = input.description.trim();
  const venue = input.venue.trim();
  const customCategory = input.category === "other" ? input.customCategory?.trim() ?? "" : null;
  if (title.length < 3 || description.length < 10 || venue.length < 2) throw new HttpError(400, "Enter a title of at least 3 characters, a description of at least 10, and a venue of at least 2.");
  if (input.category === "other" && (customCategory!.length < 2 || customCategory!.length > 80)) {
    throw new HttpError(400, "Enter a category name between 2 and 80 characters.");
  }
  if (!validCalendarDate(input.date)) throw new HttpError(400, "Choose a real calendar date.");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.endTime) || input.endTime <= input.startTime) throw new HttpError(400, "End time must be after start time on the same day.");
  const start = Date.parse(`${input.date}T${input.startTime}:00+05:30`);
  const deadline = new Date(input.registrationDeadline);
  if (!Number.isFinite(start) || start <= now) throw new HttpError(400, "The event must start in the future (IST).");
  if (!Number.isFinite(deadline.getTime()) || deadline.getTime() <= now || deadline.getTime() > start) throw new HttpError(400, "Registration deadline must be in the future and no later than the event start.");
  if (input.participationType === "team" && (!Number.isInteger(input.maxTeamSize) || input.maxTeamSize! < 2 || input.maxTeamSize! > 100)) throw new HttpError(400, "Team events need a maximum team size between 2 and 100.");
  if (input.participationType === "team" && (!Number.isInteger(input.minTeamSize) || input.minTeamSize! < 1 || input.minTeamSize! > input.maxTeamSize!)) throw new HttpError(400, "Minimum team size must be a whole number from 1 to the maximum team size, including the leader.");
  if (input.participationType !== "team" && (input.minTeamSize !== null || input.maxTeamSize !== null)) throw new HttpError(400, "Individual and volunteer events must not specify a team size.");
  // Whitelist columns: edit input also contains expectedVersion, which must never
  // be passed to Drizzle as an update column or client-controlled server state.
  return { title, description, venue, category: input.category, customCategory, date: input.date,
    startTime: input.startTime, endTime: input.endTime, registrationDeadline: deadline,
    participationType: input.participationType, minTeamSize: input.minTeamSize, maxTeamSize: input.maxTeamSize };
}

const savedBy = (actor: Member) => sql<boolean>`exists (
  select 1 from ${savedEventsTable}
  where ${savedEventsTable.eventId} = ${eventsTable.id}
    and ${savedEventsTable.institutionId} = ${actor.institutionId}
    and ${savedEventsTable.memberId} = ${actor.id}
)`;

const joined = (actor: Member) => db.select({ event: eventsTable, organiserName: membersTable.name, isSaved: savedBy(actor) })
  .from(eventsTable)
  .innerJoin(membersTable, and(eq(membersTable.id, eventsTable.organiserId), eq(membersTable.institutionId, eventsTable.institutionId)));

async function serialize(event: CampusEventRecord, organiserName: string, actor: Member, isSaved = false) {
  const contacts = await eventContacts(actor, event.id, event.organiserId === actor.id || canReview(actor));
  return {
    id: event.id, institutionId: event.institutionId, organiserId: event.organiserId, organiserName,
    title: event.title, description: event.description, category: event.category, customCategory: event.customCategory,
    date: event.date, startTime: event.startTime, endTime: event.endTime,
    venue: event.venue, venueId: event.venueId, registrationDeadline: event.registrationDeadline.toISOString(),
    contacts, pocMemberIds: contacts.filter((c) => c.status !== "declined").map((c) => c.memberId),
    participationType: event.participationType, minTeamSize: event.minTeamSize, maxTeamSize: event.maxTeamSize,
    status: event.status, adminFeedback: event.organiserId === actor.id || canReview(actor) ? event.adminFeedback : null,
    version: event.version, createdAt: event.createdAt.toISOString(), updatedAt: event.updatedAt.toISOString(), isSaved,
  };
}

export async function findEvent(actor: Member, id: number) {
  const visibility = canReview(actor) ? undefined : or(eq(eventsTable.status, "approved"), eq(eventsTable.organiserId, actor.id));
  const [result] = await joined(actor).where(and(eq(eventsTable.institutionId, actor.institutionId), eq(eventsTable.id, id), visibility));
  if (!result) throw new HttpError(404, "Event not found.");
  return serialize(result.event, result.organiserName, actor, result.isSaved);
}

export async function discoverEvents(actor: Member, filter: ListEventsParams = {}) {
  const conditions: (SQL | undefined)[] = [eq(eventsTable.institutionId, actor.institutionId), eq(eventsTable.status, "approved")];
  if ((filter.from && !validCalendarDate(filter.from)) || (filter.to && !validCalendarDate(filter.to))) throw new HttpError(400, "Choose valid filter dates.");
  if (filter.from && filter.to && filter.from > filter.to) throw new HttpError(400, "The end date must be on or after the start date.");
  if (filter.from) conditions.push(gte(eventsTable.date, filter.from));
  if (filter.to) conditions.push(lte(eventsTable.date, filter.to));
  if (filter.category) conditions.push(eq(eventsTable.category, filter.category));
  if (filter.q?.trim()) {
    const pattern = `%${filter.q.trim().replace(/[\\%_]/g, "\\$&")}%`;
    conditions.push(or(ilike(eventsTable.title, pattern), ilike(eventsTable.description, pattern), ilike(eventsTable.venue, pattern), ilike(membersTable.name, pattern)));
  }
  const results = await joined(actor).where(and(...conditions)).orderBy(asc(eventsTable.date), asc(eventsTable.startTime), asc(eventsTable.id));
  return Promise.all(results.map((r) => serialize(r.event, r.organiserName, actor, r.isSaved)));
}

export async function savedEvents(actor: Member) {
  const results = await joined(actor).where(and(
    eq(eventsTable.institutionId, actor.institutionId), eq(eventsTable.status, "approved"), savedBy(actor),
  )).orderBy(asc(eventsTable.date), asc(eventsTable.startTime), asc(eventsTable.id));
  return Promise.all(results.map((r) => serialize(r.event, r.organiserName, actor, r.isSaved)));
}

export async function ownEvents(actor: Member) {
  const results = await joined(actor).where(and(eq(eventsTable.institutionId, actor.institutionId), eq(eventsTable.organiserId, actor.id))).orderBy(desc(eventsTable.updatedAt), desc(eventsTable.id));
  return Promise.all(results.map((r) => serialize(r.event, r.organiserName, actor, r.isSaved)));
}

export async function reviewQueue(actor: Member, status: "all" | CampusEventRecord["status"] = "pending") {
  if (!canReview(actor)) throw new HttpError(403, "Faculty or administrator access required.");
  const results = await joined(actor).where(and(eq(eventsTable.institutionId, actor.institutionId), status === "all" ? undefined : eq(eventsTable.status, status))).orderBy(asc(eventsTable.updatedAt), asc(eventsTable.id));
  return Promise.all(results.map((r) => serialize(r.event, r.organiserName, actor, r.isSaved)));
}

export async function submitEvent(actor: Member, input: EventInput) {
  requireSubmitter(actor);
  const draft = validateEventDraft(input);
  const event = await db.transaction(async (tx) => {
    await lockSchedule(tx, actor.institutionId);
    const venue = await resolveVenue(tx, actor.institutionId, input);
    await assertVenueAvailable(tx, actor.institutionId, { ...draft, ...venue });
    const [created] = await tx.insert(eventsTable).values({ ...draft, ...venue, institutionId: actor.institutionId, organiserId: actor.id, status: "pending" }).returning();
    await syncContacts(tx, actor, created!, input.pocMemberIds);
    return created!;
  });
  return serialize(event!, actor.name, actor);
}

export async function reviseEvent(actor: Member, id: number, input: EventInput & { note?: string }, expectedVersion: number) {
  const current = await findEvent(actor, id);
  if (current.organiserId !== actor.id && !canReview(actor)) throw new HttpError(403, "Only the event organiser, faculty or admin can edit this submission.");
  const note = mutationNote(input.note);
  const draft = validateEventDraft(input);
  const event = await db.transaction(async (tx) => {
    await lockSchedule(tx, actor.institutionId);
    // Serialize against registration so no receipt can survive an edit unnoticed.
    const [locked] = await tx.select().from(eventsTable).where(and(
      eq(eventsTable.id, id), eq(eventsTable.institutionId, actor.institutionId),
    )).for("update");
    if (!locked || locked.version !== expectedVersion) return undefined;
    const venue = await resolveVenue(tx, actor.institutionId, input);
    await assertVenueAvailable(tx, actor.institutionId, { ...draft, ...venue }, id);
    const [updated] = await tx.update(eventsTable).set({ ...draft, ...venue, status: "pending", adminFeedback: null, reviewedBy: null, updatedAt: new Date(), version: sql`${eventsTable.version} + 1` })
      .where(and(eq(eventsTable.id, id), eq(eventsTable.institutionId, actor.institutionId), eq(eventsTable.version, expectedVersion))).returning();
    if (updated) {
      const cancelled = await tx.delete(registrationsTable).where(and(
        eq(registrationsTable.eventId, id), eq(registrationsTable.institutionId, actor.institutionId),
      )).returning({ memberId: registrationsTable.memberId });
      for (const receipt of cancelled) await insertNotification(tx, {
        institutionId: actor.institutionId, recipientId: receipt.memberId, kind: "event_status",
        sourceKey: `event:${id}:version:${updated.version}:registration-cancelled`,
        title: "Event changed — registration cancelled",
        body: `“${locked.title}” was edited. Your registration was cancelled. Register again after faculty approval.${note ? ` Note: ${note}` : ""}`,
        href: "/workspace/my-registrations",
      });
      await insertNotification(tx, {
        institutionId: actor.institutionId, recipientId: updated.organiserId, kind: "event_status",
        sourceKey: `event:${updated.id}:version:${updated.version}`, title: "Event pending review",
        body: `“${updated.title}” edited by ${canReview(actor) ? "faculty/admin" : "organiser"}. Pending review; registrations cancelled.${note ? ` Note: ${note}` : ""}`,
        href: `/workspace/events/${updated.id}`,
      });
    }
    if (updated) await syncContacts(tx, actor, updated, input.pocMemberIds);
    return updated;
  });
  if (!event) throw new HttpError(409, "This event has changed since you opened it. Your draft was not saved. Reload the latest version before trying again.");
  return serialize(event, current.organiserName, actor, current.isSaved);
}

function mutationNote(note?: string) {
  if (note !== undefined && (typeof note !== "string" || note.length > 200)) throw new HttpError(400, "Keep the optional note within 200 characters.");
  return note?.trim() ?? "";
}

export async function removeEvent(actor: Member, id: number, expectedVersion: number, rawNote?: string) {
  const current = await findEvent(actor, id);
  if (current.organiserId !== actor.id && !canReview(actor)) throw new HttpError(403, "Only the event organiser, faculty or admin can delete this event.");
  const note = mutationNote(rawNote);
  await db.transaction(async (tx) => {
    await lockSchedule(tx, actor.institutionId);
    // Team registration/recruitment locks teams before their event. Follow the
    // same order before cascading team deletion to avoid reciprocal row waits.
    await tx.select({ id: teamsTable.id }).from(teamsTable).where(and(
      eq(teamsTable.eventId, id), eq(teamsTable.institutionId, actor.institutionId),
    )).orderBy(asc(teamsTable.id)).for("update");
    const [locked] = await tx.select().from(eventsTable).where(and(
      eq(eventsTable.id, id), eq(eventsTable.institutionId, actor.institutionId),
    )).for("update");
    if (!locked || locked.version !== expectedVersion) throw new HttpError(409, "This event has changed. Reload before confirming deletion again.");
    const receipts = await tx.select({ memberId: registrationsTable.memberId }).from(registrationsTable).where(and(
      eq(registrationsTable.eventId, id), eq(registrationsTable.institutionId, actor.institutionId),
    ));
    // A previous edit may already have cancelled their receipt. Those members
    // still registered for this event and need its final deletion notice too.
    const cancelled = await tx.select({ memberId: notificationsTable.recipientId }).from(notificationsTable).where(and(
      eq(notificationsTable.institutionId, actor.institutionId),
      eq(notificationsTable.kind, "event_status"),
      like(notificationsTable.sourceKey, `event:${id}:version:%:registration-cancelled`),
    ));
    for (const recipientId of new Set([locked.organiserId, ...receipts.map((r) => r.memberId), ...cancelled.map((r) => r.memberId)])) {
      await insertNotification(tx, {
        institutionId: actor.institutionId, recipientId, kind: "event_status",
        sourceKey: `event:${id}:deleted`, title: "Event deleted",
        body: `“${locked.title}” was deleted by ${canReview(actor) ? "faculty/admin" : "the organiser"}. Any registration was cancelled.${note ? ` Note: ${note}` : ""}`,
        href: "/workspace/discover",
      });
    }
    await tx.delete(eventsTable).where(and(eq(eventsTable.id, id), eq(eventsTable.institutionId, actor.institutionId)));
  });
}

export async function decideEvent(actor: Member, id: number, input: EventReviewInput) {
  if (!canReview(actor)) throw new HttpError(403, "Faculty or administrator access required.");
  const current = await findEvent(actor, id);
  const feedback = input.feedback.trim();
  if (input.decision !== "approved" && !feedback) throw new HttpError(400, "Feedback is required when rejecting an event or requesting changes.");
  if (current.status !== "pending" || current.version !== input.expectedVersion) throw new HttpError(409, "This submission has already been reviewed or revised. Reload the queue.");
  const event = await db.transaction(async (tx) => {
    await lockSchedule(tx, actor.institutionId);
    const [locked] = await tx.select().from(eventsTable).where(and(
      eq(eventsTable.id, id), eq(eventsTable.institutionId, actor.institutionId),
    )).for("update");
    if (!locked || locked.status !== "pending" || locked.version !== input.expectedVersion) {
      throw new HttpError(409, "This submission changed while you reviewed it. Reload the queue.");
    }
    if (input.decision === "approved") {
      await assertVenueAvailable(tx, actor.institutionId, locked, id);
      const start = Date.parse(`${locked.date}T${locked.startTime}:00+05:30`);
      if (start <= Date.now()) throw new HttpError(400, "An event that has already started cannot be approved. Request a revised schedule.");
    }
    const [updated] = await tx.update(eventsTable).set({
      status: input.decision, adminFeedback: feedback || null, reviewedBy: actor.id,
      updatedAt: new Date(), version: sql`${eventsTable.version} + 1`,
    }).where(and(
      eq(eventsTable.id, id), eq(eventsTable.institutionId, actor.institutionId),
      eq(eventsTable.status, "pending"), eq(eventsTable.version, input.expectedVersion),
    )).returning();
    if (!updated) throw new HttpError(409, "This submission changed while you reviewed it. Reload the queue.");
    await insertNotification(tx, {
      institutionId: actor.institutionId, recipientId: updated.organiserId, kind: "event_status",
      sourceKey: `event:${updated.id}:version:${updated.version}`,
      title: `Event ${updated.status.replace("_", " ")}`,
      body: `Your event “${updated.title}” is now ${updated.status.replace("_", " ")}.`,
      href: `/workspace/events/${updated.id}`,
    });
    return updated;
  });
  return serialize(event, current.organiserName, actor, current.isSaved);
}

export async function eventSummary(actor: Member) {
  const totals = await db.select({ status: eventsTable.status, n: sql<number>`count(*)::integer` })
    .from(eventsTable).where(and(eq(eventsTable.institutionId, actor.institutionId), eq(eventsTable.organiserId, actor.id))).groupBy(eventsTable.status);
  const myCounts = { pending: 0, approved: 0, rejected: 0, changes_requested: 0 };
  for (const row of totals) myCounts[row.status] = row.n;
  const [counts] = await db.select({
    approvedCount: sql<number>`count(*) filter (where ${eventsTable.status} = 'approved')::integer`,
    pending: sql<number>`count(*) filter (where ${eventsTable.status} = 'pending')::integer`,
  }).from(eventsTable).where(eq(eventsTable.institutionId, actor.institutionId));
  return { approvedCount: counts!.approvedCount, myCounts, pendingReviewCount: canReview(actor) ? counts!.pending : null };
}
