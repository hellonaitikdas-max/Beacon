import { and, desc, eq } from "drizzle-orm";
import {
  db, teamsTable, eventsTable, externalEventsTable, membersTable,
  teamPositionsTable, teamJoinRequestsTable, registrationsTable, type Member,
} from "@workspace/db";
import type { RecruitmentTeam, TeamApplication } from "@workspace/api-zod";
import { HttpError } from "./tenant";

export const campusToday = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());

export async function listRecruitmentTeams(actor: Member): Promise<RecruitmentTeam[]> {
  const [teams, positions, requests, registered] = await Promise.all([
    db.select({
      team: teamsTable, event: eventsTable, external: externalEventsTable,
      leaderName: membersTable.name,
    }).from(teamsTable)
      .innerJoin(membersTable, and(eq(membersTable.id, teamsTable.leaderId), eq(membersTable.institutionId, teamsTable.institutionId)))
      .leftJoin(eventsTable, and(eq(eventsTable.id, teamsTable.eventId), eq(eventsTable.institutionId, teamsTable.institutionId)))
      .leftJoin(externalEventsTable, and(eq(externalEventsTable.postedByTeamId, teamsTable.id), eq(externalEventsTable.institutionId, teamsTable.institutionId)))
      .where(eq(teamsTable.institutionId, actor.institutionId)).orderBy(desc(teamsTable.createdAt)),
    db.select().from(teamPositionsTable).where(eq(teamPositionsTable.institutionId, actor.institutionId)),
    db.select({ request: teamJoinRequestsTable, applicantName: membersTable.name })
      .from(teamJoinRequestsTable).innerJoin(membersTable, and(
        eq(membersTable.id, teamJoinRequestsTable.applicantId), eq(membersTable.institutionId, teamJoinRequestsTable.institutionId),
      )).where(eq(teamJoinRequestsTable.institutionId, actor.institutionId)),
    db.select({ teamId: registrationsTable.teamId }).from(registrationsTable)
      .where(eq(registrationsTable.institutionId, actor.institutionId)),
  ]);
  return teams.filter(({ team, event, external }) =>
    team.leaderId === actor.id || event?.status === "approved" || Boolean(external) ||
      requests.some(({ request }) => request.teamId === team.id && request.applicantId === actor.id && request.status !== "declined"),
  ).map(({ team, event, external, leaderName }) => {
    const teamRequests = requests.filter(({ request }) => request.teamId === team.id);
    const accepted = teamRequests.filter(({ request }) => request.status === "accepted");
    const roles = positions.filter((p) => p.teamId === team.id).map((p) => ({
      id: p.id, roleTitle: p.roleTitle, skillsRequired: p.skillsRequired, spotsTotal: p.spotsTotal,
      spotsFilled: accepted.filter(({ request }) => request.positionId === p.id).length,
    }));
    const recruitmentOpen = team.eventId !== null
      ? Boolean(event?.status === "approved" && event.participationType === "team" && event.registrationDeadline.getTime() > Date.now())
      : Boolean(external && external.eventDate >= campusToday());
    return {
      id: team.id, name: team.name, description: team.description,
      leaderId: team.leaderId, leaderName, eventId: team.eventId,
      eventTitle: event && (event.status === "approved" || event.organiserId === actor.id || actor.role === "admin" || actor.role === "faculty") ? event.title : null,
       minTeamSize: team.eventId === null ? null : event?.minTeamSize ?? null,
       maxTeamSize: team.eventId === null ? 100 : event?.maxTeamSize ?? null,
       isRegistered: registered.some((r) => r.teamId === team.id),
      externalEvent: external ? { eventName: external.eventName, eventDate: external.eventDate, externalLink: external.externalLink, description: external.description, location: external.location } : null,
      recruitmentOpen: recruitmentOpen &&
        accepted.length + 1 < (team.eventId === null ? 100 : event?.maxTeamSize ?? 1) &&
        roles.some((role) => role.spotsFilled < role.spotsTotal),
      positions: roles,
      roster: [
        { memberId: team.leaderId, name: leaderName, roleTitle: "Team leader", requestId: null },
        ...accepted.map(({ request, applicantName }) => ({
          memberId: request.applicantId, name: applicantName,
          roleTitle: roles.find((p) => p.id === request.positionId)?.roleTitle ?? "",
          requestId: request.id,
        })),
      ],
      applications: teamRequests.filter(({ request }) => team.leaderId === actor.id || request.applicantId === actor.id)
        .map(({ request, applicantName }) => ({
          id: request.id, teamId: team.id, teamName: team.name, positionId: request.positionId,
          roleTitle: roles.find((p) => p.id === request.positionId)?.roleTitle ?? "",
          applicantId: request.applicantId, applicantName, message: request.message,
          status: request.status, createdAt: request.createdAt.toISOString(),
        })),
    };
  });
}

export async function recruitmentTeam(actor: Member, id: number) {
  const team = (await listRecruitmentTeams(actor)).find((t) => t.id === id);
  if (!team) throw new HttpError(404, "Team not found or its internal event is no longer approved.");
  return team;
}

export async function myTeamApplications(actor: Member): Promise<TeamApplication[]> {
  const rows = await db.select({
    request: teamJoinRequestsTable, teamName: teamsTable.name, roleTitle: teamPositionsTable.roleTitle,
  }).from(teamJoinRequestsTable)
    .innerJoin(teamsTable, and(eq(teamsTable.id, teamJoinRequestsTable.teamId), eq(teamsTable.institutionId, teamJoinRequestsTable.institutionId)))
    .innerJoin(teamPositionsTable, and(eq(teamPositionsTable.id, teamJoinRequestsTable.positionId), eq(teamPositionsTable.institutionId, teamJoinRequestsTable.institutionId)))
    .where(and(eq(teamJoinRequestsTable.institutionId, actor.institutionId), eq(teamJoinRequestsTable.applicantId, actor.id)))
    .orderBy(desc(teamJoinRequestsTable.createdAt));
  return rows.map(({ request, teamName, roleTitle }) => ({
    id: request.id, teamId: request.teamId, teamName, positionId: request.positionId, roleTitle,
    applicantId: actor.id, applicantName: actor.name, message: request.message, status: request.status,
    createdAt: request.createdAt.toISOString(),
  }));
}
