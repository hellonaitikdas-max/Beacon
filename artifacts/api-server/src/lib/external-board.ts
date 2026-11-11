import { and, eq, inArray, sql } from "drizzle-orm";
import { db, externalEventsTable, teamsTable, teamJoinRequestsTable, type Member } from "@workspace/db";
import type { ExternalEventInput } from "@workspace/api-zod";
import { listRecruitmentTeams } from "./team-reads";
import { HttpError } from "./tenant";
import { insertNotification } from "./notifications";
import type { CampusTx } from "./venues";

export function officialLinkKey(link: string) {
  const url = new URL(link);
  url.hash = "";
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  url.searchParams.sort();
  return url.href;
}
export async function lockExternalBoard(tx: CampusTx, institutionId: number) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"external-board:" + institutionId}))`);
}
export async function checkExternalDetails(tx: CampusTx, institutionId: number, input: ExternalEventInput, excludeTeamId = 0) {
  const key = officialLinkKey(input.externalLink);
  const rows = await tx.select().from(externalEventsTable).where(eq(externalEventsTable.institutionId, institutionId));
  const matches = rows.filter((e) => e.postedByTeamId !== excludeTeamId && officialLinkKey(e.externalLink) === key);
  if (matches.some((e) => e.eventDate !== input.eventDate || e.eventName.trim() !== input.eventName.trim() ||
    (e.description && e.description !== (input.description ?? "").trim()) || (e.location && e.location !== (input.location ?? "").trim()))) {
    throw new HttpError(409, "An external event already uses this official link with different details. Select that existing event and use its date, name and details. For a separate edition, use its edition-specific official link.");
  }
  return matches;
}
export async function notifyExternalTeams(tx: CampusTx, actor: Member, newTeamId: number, input: ExternalEventInput) {
  const matches = await checkExternalDetails(tx, actor.institutionId, input, newTeamId);
  if (!matches.length) return;
  const ids = [newTeamId, ...matches.map((e) => e.postedByTeamId)];
  const teams = await tx.select().from(teamsTable).where(and(eq(teamsTable.institutionId, actor.institutionId), inArray(teamsTable.id, ids)));
  const requests = await tx.select().from(teamJoinRequestsTable).where(and(eq(teamJoinRequestsTable.institutionId, actor.institutionId), inArray(teamJoinRequestsTable.teamId, ids), eq(teamJoinRequestsTable.status, "accepted")));
  const recipients = new Set([...teams.map((t) => t.leaderId), ...requests.map((r) => r.applicantId)]);
  for (const recipientId of recipients) await insertNotification(tx, {
    institutionId: actor.institutionId, recipientId, kind: "external_team_created", sourceKey: `external-team:${newTeamId}`,
    title: "Another team is attending the same event",
    body: `There are now ${ids.length} campus teams for “${input.eventName}”. Open the External events board to see them.`,
    href: "/workspace/external-events",
  });
}
export async function externalBoard(actor: Member) {
  const teams = await listRecruitmentTeams(actor);
  const groups = new Map<string, { key: string; eventName: string; eventDate: string; externalLink: string; description: string; location: string; teams: typeof teams; hasConflictingDetails: boolean }>();
  for (const team of teams) {
    const ext = team.externalEvent;
    if (!ext) continue;
    const key = officialLinkKey(ext.externalLink);
    let group = groups.get(key);
    if (!group) {
      group = { key, ...ext, description: ext.description ?? "", location: ext.location ?? "", teams: [], hasConflictingDetails: false };
      groups.set(key, group);
    }
    group.hasConflictingDetails ||= group.eventDate !== ext.eventDate || group.eventName !== ext.eventName;
    group.teams.push(team);
  }
  return [...groups.values()].sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.eventName.localeCompare(b.eventName));
}
