import { and, eq, ne, sql } from "drizzle-orm";
import { db, travelRoutesTable, travelTeamLinksTable, externalEventsTable, eventsTable, membersTable, notificationsTable, type Member } from "@workspace/db";
import type { TravelRouteInput } from "@workspace/api-zod";
import { HttpError } from "./tenant";
import { lockTeam, type TeamTx } from "./teams";
import { assertTravelAccess, resolveTravelEvent, routeEventKey } from "./travel-context";
import { getTravelRoute } from "./travel-reads";
import { departureTime, externalTravelKey, minuteOfDay, validateTravelDraft } from "./travel-utils";
import { insertNotification } from "./notifications";

const TRAVEL_BOARD_LOCK_KEY = 1414677318;
type TravelTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function lockTravelBoard(tx: TravelTx, institutionId: number) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${institutionId}, ${TRAVEL_BOARD_LOCK_KEY})`);
}

function routesMatch(a: typeof travelRoutesTable.$inferSelect, b: typeof travelRoutesTable.$inferSelect, now: number) {
  const timeDifference = Math.abs(minuteOfDay(a.travelTime) - minuteOfDay(b.travelTime));
  return a.id !== b.id && a.destinationKey === b.destinationKey && a.travelDate === b.travelDate &&
    timeDifference <= 120 && departureTime(a.travelDate, a.travelTime) > now &&
    departureTime(b.travelDate, b.travelTime) > now;
}

function contactBody(name: string, details: string, email: string) {
  const contact = `Email: ${email}.`;
  return `${details.slice(0, Math.max(0, 500 - contact.length - 1))} ${contact}`;
}

async function notifyTravelMatches(tx: TravelTx, institutionId: number, routeId: number) {
  const [source] = await tx.select({
    route: travelRoutesTable, creatorName: membersTable.name, creatorEmail: membersTable.email,
  }).from(travelRoutesTable).innerJoin(membersTable, and(
    eq(membersTable.id, travelRoutesTable.creatorId), eq(membersTable.institutionId, travelRoutesTable.institutionId),
  )).where(and(eq(travelRoutesTable.id, routeId), eq(travelRoutesTable.institutionId, institutionId)));
  if (!source) return;

  const candidates = await tx.select({
    route: travelRoutesTable, creatorName: membersTable.name, creatorEmail: membersTable.email,
  }).from(travelRoutesTable).innerJoin(membersTable, and(
    eq(membersTable.id, travelRoutesTable.creatorId), eq(membersTable.institutionId, travelRoutesTable.institutionId),
  )).where(and(
    eq(travelRoutesTable.institutionId, institutionId),
    ne(travelRoutesTable.id, routeId),
    ne(travelRoutesTable.creatorId, source.route.creatorId),
    eq(travelRoutesTable.destinationKey, source.route.destinationKey),
    eq(travelRoutesTable.travelDate, source.route.travelDate),
  ));

  const now = Date.now();
  for (const match of candidates) {
    if (!routesMatch(source.route, match.route, now)) continue;
    const firstId = Math.min(routeId, match.route.id);
    const secondId = Math.max(routeId, match.route.id);
    const sourceKey = `travel:match:${firstId}:${secondId}`;
    await insertNotification(tx, {
      institutionId, recipientId: source.route.creatorId, kind: "travel_match", sourceKey,
      title: "Your trip has a match",
      body: contactBody(match.creatorName,
        `${match.creatorName} is travelling ${match.route.origin} → ${match.route.destination} on ${match.route.travelDate} at ${match.route.travelTime} IST.`, match.creatorEmail),
      href: `/workspace/travel/${match.route.id}`,
    });
    await insertNotification(tx, {
      institutionId, recipientId: match.route.creatorId, kind: "travel_match", sourceKey,
      title: "Your trip has a match",
      body: contactBody(source.creatorName,
        `${source.creatorName} is travelling ${source.route.origin} → ${source.route.destination} on ${source.route.travelDate} at ${source.route.travelTime} IST.`, source.creatorEmail),
      href: `/workspace/travel/${routeId}`,
    });
  }
}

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
    await lockTravelBoard(tx, actor.institutionId);
    const event = await resolveTravelEvent(tx, actor, input.eventKey);
    if (departureTime(draft.travelDate, draft.travelTime) <= Date.now()) throw new HttpError(409, "Departure has passed. Update the trip time.");
    const [created] = await tx.insert(travelRoutesTable).values({ ...draft, ...event, institutionId: actor.institutionId, creatorId: actor.id }).returning({ id: travelRoutesTable.id });
    await notifyTravelMatches(tx, actor.institutionId, created!.id);
    return created!.id;
  });
  return getTravelRoute(actor, id);
}

export async function updateTravelRoute(actor: Member, id: number, input: TravelRouteInput, expectedVersion: number) {
  await assertTravelAccess(actor);
  const draft = validateTravelDraft(input);
  await db.transaction(async (tx) => {
    await lockTravelBoard(tx, actor.institutionId);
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
    await notifyTravelMatches(tx, actor.institutionId, id);
  });
  return getTravelRoute(actor, id);
}

export async function deleteTravelRoute(actor: Member, id: number, expectedVersion: number) {
  await assertTravelAccess(actor);
  await db.transaction(async (tx) => {
    await lockTravelBoard(tx, actor.institutionId);
    const route = await lockRoute(tx, actor, id);
    if (route.creatorId !== actor.id) throw new HttpError(403, "Only the trip creator can delete this route.");
    if (route.version !== expectedVersion) throw new HttpError(409, "This route changed. Refresh before deleting.");
    await tx.delete(travelRoutesTable).where(and(eq(travelRoutesTable.id, id), eq(travelRoutesTable.institutionId, actor.institutionId)));
  });
}

export async function requestTravelLink(actor: Member, id: number, matchId: number) {
  await assertTravelAccess(actor);
  let sent = false;
  await db.transaction(async (tx) => {
    await lockTravelBoard(tx, actor.institutionId);
    const route = await lockRoute(tx, actor, id);
    if (route.creatorId !== actor.id) throw new HttpError(403, "Only the trip creator can request to link rides.");
    const [match] = await tx.select({
      route: travelRoutesTable, creatorName: membersTable.name, creatorEmail: membersTable.email,
    }).from(travelRoutesTable).innerJoin(membersTable, and(
      eq(membersTable.id, travelRoutesTable.creatorId), eq(membersTable.institutionId, travelRoutesTable.institutionId),
    )).where(and(
      eq(travelRoutesTable.id, matchId), eq(travelRoutesTable.institutionId, actor.institutionId),
    )).for("update");
    if (!match) throw new HttpError(404, "Matched trip not found.");
    if (match.route.creatorId === actor.id) throw new HttpError(400, "Choose another member's trip.");
    if (!routesMatch(route, match.route, Date.now())) throw new HttpError(409, "These trips no longer match. Refresh the travel board.");
    const [notice] = await tx.insert(notificationsTable).values({
      institutionId: actor.institutionId,
      recipientId: match.route.creatorId,
      kind: "travel_link_request",
      sourceKey: `travel:link-request:${id}:${matchId}`,
      title: `${actor.name} requested to link rides`,
      body: contactBody(actor.name, `${actor.name} would like to coordinate rides for ${route.destination} on ${route.travelDate}.`, actor.email),
      href: `/workspace/travel/${id}`,
    }).onConflictDoNothing().returning({ id: notificationsTable.id });
    sent = Boolean(notice);
  });
  return { sent };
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
