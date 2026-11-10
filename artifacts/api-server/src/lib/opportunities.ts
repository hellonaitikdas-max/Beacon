import { and, asc, eq, gt, gte, sql } from "drizzle-orm";
import {
  db, eventsTable, externalEventsTable, registrationsTable, savedEventsTable,
  teamJoinRequestsTable, teamPositionsTable, teamsTable, type Member,
} from "@workspace/db";
import { campusToday } from "./team-reads";

type Match = { score: number; matchedSkills: string[]; categoryMatch: boolean };
type Candidate = {
  kind: "internal_event" | "open_team_role" | "external_hackathon";
  title: string;
  detail: string;
  date: string | null;
  href: string;
  match: Match;
};

const ignored = new Set(["and", "for", "with", "the", "you", "your", "from", "this", "that", "into", "using", "use", "open", "role", "team", "event", "campus", "skills", "skill", "experience", "required"]);
function words(value: string) {
  const aliases: Record<string, string> = { js: "javascript", ts: "typescript" };
  return new Set(value.toLocaleLowerCase().match(/[a-z0-9+#]+(?:\.[a-z0-9]+)*/g)
    ?.map((word) => aliases[word] ?? word)
    .filter((word) => (word.length >= 2 || word === "c" || word === "r") && !ignored.has(word)) ?? []);
}

function getMatch(profileSkills: Set<string>, interests: Set<string>, category: string | null, searchable: string): Match {
  const terms = words(searchable);
  const matchedSkills = [...profileSkills].filter((skill) => terms.has(skill));
  const categoryMatch = category !== null && interests.has(category);
  return {
    matchedSkills,
    categoryMatch,
    score: matchedSkills.length * 2 + (categoryMatch ? 3 : 0),
  };
}

function explanation(match: Match) {
  const reasons = [];
  if (match.matchedSkills.length) reasons.push(`Matches your skills: ${match.matchedSkills.slice(0, 3).join(", ")}.`);
  if (match.categoryMatch) reasons.push("Related to categories you have registered for or saved.");
  return reasons.join(" ");
}

export async function personalizedOpportunities(actor: Member) {
  const now = new Date();
  const today = campusToday();
  const [registeredSources, savedSources, registeredIds, savedIds, events, roles, acceptedRows, ownApplications] = await Promise.all([
    db.select({ category: eventsTable.category }).from(registrationsTable)
      .innerJoin(eventsTable, and(eq(eventsTable.id, registrationsTable.eventId), eq(eventsTable.institutionId, registrationsTable.institutionId)))
      .where(and(eq(registrationsTable.institutionId, actor.institutionId), eq(registrationsTable.memberId, actor.id), eq(eventsTable.status, "approved"))),
    db.select({ category: eventsTable.category }).from(savedEventsTable)
      .innerJoin(eventsTable, and(eq(eventsTable.id, savedEventsTable.eventId), eq(eventsTable.institutionId, savedEventsTable.institutionId)))
      .where(and(eq(savedEventsTable.institutionId, actor.institutionId), eq(savedEventsTable.memberId, actor.id), eq(eventsTable.status, "approved"))),
    db.select({ id: registrationsTable.eventId }).from(registrationsTable)
      .where(and(eq(registrationsTable.institutionId, actor.institutionId), eq(registrationsTable.memberId, actor.id))),
    db.select({ id: savedEventsTable.eventId }).from(savedEventsTable)
      .where(and(eq(savedEventsTable.institutionId, actor.institutionId), eq(savedEventsTable.memberId, actor.id))),
    db.select().from(eventsTable).where(and(
      eq(eventsTable.institutionId, actor.institutionId), eq(eventsTable.status, "approved"),
      gte(eventsTable.date, today), gt(eventsTable.registrationDeadline, now),
    )).orderBy(asc(eventsTable.date), asc(eventsTable.startTime), asc(eventsTable.id)),
    db.select({
      position: teamPositionsTable, team: teamsTable, event: eventsTable, external: externalEventsTable,
    }).from(teamPositionsTable)
      .innerJoin(teamsTable, and(eq(teamsTable.id, teamPositionsTable.teamId), eq(teamsTable.institutionId, teamPositionsTable.institutionId)))
      .leftJoin(eventsTable, and(eq(eventsTable.id, teamsTable.eventId), eq(eventsTable.institutionId, teamsTable.institutionId)))
      .leftJoin(externalEventsTable, and(eq(externalEventsTable.postedByTeamId, teamsTable.id), eq(externalEventsTable.institutionId, teamsTable.institutionId)))
      .where(eq(teamPositionsTable.institutionId, actor.institutionId)),
    db.select({
      teamId: teamJoinRequestsTable.teamId, positionId: teamJoinRequestsTable.positionId,
      count: sql<number>`count(*)::int`,
    }).from(teamJoinRequestsTable).where(and(
      eq(teamJoinRequestsTable.institutionId, actor.institutionId), eq(teamJoinRequestsTable.status, "accepted"),
    )).groupBy(teamJoinRequestsTable.teamId, teamJoinRequestsTable.positionId),
    db.select({ teamId: teamJoinRequestsTable.teamId, status: teamJoinRequestsTable.status })
      .from(teamJoinRequestsTable).where(and(
        eq(teamJoinRequestsTable.institutionId, actor.institutionId), eq(teamJoinRequestsTable.applicantId, actor.id),
      )),
  ]);

  const profileSkills = words(actor.skills);
  const interests = new Set([...registeredSources, ...savedSources].map((row) => row.category));
  const alreadyRegistered = new Set(registeredIds.map((row) => row.id));
  const alreadySaved = new Set(savedIds.map((row) => row.id));
  const acceptedByRole = new Map(acceptedRows.map((row) => [`${row.teamId}:${row.positionId}`, row.count]));
  const acceptedByTeam = new Map<number, number>();
  for (const row of acceptedRows) acceptedByTeam.set(row.teamId, (acceptedByTeam.get(row.teamId) ?? 0) + row.count);
  const appliedTeams = new Set(ownApplications.filter((row) => row.status !== "declined").map((row) => row.teamId));
  const suggestions: Candidate[] = [];

  for (const event of events) {
    if (alreadyRegistered.has(event.id) || alreadySaved.has(event.id)) continue;
    const match = getMatch(profileSkills, interests, event.category, `${event.title} ${event.description} ${event.category}`);
    if (match.score > 0) suggestions.push({
      kind: "internal_event", title: event.title, detail: `${event.category.replace("_", " ")} · ${event.venue}`,
      date: event.date, href: `/workspace/events/${event.id}`, match,
    });
  }

  for (const { position, team, event, external } of roles) {
    if (team.leaderId === actor.id || appliedTeams.has(team.id)) continue;
    const filled = acceptedByRole.get(`${team.id}:${position.id}`) ?? 0;
    if (filled >= position.spotsTotal) continue;
    const teamSize = acceptedByTeam.get(team.id) ?? 0;
    if (teamSize + 1 >= (team.eventId === null ? 100 : event?.maxTeamSize ?? 1)) continue;

    const internalEligible = Boolean(team.eventId !== null && event && event.participationType === "team" &&
      event.status === "approved" && event.date >= today && event.registrationDeadline > now);
    const externalEligible = Boolean(team.eventId === null && external && external.eventDate >= today);
    if (!internalEligible && !externalEligible) continue;

    const isExternal = externalEligible;
    const externalWords = words(external ? `${external.eventName} ${team.description}` : "");
    const category = internalEligible ? event!.category : [...interests].find((interest) => externalWords.has(interest)) ?? null;
    const searchable = `${position.roleTitle} ${position.skillsRequired}${internalEligible
      ? ` ${event!.title} ${event!.description} ${event!.category}`
      : ` ${external!.eventName} ${team.description}`}`;
    const match = getMatch(profileSkills, interests, category, searchable);
    if (match.score <= 0) continue;
    suggestions.push({
      kind: isExternal ? "external_hackathon" : "open_team_role",
      title: isExternal ? external!.eventName : position.roleTitle,
      detail: isExternal
        ? `${position.roleTitle} · ${team.name}`
        : `${team.name} · ${position.roleTitle}`,
      date: isExternal ? external!.eventDate : event!.date,
      href: `/workspace/teams/${team.id}`,
      match,
    });
  }

  return suggestions
    .sort((a, b) => b.match.score - a.match.score || (a.date ?? "").localeCompare(b.date ?? "") || a.title.localeCompare(b.title))
    .slice(0, 30)
    .map(({ match, ...candidate }) => ({ ...candidate, reason: explanation(match) }));
}
