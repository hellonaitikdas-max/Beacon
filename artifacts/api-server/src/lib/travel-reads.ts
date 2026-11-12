import { and, asc, eq, gte } from "drizzle-orm";
import { db, travelRoutesTable, travelTeamLinksTable, teamsTable, membersTable, eventsTable, externalEventsTable, type Member } from "@workspace/db";
import type { TravelEventOption, TravelMatch, TravelRoute } from "@workspace/api-zod";
import { assertTravelAccess } from "./travel-context";
import { campusToday } from "./team-reads";
import { departureTime, minuteOfDay, externalTravelKey } from "./travel-utils";
import { HttpError } from "./tenant";

export async function listTravelRoutes(actor: Member): Promise<TravelRoute[]> {
  await assertTravelAccess(actor);
  const [rows, links, external] = await Promise.all([
    db.select({ route: travelRoutesTable, creatorName: membersTable.name, event: eventsTable }).from(travelRoutesTable)
      .innerJoin(membersTable, and(eq(membersTable.id, travelRoutesTable.creatorId), eq(membersTable.institutionId, travelRoutesTable.institutionId)))
      .leftJoin(eventsTable, and(eq(eventsTable.id, travelRoutesTable.eventId), eq(eventsTable.institutionId, travelRoutesTable.institutionId)))
      .where(eq(travelRoutesTable.institutionId, actor.institutionId))
      .orderBy(asc(travelRoutesTable.travelDate), asc(travelRoutesTable.travelTime), asc(travelRoutesTable.id)),
    db.select({ routeId: travelTeamLinksTable.routeId, id: teamsTable.id, name: teamsTable.name, leaderId: teamsTable.leaderId })
      .from(travelTeamLinksTable).innerJoin(teamsTable, and(
        eq(teamsTable.id, travelTeamLinksTable.teamId), eq(teamsTable.institutionId, travelTeamLinksTable.institutionId),
      )).where(eq(travelTeamLinksTable.institutionId, actor.institutionId)),
    db.select({ date: externalEventsTable.eventDate, link: externalEventsTable.externalLink }).from(externalEventsTable).where(and(
      eq(externalEventsTable.institutionId, actor.institutionId), gte(externalEventsTable.eventDate, campusToday()),
    )),
  ]);
  const now = Date.now();
  const availableExternal = new Set(external.map((e) => externalTravelKey(e.date, e.link)));
  return rows.map(({ route: r, creatorName, event }) => {
    let context: TravelEventOption | null = null;
    let eventAvailable = false;
    if (r.eventId !== null) {
      const visible = event?.status === "approved";
      context = { key: `internal:${r.eventId}`, kind: "internal", eventId: r.eventId,
        title: visible ? event.title : "Internal event unavailable", date: visible ? event.date : null, externalLink: null };
      eventAvailable = Boolean(visible && event.date >= campusToday());
    } else if (r.externalEventKey !== null) {
      context = { key: r.externalEventKey, kind: "external", eventId: null, title: r.externalEventName!, date: r.externalEventDate, externalLink: r.externalEventLink };
      eventAvailable = availableExternal.has(r.externalEventKey);
    }
    const matches: TravelMatch[] = rows.flatMap(({ route: other, creatorName: name }) => {
      const difference = minuteOfDay(other.travelTime) - minuteOfDay(r.travelTime);
      if (other.id === r.id || other.destinationKey !== r.destinationKey || other.travelDate !== r.travelDate ||
        Math.abs(difference) > 120 || departureTime(r.travelDate, r.travelTime) <= now || departureTime(other.travelDate, other.travelTime) <= now) return [];
      return [{ id: other.id, creatorId: other.creatorId, creatorName: name, origin: other.origin, destination: other.destination,
        travelDate: other.travelDate, travelTime: other.travelTime, type: other.type,
        seatsAvailable: other.seatsAvailable, budgetInr: other.budgetPaise / 100, timeDifferenceMinutes: difference }];
    }).sort((a, b) => Math.abs(a.timeDifferenceMinutes) - Math.abs(b.timeDifferenceMinutes) || a.travelTime.localeCompare(b.travelTime) || a.id - b.id);
    const teamLinks = links.filter((link) => link.routeId === r.id);
    return {
      id: r.id, creatorId: r.creatorId, creatorName, origin: r.origin, destination: r.destination,
      travelDate: r.travelDate, travelTime: r.travelTime, type: r.type, seatsAvailable: r.seatsAvailable, budgetInr: r.budgetPaise / 100,
      event: context, eventAvailable, linkedTeams: teamLinks.filter((l) => eventAvailable || l.leaderId === actor.id)
        .map(({ id, name, leaderId }) => ({ id, name, leaderId })),
      hasLinkedTeams: teamLinks.length > 0, matches, version: r.version, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(),
    };
  });
}

export async function getTravelRoute(actor: Member, id: number) {
  const route = (await listTravelRoutes(actor)).find((r) => r.id === id);
  if (!route) throw new HttpError(404, "Travel route not found.");
  return route;
}
