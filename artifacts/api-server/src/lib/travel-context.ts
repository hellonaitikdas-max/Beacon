import { and, asc, eq, gte } from "drizzle-orm";
import { db, membersTable, inviteCodesTable, eventsTable, externalEventsTable, teamsTable, type Member, type TravelRouteRecord } from "@workspace/db";
import type { TravelEventOption, TravelOptions } from "@workspace/api-zod";
import { HttpError } from "./tenant";
import { campusToday } from "./team-reads";
import type { TeamTx } from "./teams";
import { externalTravelKey } from "./travel-utils";
import { validCalendarDate } from "./events";

/** Admission provenance, not today's invite activity or the member's role. */
export async function assertTravelAccess(actor: Member) {
  const [admission] = await db.select({ id: membersTable.id }).from(membersTable)
    .innerJoin(inviteCodesTable, and(
      eq(inviteCodesTable.id, membersTable.joinedViaCodeId),
      eq(inviteCodesTable.institutionId, membersTable.institutionId),
    )).where(and(eq(membersTable.id, actor.id), eq(membersTable.institutionId, actor.institutionId)));
  if (!admission) throw new HttpError(403, "Travel is restricted to members admitted through an institutional invite code. Founding administrators do not receive an automatic exemption.");
}

export const routeEventKey = (route: TravelRouteRecord) => route.eventId === null ? route.externalEventKey : `internal:${route.eventId}`;

export async function travelOptions(actor: Member): Promise<TravelOptions> {
  await assertTravelAccess(actor);
  const [internal, external, own] = await Promise.all([
    db.select().from(eventsTable).where(and(
      eq(eventsTable.institutionId, actor.institutionId), eq(eventsTable.status, "approved"), gte(eventsTable.date, campusToday()),
    )).orderBy(asc(eventsTable.date), asc(eventsTable.id)),
    db.select().from(externalEventsTable).where(and(
      eq(externalEventsTable.institutionId, actor.institutionId), gte(externalEventsTable.eventDate, campusToday()),
    )).orderBy(asc(externalEventsTable.id)),
    db.select().from(teamsTable).where(and(eq(teamsTable.institutionId, actor.institutionId), eq(teamsTable.leaderId, actor.id))),
  ]);
  const events: TravelEventOption[] = internal.map((e) => ({
    key: `internal:${e.id}`, kind: "internal", title: e.title, date: e.date, eventId: e.id, externalLink: null,
  }));
  const externalKeys = new Set<string>();
  for (const e of external) {
    const key = externalTravelKey(e.eventDate, e.externalLink);
    if (externalKeys.has(key)) continue;
    externalKeys.add(key);
    events.push({ key, kind: "external", title: e.eventName, date: e.eventDate, eventId: null, externalLink: e.externalLink });
  }
  const teams = own.flatMap((team) => {
    if (team.eventId !== null) {
      const event = internal.find((e) => e.id === team.eventId && e.participationType === "team");
      return event ? [{ id: team.id, name: team.name, eventKey: `internal:${event.id}` }] : [];
    }
    const event = external.find((e) => e.postedByTeamId === team.id);
    return event ? [{ id: team.id, name: team.name, eventKey: externalTravelKey(event.eventDate, event.externalLink) }] : [];
  });
  return { events, teams };
}

export const noTravelEvent = { eventId: null, externalEventKey: null, externalEventName: null, externalEventDate: null, externalEventLink: null };

/** Resolve server-owned event context inside the write transaction. */
export async function resolveTravelEvent(tx: TeamTx, actor: Member, key: string | null) {
  if (key === null) return noTravelEvent;
  const internal = /^internal:([1-9]\d*)$/.exec(key);
  if (internal) {
    const id = Number(internal[1]);
    if (!Number.isSafeInteger(id) || id > 2147483647) throw new HttpError(400, "Choose a valid event.");
    const [event] = await tx.select().from(eventsTable).where(and(
      eq(eventsTable.id, id), eq(eventsTable.institutionId, actor.institutionId),
    )).for("share");
    if (!event || event.status !== "approved" || event.date < campusToday()) throw new HttpError(409, "Choose an approved upcoming event from your institution.");
    return { ...noTravelEvent, eventId: event.id };
  }
  const externalDate = /^external:(\d{4}-\d{2}-\d{2}):/.exec(key)?.[1];
  if (!externalDate || !validCalendarDate(externalDate) || externalDate < campusToday()) throw new HttpError(400, "Choose an eligible event from the travel options.");
  // A canonical external identity can be represented by several team listings.
  const entries = await tx.select().from(externalEventsTable).where(and(
    eq(externalEventsTable.institutionId, actor.institutionId), eq(externalEventsTable.eventDate, externalDate),
  )).orderBy(asc(externalEventsTable.id)).for("share");
  const event = entries.find((e) => externalTravelKey(e.eventDate, e.externalLink) === key);
  if (!event) throw new HttpError(409, "This external event is no longer available in your institution.");
  return { ...noTravelEvent, externalEventKey: key, externalEventName: event.eventName, externalEventDate: event.eventDate, externalEventLink: event.externalLink };
}
