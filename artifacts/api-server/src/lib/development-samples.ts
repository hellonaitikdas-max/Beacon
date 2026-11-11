import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import {
  db, sampleRecordsTable, eventsTable, venuesTable, directorySectionsTable, campusGroupsTable,
  teamsTable, teamPositionsTable, teamJoinRequestsTable, externalEventsTable, travelRoutesTable,
  travelTeamLinksTable, registrationsTable, chatMessagesTable, notificationsTable, eventContactsTable,
  membersTable, savedEventsTable, type Member,
} from "@workspace/db";
import { HttpError } from "./tenant";
import { lockSchedule, requireAdmin, type CampusTx } from "./venues";
import { lockExternalBoard } from "./external-board";
import { externalTravelKey } from "./travel-utils";

const allowedTables = new Set([
  "events", "teams", "team_positions", "team_join_requests", "external_events",
  "travel_routes", "travel_team_links", "registrations", "chat_messages", "notifications",
  "event_contacts", "directory_sections", "campus_groups", "saved_events",
]);
const recordKey = (table: string) => sql.identifier(table === "travel_team_links" ? "route_id" : "id");
function developmentOnly(m: Member) {
  requireAdmin(m);
  if (process.env.NODE_ENV === "production" || process.env.REPLIT_DEPLOYMENT === "1") throw new HttpError(403, "Sample data controls are development-only.");
}
export async function sampleStatus(m: Member) {
  requireAdmin(m);
  if (process.env.NODE_ENV === "production" || process.env.REPLIT_DEPLOYMENT === "1") return { available: false, installed: false, message: "Samples are unavailable in production." };
  const [record] = await db.select().from(sampleRecordsTable).where(eq(sampleRecordsTable.institutionId, m.institutionId)).limit(1);
  return { available: true, installed: !!record, message: record ? "Development samples are installed. Modified samples or records referenced by real data are preserved on removal." : "Add clearly marked samples to this institution. No login accounts are created." };
}
async function sampleLock(tx: CampusTx, m: Member) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"samples:" + m.institutionId}))`);
}
export async function createSamples(m: Member) {
  developmentOnly(m);
  await db.transaction(async (tx) => {
    await sampleLock(tx, m);
    await lockSchedule(tx, m.institutionId);
    await lockExternalBoard(tx, m.institutionId);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"directory:" + m.institutionId}))`);
    const [exists] = await tx.select().from(sampleRecordsTable).where(eq(sampleRecordsTable.institutionId, m.institutionId)).limit(1);
    if (exists) return;
    const [venue] = await tx.select().from(venuesTable).where(and(eq(venuesTable.institutionId, m.institutionId), eq(venuesTable.active, true))).limit(1);
    if (!venue) throw new HttpError(400, "Add an active venue first.");
    const tracked: { table: string; id: number }[] = [];
    const track = (table: string, row: { id: number }) => { tracked.push({ table, id: row.id }); return row; };
    const tenant = { institutionId: m.institutionId };
    const date = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
    // Avoid every existing reservation rather than assuming samples can claim a
    // particular date. All event writes use the same schedule lock.
    const existing = await tx.select().from(eventsTable).where(eq(eventsTable.institutionId, m.institutionId));
    let days = 14;
    while (existing.some((e) => e.date === date(days) && (e.status === "approved" || e.status === "pending") &&
      (e.venueId === venue.id || e.venue === venue.name))) days++;
    const eventDate = date(days);
    const makeEvent = async (title: string, kind: "team" | "individual" | "volunteer", status: "pending" | "approved" | "rejected" | "changes_requested", hour: number) => {
      const [event] = await tx.insert(eventsTable).values({
        ...tenant, organiserId: m.id, title: `[SAMPLE] ${title}`,
        description: "Development sample: use this record to try Beacon. This is not a real campus event.",
        category: kind === "team" ? "hackathon" : "workshop", date: eventDate,
        startTime: `${hour.toString().padStart(2, "0")}:00`, endTime: `${(hour + 1).toString().padStart(2, "0")}:00`,
        venue: venue.name, venueId: venue.id, registrationDeadline: new Date(`${eventDate}T07:00:00+05:30`),
        participationType: kind, minTeamSize: kind === "team" ? 1 : null, maxTeamSize: kind === "team" ? 5 : null,
        status, reviewedBy: status === "pending" ? null : m.id,
        adminFeedback: status === "rejected" || status === "changes_requested" ? "[SAMPLE] Please revise the schedule or description." : null,
      }).returning();
      track("events", event!); return event!;
    };
    const hackathon = await makeEvent("Campus build challenge", "team", "approved", 9);
    const workshop = await makeEvent("Robotics workshop", "individual", "approved", 10);
    const volunteers = await makeEvent("Festival volunteer drive", "volunteer", "approved", 11);
    await makeEvent("Awaiting faculty review", "individual", "pending", 12);
    await makeEvent("Needs revised details", "individual", "changes_requested", 13);
    await makeEvent("Rejected proposal", "individual", "rejected", 14);
    const [saved] = await tx.insert(savedEventsTable).values({ ...tenant, eventId: workshop.id, memberId: m.id }).returning();
    track("saved_events", saved!);
    const makeTeam = async (name: string, eventId: number | null) => {
      const [team] = await tx.insert(teamsTable).values({ ...tenant, eventId, leaderId: m.id, name: `[SAMPLE] ${name}`, description: "Development sample team — not a real recruitment listing." }).returning();
      track("teams", team!);
      const [position] = await tx.insert(teamPositionsTable).values({ ...tenant, teamId: team!.id, roleTitle: "Builder", skillsRequired: "Design, robotics or programming", spotsTotal: 3 }).returning();
      track("team_positions", position!);
      return { team: team!, position: position! };
    };
    const internal = await makeTeam("Campus builders", hackathon.id);
    const extA = await makeTeam("External builders", null), extB = await makeTeam("External designers", null);
    const externalLink = `https://example.invalid/beacon-sample/${randomUUID()}`;
    for (const ext of [extA, extB]) {
      const [row] = await tx.insert(externalEventsTable).values({ ...tenant, postedByTeamId: ext.team.id, eventName: "[SAMPLE] Intercollege innovation challenge",
        eventDate, externalLink, description: "Development sample only. This official-link example is intentionally not a real event website.", location: "Sample convention centre" }).returning();
      track("external_events", row!);
    }
    const members = await tx.select().from(membersTable).where(eq(membersTable.institutionId, m.institutionId));
    const peer = members.find((p) => p.id !== m.id);
    if (peer) {
      for (const [i, t] of [internal, extA].entries()) {
        const [request] = await tx.insert(teamJoinRequestsTable).values({ ...tenant, teamId: t.team.id, positionId: t.position.id, applicantId: peer.id,
          message: "[SAMPLE] Development application to demonstrate recruitment.", status: i === 0 ? "pending" : "accepted" }).returning();
        track("team_join_requests", request!);
      }
    }
    for (const event of [hackathon, volunteers]) {
      const [reg] = await tx.insert(registrationsTable).values({ ...tenant, eventId: event.id, memberId: m.id, teamId: event.id === hackathon.id ? internal.team.id : null }).returning();
      track("registrations", reg!);
    }
    const [root] = await tx.insert(directorySectionsTable).values({ ...tenant, name: "[SAMPLE] Courses", parentId: null }).returning();
    track("directory_sections", root!);
    const [course] = await tx.insert(directorySectionsTable).values({ ...tenant, name: "Computer Science", parentId: root!.id }).returning();
    track("directory_sections", course!);
    const [section] = await tx.insert(directorySectionsTable).values({ ...tenant, name: "Section A", parentId: course!.id }).returning();
    track("directory_sections", section!);
    for (const status of ["approved", "pending", "rejected"] as const) {
      const [group] = await tx.insert(campusGroupsTable).values({ ...tenant, sectionId: section!.id, name: `[SAMPLE] ${status} course group`, category: "academic",
        description: "Development example only. This is not a functioning WhatsApp group.", inviteUrl: "https://chat.whatsapp.com/BEACONSAMPLE0000000000",
        submittedBy: m.id, status, reviewedBy: status === "pending" ? null : m.id, reviewedAt: status === "pending" ? null : new Date() }).returning();
      track("campus_groups", group!);
    }
    const [chat] = await tx.insert(chatMessagesTable).values({ ...tenant, authorId: m.id, body: "[SAMPLE] Welcome to the campus chat. This development message can be removed with the sample controls." }).returning();
    track("chat_messages", chat!);
    for (const [i, type] of (["ride_offered", "ride_needed"] as const).entries()) {
      const [route] = await tx.insert(travelRoutesTable).values({ ...tenant, creatorId: m.id, origin: "[SAMPLE] Campus gate", destination: "[SAMPLE] Convention centre",
        destinationKey: "[sample] convention centre", travelDate: eventDate, travelTime: i ? "08:30" : "08:00", type, seatsAvailable: 3, budgetPaise: 15000,
        externalEventKey: externalTravelKey(eventDate, externalLink), externalEventName: "[SAMPLE] Intercollege innovation challenge", externalEventDate: eventDate, externalEventLink: externalLink }).returning();
      track("travel_routes", route!);
      const [link] = await tx.insert(travelTeamLinksTable).values({ ...tenant, routeId: route!.id, teamId: i ? extB.team.id : extA.team.id }).returning();
      track("travel_team_links", { id: link!.routeId });
    }
    const [contact] = await tx.insert(eventContactsTable).values({ ...tenant, eventId: workshop.id, memberId: m.id, status: "pending" }).returning();
    track("event_contacts", contact!);
    const notificationInputs = [
      { kind: "poc_invitation" as const, sourceKey: `poc:${contact!.id}`, title: "[SAMPLE] Invitation to be a POC", body: "Try accepting or declining this sample invitation.", href: `/workspace/events/${workshop.id}` },
      { kind: "external_team_created" as const, sourceKey: `sample:external:${extB.team.id}`, title: "[SAMPLE] Another team is attending", body: "Two sample teams share the same external event. Open the board to inspect them.", href: "/workspace/external-events" },
      { kind: "event_status" as const, sourceKey: `sample:event:${hackathon.id}`, title: "[SAMPLE] Event approved", body: "Your sample build challenge is approved and accepts teams.", href: `/workspace/events/${hackathon.id}` },
    ];
    for (const input of notificationInputs) {
      const [notification] = await tx.insert(notificationsTable).values({ ...tenant, recipientId: m.id, ...input }).returning();
      track("notifications", notification!);
    }
    // Snapshot actual persisted values after all setup, so later user edits are
    // distinguishable from untouched samples. Dates are compared by PostgreSQL.
    for (const { table, id } of tracked) {
      const result = await tx.execute<{ snapshot: unknown }>(sql`select to_jsonb(t) as snapshot from ${sql.identifier(table)} t where ${recordKey(table)}=${id} and institution_id=${m.institutionId}`);
      await tx.insert(sampleRecordsTable).values({ ...tenant, tableName: table, recordId: id, snapshot: result.rows[0]!.snapshot });
    }
  });
  return sampleStatus(m);
}

export async function removeSamples(m: Member) {
  developmentOnly(m);
  let preserved = 0;
  await db.transaction(async (tx) => {
    await sampleLock(tx, m);
    await lockSchedule(tx, m.institutionId);
    await lockExternalBoard(tx, m.institutionId);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"directory:" + m.institutionId}))`);
    // Discover every incoming FK, including future schema additions. Even
    // CASCADE dependencies must be empty before a sample parent is removed.
    const incoming = await tx.execute<{ target: string; source: string; source_column: string; target_column: string }>(sql`
      select target.relname as target, source.relname as source, sa.attname as source_column, ta.attname as target_column
      from pg_constraint c join pg_class target on target.oid=c.confrelid join pg_class source on source.oid=c.conrelid
      join unnest(c.conkey) with ordinality sk(attnum,n) on true
      join unnest(c.confkey) with ordinality tk(attnum,n) on sk.n=tk.n
      join pg_attribute sa on sa.attrelid=source.oid and sa.attnum=sk.attnum
      join pg_attribute ta on ta.attrelid=target.oid and ta.attnum=tk.attnum
      where c.contype='f' and ta.attname='id' and target.relnamespace='public'::regnamespace
    `);
    const records = await tx.select().from(sampleRecordsTable).where(eq(sampleRecordsTable.institutionId, m.institutionId));
    // Children first; use repeated passes because creation order need not match
    // every future relation. A referenced or modified sample is always retained.
    const pending = new Map(records.map((r) => [r.id, r]));
    for (let pass = 0; pass < 5; pass++) {
      let removed = 0;
      for (const record of [...pending.values()].reverse()) {
        if (!allowedTables.has(record.tableName)) continue;
        const table = sql.identifier(record.tableName);
        const key = recordKey(record.tableName);
        const current = await tx.execute<{ snapshot: unknown }>(sql`select to_jsonb(t) as snapshot from ${table} t where ${key}=${record.recordId} and institution_id=${m.institutionId} for update`);
        if (!current.rows.length) {
          await tx.delete(sampleRecordsTable).where(eq(sampleRecordsTable.id, record.id));
          pending.delete(record.id); removed++; continue;
        }
        const unchanged = await tx.execute<{ ok: boolean }>(sql`select to_jsonb(t)=${JSON.stringify(record.snapshot)}::jsonb as ok from ${table} t where ${key}=${record.recordId} and institution_id=${m.institutionId}`);
        if (unchanged.rows.length !== 1 || !unchanged.rows[0]?.ok) continue;
        let referenced = false;
        for (const fk of incoming.rows.filter((f) => f.target === record.tableName)) {
          const refs = await tx.execute(sql`select 1 from ${sql.identifier(fk.source)} where ${sql.identifier(fk.source_column)}=${record.recordId} limit 1`);
          if (refs.rows.length) { referenced = true; break; }
        }
        if (referenced) continue;
        await tx.execute(sql`delete from ${table} where ${key}=${record.recordId} and institution_id=${m.institutionId}`);
        await tx.delete(sampleRecordsTable).where(eq(sampleRecordsTable.id, record.id));
        pending.delete(record.id); removed++;
      }
      if (!removed) break;
    }
    preserved = pending.size;
  });
  const status = await sampleStatus(m);
  return { ...status, message: preserved ? `Removed untouched samples. Preserved ${preserved} modified or referenced sample records to protect your work.` : "Removed sample data. Real records were preserved." };
}
