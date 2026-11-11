import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db, eventsTable, membersTable, registrationsTable, teamsTable, teamJoinRequestsTable, type Member } from "@workspace/db";
import type { EventTeamInput, RegistrationInput } from "@workspace/api-zod";
import { findEvent } from "./events";
import { HttpError } from "./tenant";

const registrationQuery = () => db.select({
  id: registrationsTable.id, eventId: registrationsTable.eventId,
  memberId: registrationsTable.memberId, teamId: registrationsTable.teamId,
  teamName: teamsTable.name, registeredAt: registrationsTable.registeredAt,
}).from(registrationsTable).leftJoin(teamsTable, and(
  eq(teamsTable.id, registrationsTable.teamId), eq(teamsTable.institutionId, registrationsTable.institutionId),
));

export async function registrationContext(actor: Member, eventId: number) {
  const event = await findEvent(actor, eventId);
  const [registration] = await registrationQuery().where(and(
    eq(registrationsTable.institutionId, actor.institutionId), eq(registrationsTable.eventId, eventId), eq(registrationsTable.memberId, actor.id),
  ));
  const acceptedCounts = db.select({
    teamId: teamJoinRequestsTable.teamId,
    count: sql<number>`count(*)::int`.as("accepted_count"),
  }).from(teamJoinRequestsTable).where(and(
    eq(teamJoinRequestsTable.institutionId, actor.institutionId), eq(teamJoinRequestsTable.status, "accepted"),
  )).groupBy(teamJoinRequestsTable.teamId).as("accepted_roster");
  const teams = await db.select({
    id: teamsTable.id, eventId: teamsTable.eventId, leaderId: teamsTable.leaderId, name: teamsTable.name, description: teamsTable.description,
    memberCount: sql<number>`1 + coalesce(${acceptedCounts.count}, 0)`,
  }).from(teamsTable).leftJoin(acceptedCounts, eq(acceptedCounts.teamId, teamsTable.id))
    .where(and(eq(teamsTable.institutionId, actor.institutionId), eq(teamsTable.eventId, eventId), eq(teamsTable.leaderId, actor.id)));
  return { registration: registration ? { ...registration, registeredAt: registration.registeredAt.toISOString() } : null,
    teams, registrationOpen: event.status === "approved" && Date.parse(event.registrationDeadline) > Date.now() };
}

export async function createEventTeam(actor: Member, eventId: number, input: EventTeamInput) {
  const name = input.name.trim();
  const description = input.description.trim();
  if (name.length < 2 || name.length > 100 || description.length > 1000) throw new HttpError(400, "Enter a team name between 2 and 100 characters.");
  return db.transaction(async (tx) => {
    const [event] = await tx.select().from(eventsTable)
      .where(and(eq(eventsTable.id, eventId), eq(eventsTable.institutionId, actor.institutionId))).for("share");
    if (!event) throw new HttpError(404, "Event not found.");
    if (event.status !== "approved" || event.registrationDeadline.getTime() <= Date.now()) throw new HttpError(409, "Registration is closed or this event is no longer approved.");
    if (event.participationType !== "team") throw new HttpError(400, "Individual events do not accept teams.");
    const [team] = await tx.insert(teamsTable).values({ institutionId: actor.institutionId, eventId, leaderId: actor.id, name, description })
      .onConflictDoNothing({ target: [teamsTable.institutionId, teamsTable.eventId, teamsTable.leaderId] }).returning();
    if (!team) throw new HttpError(409, "You already lead a team for this event. Select your existing team.");
    return { id: team.id, eventId, leaderId: team.leaderId, name: team.name, description: team.description, memberCount: 1 };
  });
}

export async function registerEvent(actor: Member, eventId: number, input: RegistrationInput) {
  return db.transaction(async (tx) => {
    // Match recruitment's team -> event lock order. The exclusive team lock
    // serializes registration's roster check with acceptance, leaving and deletion.
    const [team] = input.teamId === null ? [] : await tx.select().from(teamsTable).where(and(
      eq(teamsTable.id, input.teamId), eq(teamsTable.institutionId, actor.institutionId),
      eq(teamsTable.eventId, eventId), eq(teamsTable.leaderId, actor.id),
    )).for("update");
    // Lock approval, participation mode and deadline against concurrent revisions.
    const [event] = await tx.select().from(eventsTable)
      .where(and(eq(eventsTable.id, eventId), eq(eventsTable.institutionId, actor.institutionId))).for("share");
    if (!event) throw new HttpError(404, "Event not found.");
    if (event.status !== "approved" || event.registrationDeadline.getTime() <= Date.now()) throw new HttpError(409, "Registration is closed or this event is no longer approved.");
    if (event.version !== input.expectedVersion) throw new HttpError(409, "Event details have changed. Refresh and review them before registering.");
    let teamName: string | null = null;
    if (event.participationType === "team") {
      if (input.teamId === null) throw new HttpError(400, "Choose or create a team first.");
      if (!team) throw new HttpError(403, "Choose a team you lead for this event in your institution.");
      const [roster] = await tx.select({ memberCount: sql<number>`1 + count(*)::int` }).from(teamJoinRequestsTable).where(and(
        eq(teamJoinRequestsTable.teamId, team.id), eq(teamJoinRequestsTable.institutionId, actor.institutionId),
        eq(teamJoinRequestsTable.status, "accepted"),
      ));
      const size = roster!.memberCount;
      if (size < event.minTeamSize!) {
        const missing = event.minTeamSize! - size;
        throw new HttpError(409, `Your team needs ${missing} more accepted member${missing === 1 ? "" : "s"} before registration (${size}/${event.minTeamSize} minimum, including you as leader). Manage your team to recruit; pending requests do not count.`);
      }
      if (size > event.maxTeamSize!) throw new HttpError(409, `Your roster has ${size} members, above this event's maximum of ${event.maxTeamSize}. Manage your team before registering.`);
      teamName = team.name;
    } else if (input.teamId !== null) {
      throw new HttpError(400, "This event requires individual registration.");
    }
    // Unique constraint, not a check-then-insert: safe across concurrent sessions.
    // Use wall clock at INSERT too: waiting on a conflict must not bypass deadline.
    const inserted = await tx.execute<{ id: number; registered_at: Date }>(sql`
      insert into registrations (institution_id, event_id, member_id, team_id, registered_at)
      select ${actor.institutionId}, ${eventId}, ${actor.id}, ${input.teamId}, clock_timestamp()
      where clock_timestamp() < ${event.registrationDeadline}
      on conflict (institution_id, event_id, member_id) do nothing
      returning id, registered_at`);
    const row = inserted.rows[0];
    if (!row) throw new HttpError(409, "You are already registered, or the registration deadline has passed. Refresh to see your current registration.");
    return { id: row.id, eventId, memberId: actor.id, teamId: input.teamId, teamName, registeredAt: new Date(row.registered_at).toISOString() };
  });
}

export async function eventParticipants(actor: Member, eventId: number) {
  const [event] = await db.select({ organiserId: eventsTable.organiserId }).from(eventsTable)
    .where(and(eq(eventsTable.id, eventId), eq(eventsTable.institutionId, actor.institutionId)));
  if (!event) throw new HttpError(404, "Event not found.");
  if (event.organiserId !== actor.id) throw new HttpError(403, "Only this event's organiser can view its participants.");
  const participants = await db.select({
    id: registrationsTable.id, eventId: registrationsTable.eventId, memberId: registrationsTable.memberId,
    teamId: registrationsTable.teamId, teamName: teamsTable.name, registeredAt: registrationsTable.registeredAt,
    name: membersTable.name, email: membersTable.email,
  }).from(registrationsTable)
    .innerJoin(membersTable, and(eq(membersTable.id, registrationsTable.memberId), eq(membersTable.institutionId, registrationsTable.institutionId)))
    .leftJoin(teamsTable, and(eq(teamsTable.id, registrationsTable.teamId), eq(teamsTable.institutionId, registrationsTable.institutionId)))
    .where(and(eq(registrationsTable.eventId, eventId), eq(registrationsTable.institutionId, actor.institutionId)))
    .orderBy(asc(registrationsTable.registeredAt), asc(registrationsTable.id));
  return { eventId, total: participants.length, participants: participants.map((r) => ({ ...r, registeredAt: r.registeredAt.toISOString() })) };
}

export async function myRegistrations(actor: Member) {
  const rows = await db.select({
    id: registrationsTable.id, eventId: registrationsTable.eventId, memberId: registrationsTable.memberId,
    teamId: registrationsTable.teamId, teamName: teamsTable.name, registeredAt: registrationsTable.registeredAt,
    eventTitle: eventsTable.title, eventStatus: eventsTable.status,
    participationType: eventsTable.participationType,
  }).from(registrationsTable)
    .innerJoin(eventsTable, and(eq(eventsTable.id, registrationsTable.eventId), eq(eventsTable.institutionId, registrationsTable.institutionId)))
    .leftJoin(teamsTable, and(eq(teamsTable.id, registrationsTable.teamId), eq(teamsTable.institutionId, registrationsTable.institutionId)))
    .where(and(eq(registrationsTable.institutionId, actor.institutionId), eq(registrationsTable.memberId, actor.id)))
    .orderBy(desc(registrationsTable.registeredAt), desc(registrationsTable.id));
  return rows.map((r) => ({ ...r, registeredAt: r.registeredAt.toISOString() }));
}

export async function withdrawVolunteer(actor: Member, eventId: number) {
  await db.transaction(async (tx) => {
    const [event] = await tx.select().from(eventsTable).where(and(eq(eventsTable.id, eventId), eq(eventsTable.institutionId, actor.institutionId))).for("share");
    if (!event || event.participationType !== "volunteer") throw new HttpError(400, "Only volunteer sign-ups support withdrawal here.");
    await tx.delete(registrationsTable).where(and(eq(registrationsTable.institutionId, actor.institutionId), eq(registrationsTable.eventId, eventId), eq(registrationsTable.memberId, actor.id)));
  });
}
