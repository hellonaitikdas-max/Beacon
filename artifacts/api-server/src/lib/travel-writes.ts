import { and, eq, sql } from "drizzle-orm";
import { db, travelRoutesTable, travelTeamLinksTable, externalEventsTable, eventsTable, type Member } from "@workspace/db";
import type { TravelRouteInput } from "@workspace/api-zod";
import { HttpError } from "./tenant";
import { lockTeam, type TeamTx } from "./teams";
import { assertTravelAccess, resolveTravelEvent, routeEventKey } from "./travel-context";
import { getTravelRoute } from "./travel-reads";
import { departureTime, externalTravelKey, validateTravelDraft } from "./travel-utils";

async function lockRoute(tx: TeamTx, actor: Member, id: number) {
  const [route] = await tx.select().from(travelRoutesTable).where(and(
    eq(travelRoutesTable.id, id), eq(travelRoutesTable.institutionId, actor.institutionId),
  )).for("update");
  if (!route) throw new HttpError(404, "Travel route not found.");
  return route;
}

export async function createTravelRoute(actor: Member, input: TravelRouteInput) {
  await assertTravelAccess(actor);
  const draft = validateTravelDraft(input);
  const id = await db.transaction(async (tx) => {
    const event = await resolveTravelEvent(tx, actor, input.eventKey);
    if (departureTime(draft.travelDate, draft.travelTime) <= Date.now()) throw new HttpError(409, "Departure has passed. Update the trip time.");
    const [created] = await tx.insert(travelRoutesTable).values({ ...draft, ...event, institutionId: actor.institutionId, creatorId: actor.id }).returning({ id: travelRoutesTable.id });
    return created!.id;
  });
  return getTravelRoute(actor, id);
}

export async function updateTravelRoute(actor: Member, id: number, input: TravelRouteInput, expectedVersion: number) {
  await assertTravelAccess(actor);
  const draft = validateTravelDraft(input);
  await db.transaction(async (tx) => {
    const route = await lockRoute(tx, actor, id);
    if (route.creatorId !== actor.id) throw new HttpError(403, "Only the trip creator can edit this route.");
    if (route.version !== expectedVersion) throw new HttpError(409, "This route changed. Your draft was not saved. Reload the latest route before trying again.");
    const sameEvent = input.eventKey === routeEventKey(route);
    if (!sameEvent) {
      const [link] = await tx.select().from(travelTeamLinksTable).where(and(
        eq(travelTeamLinksTable.routeId, id), eq(travelTeamLinksTable.institutionId, actor.institutionId),
      )).limit(1);
      if (link) throw new HttpError(409, "Teams are linked to this event's route. Their leaders must unlink them before you change the associated event.");
    }
    const event = sameEvent ? {
      eventId: route.eventId, externalEventKey: route.externalEventKey, externalEventName: route.externalEventName,
      externalEventDate: route.externalEventDate, externalEventLink: route.externalEventLink,
    } : await resolveTravelEvent(tx, actor, input.eventKey);
    if (departureTime(draft.travelDate, draft.travelTime) <= Date.now()) throw new HttpError(409, "Departure has passed. Update the trip time.");
    await tx.update(travelRoutesTable).set({ ...draft, ...event, version: sql`${travelRoutesTable.version} + 1`, updatedAt: new Date() })
      .where(and(eq(travelRoutesTable.id, id), eq(travelRoutesTable.institutionId, actor.institutionId)));
  });
  return getTravelRoute(actor, id);
}

export async function deleteTravelRoute(actor: Member, id: number, expectedVersion: number) {
  await assertTravelAccess(actor);
  await db.transaction(async (tx) => {
    const route = await lockRoute(tx, actor, id);
    if (route.creatorId !== actor.id) throw new HttpError(403, "Only the trip creator can delete this route.");
    if (route.version !== expectedVersion) throw new HttpError(409, "This route changed. Refresh before deleting.");
    await tx.delete(travelRoutesTable).where(and(eq(travelRoutesTable.id, id), eq(travelRoutesTable.institutionId, actor.institutionId)));
  });
}

export async function setTravelTeam(actor: Member, id: number, teamId: number, linked: boolean) {
  await assertTravelAccess(actor);
  await db.transaction(async (tx) => {
    // Team first, then route: agrees with recruitment and team-detail edits.
    const team = await lockTeam(tx, actor, teamId, true);
    const route = await lockRoute(tx, actor, id);
    if (linked) {
      const key = routeEventKey(route);
      if (!key) throw new HttpError(400, "This route must be associated with your team's event first.");
      if (departureTime(route.travelDate, route.travelTime) <= Date.now()) throw new HttpError(409, "Cannot join a route after departure.");
      await resolveTravelEvent(tx, actor, key);
      let teamKey: string | null = null;
      if (team.eventId !== null) {
        const [event] = await tx.select().from(eventsTable).where(and(
          eq(eventsTable.id, team.eventId), eq(eventsTable.institutionId, actor.institutionId), eq(eventsTable.participationType, "team"),
        ));
        if (event) teamKey = `internal:${event.id}`;
      } else {
        const [external] = await tx.select().from(externalEventsTable).where(and(
          eq(externalEventsTable.postedByTeamId, teamId), eq(externalEventsTable.institutionId, actor.institutionId),
        ));
        if (external) teamKey = externalTravelKey(external.eventDate, external.externalLink);
      }
      if (teamKey !== key) throw new HttpError(400, "Only teams attending the same event can link to this route. External events must share the official URL and date.");
    }
    const changed = linked
      ? await tx.insert(travelTeamLinksTable).values({ institutionId: actor.institutionId, routeId: id, teamId }).onConflictDoNothing().returning()
      : await tx.delete(travelTeamLinksTable).where(and(eq(travelTeamLinksTable.routeId, id), eq(travelTeamLinksTable.teamId, teamId), eq(travelTeamLinksTable.institutionId, actor.institutionId))).returning();
    if (changed.length) await tx.update(travelRoutesTable).set({ version: sql`${travelRoutesTable.version} + 1`, updatedAt: new Date() })
      .where(and(eq(travelRoutesTable.id, id), eq(travelRoutesTable.institutionId, actor.institutionId)));
  });
  return getTravelRoute(actor, id);
}
