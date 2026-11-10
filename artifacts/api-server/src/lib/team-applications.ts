import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, teamJoinRequestsTable, teamPositionsTable, type Member } from "@workspace/db";
import type { TeamApplicationInput } from "@workspace/api-zod";
import { HttpError } from "./tenant";
import { lockTeam, recruitmentCapacity } from "./teams";
import { recruitmentTeam } from "./team-reads";
import { insertNotification } from "./notifications";

export async function applyToTeam(actor: Member, id: number, input: TeamApplicationInput) {
  const attemptKey = randomUUID();
  await db.transaction(async (tx) => {
    // Every recruitment write locks the team first, serializing capacity,
    // requests, removal and leader decisions against each other.
    const team = await lockTeam(tx, actor, id);
    if (team.leaderId === actor.id) throw new HttpError(400, "You already lead this team.");
    const maximum = await recruitmentCapacity(tx, actor, team);
    const [position] = await tx.select().from(teamPositionsTable).where(and(
      eq(teamPositionsTable.id, input.positionId), eq(teamPositionsTable.teamId, id), eq(teamPositionsTable.institutionId, actor.institutionId),
    ));
    if (!position) throw new HttpError(404, "Open role not found.");
    const accepted = await tx.select().from(teamJoinRequestsTable).where(and(
      eq(teamJoinRequestsTable.teamId, id), eq(teamJoinRequestsTable.institutionId, actor.institutionId), eq(teamJoinRequestsTable.status, "accepted"),
    ));
    if (accepted.length + 1 >= maximum || accepted.filter((r) => r.positionId === position.id).length >= position.spotsTotal) {
      throw new HttpError(409, "This team or role is full.");
    }
    const [existing] = await tx.select().from(teamJoinRequestsTable).where(and(
      eq(teamJoinRequestsTable.teamId, id), eq(teamJoinRequestsTable.institutionId, actor.institutionId), eq(teamJoinRequestsTable.applicantId, actor.id),
    ));
    if (existing && existing.status !== "declined") throw new HttpError(409, "You already have a pending request or belong to this team.");
    const values = { positionId: input.positionId, message: input.message.trim(), status: "pending" as const, createdAt: new Date() };
    const [request] = existing
      ? await tx.update(teamJoinRequestsTable).set(values).where(and(
          eq(teamJoinRequestsTable.id, existing.id), eq(teamJoinRequestsTable.institutionId, actor.institutionId),
        )).returning()
      : await tx.insert(teamJoinRequestsTable).values({
          ...values, teamId: id, institutionId: actor.institutionId, applicantId: actor.id,
        }).returning();
    if (!request) throw new HttpError(409, "This request changed before it could be submitted. Refresh the team.");
    await insertNotification(tx, {
      institutionId: actor.institutionId, recipientId: team.leaderId, kind: "team_join_request",
      sourceKey: `team-request:${request.id}:${attemptKey}`,
      title: "New team join request",
      body: `${actor.name} requested the ${position.roleTitle} role on ${team.name}.`,
      href: `/workspace/teams/${team.id}`,
    });
  });
  return recruitmentTeam(actor, id);
}

export async function reviewTeamApplication(actor: Member, id: number, requestId: number, decision: "accepted" | "declined") {
  await db.transaction(async (tx) => {
    const team = await lockTeam(tx, actor, id, true);
    const [request] = await tx.select().from(teamJoinRequestsTable).where(and(
      eq(teamJoinRequestsTable.id, requestId), eq(teamJoinRequestsTable.teamId, id), eq(teamJoinRequestsTable.institutionId, actor.institutionId),
    ));
    if (!request) throw new HttpError(404, "Request not found.");
    if (request.status !== "pending") throw new HttpError(409, "This request has already been resolved. Refresh to see its current status.");
    if (decision === "accepted") {
      const maximum = await recruitmentCapacity(tx, actor, team);
      const [position] = await tx.select().from(teamPositionsTable).where(and(
        eq(teamPositionsTable.id, request.positionId), eq(teamPositionsTable.teamId, id), eq(teamPositionsTable.institutionId, actor.institutionId),
      ));
      if (!position) throw new HttpError(404, "Role no longer exists.");
      const accepted = await tx.select().from(teamJoinRequestsTable).where(and(
        eq(teamJoinRequestsTable.teamId, id), eq(teamJoinRequestsTable.institutionId, actor.institutionId), eq(teamJoinRequestsTable.status, "accepted"),
      ));
      if (accepted.length + 1 >= maximum || accepted.filter((r) => r.positionId === position.id).length >= position.spotsTotal) {
        throw new HttpError(409, "This role or team has filled since the request was submitted.");
      }
    }
    const [updated] = await tx.update(teamJoinRequestsTable).set({ status: decision }).where(and(
      eq(teamJoinRequestsTable.id, requestId), eq(teamJoinRequestsTable.teamId, id), eq(teamJoinRequestsTable.institutionId, actor.institutionId),
    )).returning();
    if (!updated) throw new HttpError(409, "This request changed before it could be resolved. Refresh the team.");
    if (decision === "accepted") {
      const [position] = await tx.select().from(teamPositionsTable).where(and(
        eq(teamPositionsTable.id, updated.positionId), eq(teamPositionsTable.teamId, id),
        eq(teamPositionsTable.institutionId, actor.institutionId),
      ));
      await insertNotification(tx, {
        institutionId: actor.institutionId, recipientId: updated.applicantId, kind: "team_application_accepted",
        sourceKey: `team-accepted:${updated.id}`,
        title: "Your team request was accepted",
        body: `Your request to join ${team.name}${position ? ` as ${position.roleTitle}` : ""} was accepted.`,
        href: `/workspace/teams/${team.id}`,
      });
    }
  });
  return recruitmentTeam(actor, id);
}

export async function withdrawTeamApplication(actor: Member, id: number, requestId: number) {
  await db.transaction(async (tx) => {
    const team = await lockTeam(tx, actor, id);
    const [request] = await tx.select().from(teamJoinRequestsTable).where(and(
      eq(teamJoinRequestsTable.id, requestId), eq(teamJoinRequestsTable.teamId, id), eq(teamJoinRequestsTable.institutionId, actor.institutionId),
    ));
    if (!request) throw new HttpError(404, "Request not found.");
    if (request.applicantId !== actor.id && team.leaderId !== actor.id) throw new HttpError(403, "Only the applicant or team leader can remove this request or membership.");
    await tx.delete(teamJoinRequestsTable).where(and(
      eq(teamJoinRequestsTable.id, requestId), eq(teamJoinRequestsTable.teamId, id), eq(teamJoinRequestsTable.institutionId, actor.institutionId),
    ));
  });
}
