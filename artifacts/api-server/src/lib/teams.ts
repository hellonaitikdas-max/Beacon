import { and, eq, sql } from "drizzle-orm";
import {
  db, teamsTable, eventsTable, externalEventsTable, teamPositionsTable,
  teamJoinRequestsTable, registrationsTable, travelTeamLinksTable, type Member,
} from "@workspace/db";
import type { RecruitmentTeamInput, TeamDetailsInput, TeamPositionInput } from "@workspace/api-zod";
import { HttpError } from "./tenant";
import { campusToday, recruitmentTeam } from "./team-reads";
import { externalTravelKey } from "./travel-utils";
import { lockExternalBoard, checkExternalDetails, notifyExternalTeams } from "./external-board";

export type TeamTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function lockTeam(tx: TeamTx, actor: Member, id: number, leaderOnly = false) {
  const [team] = await tx.select().from(teamsTable).where(and(
    eq(teamsTable.id, id), eq(teamsTable.institutionId, actor.institutionId),
  )).for("update");
  if (!team) throw new HttpError(404, "Team not found.");
  if (leaderOnly && team.leaderId !== actor.id) throw new HttpError(403, "Only the team leader can manage this team.");
  return team;
}

export async function recruitmentCapacity(tx: TeamTx, actor: Member, team: typeof teamsTable.$inferSelect) {
  if (team.eventId === null) {
    const [ext] = await tx.select().from(externalEventsTable).where(and(
      eq(externalEventsTable.postedByTeamId, team.id), eq(externalEventsTable.institutionId, actor.institutionId),
    ));
    if (!ext || ext.eventDate < campusToday()) throw new HttpError(409, "Recruitment for this external event has closed.");
    return 100;
  }
  const [event] = await tx.select().from(eventsTable).where(and(
    eq(eventsTable.id, team.eventId), eq(eventsTable.institutionId, actor.institutionId),
  )).for("share");
  if (!event || event.status !== "approved" || event.participationType !== "team" || event.registrationDeadline.getTime() <= Date.now()) {
    throw new HttpError(409, "Recruitment is closed or the internal event is no longer approved.");
  }
  return event.maxTeamSize ?? 1;
}

function details(input: TeamDetailsInput) {
  const name = input.name.trim(), description = input.description.trim();
  if (name.length < 2) throw new HttpError(400, "Enter a team name with at least two characters.");
  const ext = input.externalEvent;
  if (!ext) return { name, description, externalEvent: null };
  const eventName = ext.eventName.trim();
  if (eventName.length < 2 || !/^\d{4}-\d{2}-\d{2}$/.test(ext.eventDate) ||
    !Number.isFinite(Date.parse(`${ext.eventDate}T00:00:00Z`)) ||
    new Date(`${ext.eventDate}T00:00:00Z`).toISOString().slice(0, 10) !== ext.eventDate) {
    throw new HttpError(400, "Enter a valid external event name and calendar date.");
  }
  if (ext.eventDate < campusToday()) throw new HttpError(400, "External event date cannot be in the past.");
  let url: URL;
  try { url = new URL(ext.externalLink); } catch { throw new HttpError(400, "Enter an official http or https event link."); }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new HttpError(400, "Enter an official http or https event link without credentials.");
  return { name, description, externalEvent: { eventName, eventDate: ext.eventDate, externalLink: url.href,
    description: (ext.description ?? "").trim(), location: (ext.location ?? "").trim() } };
}

function positionData(input: TeamPositionInput) {
  const roleTitle = input.roleTitle.trim(), skillsRequired = input.skillsRequired.trim();
  if (roleTitle.length < 2) throw new HttpError(400, "Enter a role title with at least two characters.");
  return { roleTitle, skillsRequired, spotsTotal: input.spotsTotal };
}

export async function createRecruitmentTeam(actor: Member, input: RecruitmentTeamInput) {
  const value = details(input);
  if ((input.eventId === null) !== Boolean(value.externalEvent)) throw new HttpError(400, "Choose either an internal event or external event details, not both.");
  if (value.externalEvent && (value.externalEvent.description.length < 10 || value.externalEvent.location.length < 2)) {
    throw new HttpError(400, "Add the external event description (at least 10 characters) and location or destination before creating its team.");
  }
  if (value.externalEvent && input.positions.length === 0) throw new HttpError(400, "An external listing needs at least one open role.");
  const positions = input.positions.map(positionData);
  const id = await db.transaction(async (tx) => {
    if (value.externalEvent) {
      await lockExternalBoard(tx, actor.institutionId);
      await checkExternalDetails(tx, actor.institutionId, value.externalEvent);
    }
    let capacity = 100;
    if (input.eventId !== null) {
      const [event] = await tx.select().from(eventsTable).where(and(
        eq(eventsTable.id, input.eventId), eq(eventsTable.institutionId, actor.institutionId),
      )).for("share");
      if (!event) throw new HttpError(404, "Event not found.");
      if (event.status !== "approved" || event.participationType !== "team" || event.registrationDeadline.getTime() <= Date.now()) {
        throw new HttpError(409, "Choose an approved team event with an open registration deadline.");
      }
      capacity = event.maxTeamSize ?? 1;
    }
    if (positions.reduce((sum, p) => sum + p.spotsTotal, 1) > capacity) throw new HttpError(400, "Open roles plus the leader exceed the team-size limit.");
    const [team] = await tx.insert(teamsTable).values({
      institutionId: actor.institutionId, leaderId: actor.id, eventId: input.eventId,
      name: value.name, description: value.description,
    }).onConflictDoNothing().returning();
    if (!team) throw new HttpError(409, "You already lead a team for this event. Manage your existing team instead.");
    if (value.externalEvent) await tx.insert(externalEventsTable).values({
      institutionId: actor.institutionId, postedByTeamId: team.id, ...value.externalEvent, isExternal: true,
    });
    if (positions.length) await tx.insert(teamPositionsTable).values(positions.map((p) => ({
      ...p, institutionId: actor.institutionId, teamId: team.id,
    })));
    if (value.externalEvent) await notifyExternalTeams(tx, actor, team.id, value.externalEvent);
    return team.id;
  });
  return recruitmentTeam(actor, id);
}

export async function updateRecruitmentTeam(actor: Member, id: number, input: TeamDetailsInput) {
  const value = details(input);
  await db.transaction(async (tx) => {
    if (value.externalEvent) {
      await lockExternalBoard(tx, actor.institutionId);
      await checkExternalDetails(tx, actor.institutionId, value.externalEvent, id);
    }
    const team = await lockTeam(tx, actor, id, true);
    if ((team.eventId === null) !== Boolean(value.externalEvent)) throw new HttpError(400, "A team's internal or external event type cannot be changed.");
    await tx.update(teamsTable).set({ name: value.name, description: value.description }).where(and(eq(teamsTable.id, id), eq(teamsTable.institutionId, actor.institutionId)));
    if (value.externalEvent) {
      const [previous] = await tx.select().from(externalEventsTable).where(and(
        eq(externalEventsTable.postedByTeamId, id), eq(externalEventsTable.institutionId, actor.institutionId),
      ));
      if (previous && externalTravelKey(previous.eventDate, previous.externalLink) !== externalTravelKey(value.externalEvent.eventDate, value.externalEvent.externalLink)) {
        // An actual event change must not leave this team on the old event's
        // shared trips. The trips and all other teams' links remain intact.
        await tx.delete(travelTeamLinksTable).where(and(eq(travelTeamLinksTable.teamId, id), eq(travelTeamLinksTable.institutionId, actor.institutionId)));
      }
      await tx.update(externalEventsTable).set(value.externalEvent).where(and(
        eq(externalEventsTable.postedByTeamId, id), eq(externalEventsTable.institutionId, actor.institutionId),
      ));
    }
  });
  return recruitmentTeam(actor, id);
}

export async function saveTeamPosition(actor: Member, id: number, input: TeamPositionInput, positionId?: number) {
  const value = positionData(input);
  await db.transaction(async (tx) => {
    const team = await lockTeam(tx, actor, id, true);
    const maxSize = await recruitmentCapacity(tx, actor, team);
    const positions = await tx.select().from(teamPositionsTable).where(and(eq(teamPositionsTable.teamId, id), eq(teamPositionsTable.institutionId, actor.institutionId)));
    if (positionId && !positions.some((p) => p.id === positionId)) throw new HttpError(404, "Role not found.");
    if (!positionId && positions.length >= 20) throw new HttpError(400, "A team can publish up to 20 roles.");
    const total = positions.filter((p) => p.id !== positionId).reduce((n, p) => n + p.spotsTotal, 1) + value.spotsTotal;
    if (total > maxSize) throw new HttpError(400, "Role capacities plus the leader exceed the team-size limit.");
    if (positionId) {
      const [filled] = await tx.select({ n: sql<number>`count(*)::int` }).from(teamJoinRequestsTable).where(and(
        eq(teamJoinRequestsTable.institutionId, actor.institutionId), eq(teamJoinRequestsTable.teamId, id),
        eq(teamJoinRequestsTable.positionId, positionId), eq(teamJoinRequestsTable.status, "accepted"),
      ));
      if ((filled?.n ?? 0) > value.spotsTotal) throw new HttpError(409, "Capacity cannot be smaller than the accepted roster.");
      await tx.update(teamPositionsTable).set(value).where(and(eq(teamPositionsTable.id, positionId), eq(teamPositionsTable.teamId, id), eq(teamPositionsTable.institutionId, actor.institutionId)));
    } else await tx.insert(teamPositionsTable).values({ ...value, teamId: id, institutionId: actor.institutionId });
  });
  return recruitmentTeam(actor, id);
}

export async function deleteTeamPosition(actor: Member, id: number, positionId: number) {
  await db.transaction(async (tx) => {
    const team = await lockTeam(tx, actor, id, true);
    const [request] = await tx.select().from(teamJoinRequestsTable).where(and(
      eq(teamJoinRequestsTable.institutionId, actor.institutionId), eq(teamJoinRequestsTable.teamId, id),
      eq(teamJoinRequestsTable.positionId, positionId), sql`${teamJoinRequestsTable.status} IN ('pending','accepted')`,
    )).limit(1);
    if (request) throw new HttpError(409, "Resolve pending requests and remove accepted members before deleting this role.");
    const positions = await tx.select().from(teamPositionsTable).where(and(eq(teamPositionsTable.teamId, id), eq(teamPositionsTable.institutionId, actor.institutionId)));
    if (!positions.some((p) => p.id === positionId)) throw new HttpError(404, "Role not found.");
    if (team.eventId === null && positions.length <= 1) throw new HttpError(409, "An external listing must retain at least one role.");
    await tx.delete(teamPositionsTable).where(and(eq(teamPositionsTable.id, positionId), eq(teamPositionsTable.teamId, id), eq(teamPositionsTable.institutionId, actor.institutionId)));
  });
}

export async function deleteRecruitmentTeam(actor: Member, id: number) {
  await db.transaction(async (tx) => {
    await lockTeam(tx, actor, id, true);
    const [receipt] = await tx.select({ id: registrationsTable.id }).from(registrationsTable).where(and(
      eq(registrationsTable.teamId, id), eq(registrationsTable.institutionId, actor.institutionId),
    )).limit(1);
    if (receipt) throw new HttpError(409, "A registered team cannot be deleted. Its event receipt must be preserved.");
    await tx.delete(teamsTable).where(and(eq(teamsTable.id, id), eq(teamsTable.institutionId, actor.institutionId)));
  });
}
