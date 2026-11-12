import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  db, pool, institutionsTable, membersTable, eventsTable, venuesTable, teamsTable,
  teamJoinRequestsTable, eventContactsTable, sampleRecordsTable, chatMessagesTable, registrationsTable,
  type Member,
} from "@workspace/db";
import { submitEvent, reviseEvent, decideEvent, findEvent } from "./events";
import { addVenues, editVenue, listVenues, venueConflicts } from "./venues";
import { contactCandidates, respondContact } from "./event-contacts";
import { listNotifications } from "./notifications";
import { registerEvent, withdrawVolunteer, myRegistrations } from "./registrations";
import { createRecruitmentTeam, updateRecruitmentTeam } from "./teams";
import { externalBoard } from "./external-board";
import { saveSection, deleteSection, listSections } from "./directory-sections";
import { submitGroup, listGroups } from "./community";
import { assertTravelAccess } from "./travel-context";
import { createSamples, removeSamples, sampleStatus } from "./development-samples";
import { HttpError } from "./tenant";
import type { EventInput } from "@workspace/api-zod";

const status = (code: number) => (e: unknown) => e instanceof HttpError && e.status === code;
test("Campus upgrade: bookings, invitations, volunteers, folders, external teams and safe samples", async (t) => {
  const suffix = randomUUID(), ids: number[] = [];
  try {
    const campuses = await db.insert(institutionsTable).values(["A", "B"].map((name) => ({
      name: `Upgrade regression ${name} ${suffix}`, domain: `${name.toLowerCase()}.example.invalid`, createdBy: `upgrade-${name}-${suffix}`,
    }))).returning();
    ids.push(...campuses.map((c) => c.id));
    const member = async (tag: string, role: Member["role"], institutionId = ids[0]!) => {
      const [m] = await db.insert(membersTable).values({ institutionId, role, authId: `upgrade-${tag}-${suffix}`, name: `Fixture ${tag}`, email: `${tag}@example.invalid` }).returning();
      return m!;
    };
    const admin = await member("admin", "admin"), org = await member("org", "organiser");
    const peer = await member("peer", "member"), other = await member("other", "member");
    const foreign = await member("foreign", "admin", ids[1]!);
    await addVenues(admin, ["A101", "A102", "Auditorium", " a101 "]);
    await addVenues(foreign, ["A101"]);
    const rooms = await listVenues(admin), a = rooms.find((v) => v.name === "A101")!, b = rooms.find((v) => v.name === "A102")!;
    const date = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const draft: EventInput = { title: "Venue race fixture", description: "A real test of concurrent campus booking.", category: "workshop", date,
      startTime: "10:00", endTime: "11:00", venue: a.name, venueId: a.id, registrationDeadline: new Date(`${date}T08:00:00+05:30`),
      participationType: "individual", minTeamSize: null, maxTeamSize: null, pocMemberIds: [peer.id] };
    let first!: Awaited<ReturnType<typeof submitEvent>>;
    await t.test("room list permissions, server-owned names and simultaneous booking checks", async () => {
      assert.equal(rooms.length, 3);
      await assert.rejects(addVenues(peer, ["B101"]), status(403));
      await assert.rejects(submitEvent(org, { ...draft, venueId: null, venue: "Unlisted room" }), status(400));
      await assert.rejects(submitEvent(org, { ...draft, venueId: (await listVenues(foreign))[0]!.id }), status(400));
      const attempts = await Promise.allSettled([submitEvent(org, draft), submitEvent(org, { ...draft, title: "Concurrent conflicting booking" })]);
      assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
      first = (attempts.find((r) => r.status === "fulfilled") as PromiseFulfilledResult<Awaited<ReturnType<typeof submitEvent>>>).value;
      const rejected = attempts.find((r) => r.status === "rejected") as PromiseRejectedResult;
      assert.match(rejected.reason.message, /Venue unavailable.*reserved by/);
      const adjacent = await submitEvent(org, { ...draft, title: "Back to back booking", startTime: "11:00", endTime: "12:00", pocMemberIds: [] });
      assert.equal(adjacent.venueId, a.id);
      const secondRoom = await submitEvent(org, { ...draft, title: "Same time different room", venueId: b.id, venue: "Client cannot rename room", pocMemberIds: [] });
      assert.equal(secondRoom.venue, b.name);
      await assert.rejects(reviseEvent(org, secondRoom.id, { ...draft, pocMemberIds: [] }, secondRoom.version), status(409));
      assert.equal((await findEvent(org, secondRoom.id)).version, secondRoom.version);
      await assert.rejects(submitEvent(org, { ...draft, category: "other", customCategory: " ", pocMemberIds: [] }), status(400));
      const online = await submitEvent(org, { ...draft, title: "Online workshop", category: "other", customCategory: "  Student showcase  ",
        venueId: null, venue: "Online", pocMemberIds: [] });
      const otherOnline = await submitEvent(org, { ...draft, title: "Another online event", category: "other", customCategory: "Film screening",
        venueId: null, venue: "Online", pocMemberIds: [] });
      assert.equal(online.venueId, null);
      assert.equal(online.venue, "Online");
      assert.equal(online.customCategory, "Student showcase");
      assert.equal((await findEvent(org, online.id)).customCategory, "Student showcase");
      assert.equal((await venueConflicts(admin)).some((c) => [online.id, otherOnline.id].includes(c.eventId) || [online.id, otherOnline.id].includes(c.otherEventId)), false);
      await editVenue(admin, b.id, { name: "A102 renamed", active: false });
      assert.equal((await findEvent(org, secondRoom.id)).venue, "A102");
      await assert.rejects(submitEvent(org, { ...draft, venueId: b.id, startTime: "13:00", endTime: "14:00" }), status(400));
      await editVenue(admin, b.id, { name: "A102 renamed", active: true });
    });
    await t.test("POC notifications accept/decline without exposing pending identities or granting roles", async () => {
      const inbox = await listNotifications(peer);
      const invitation = inbox.find((n) => n.kind === "poc_invitation")!;
      assert.ok(invitation.invitationId);
      await assert.rejects(respondContact(foreign, invitation.invitationId!, "accepted"), status(409));
      assert.equal((await contactCandidates(org, "peer")).length, 1);
      assert.equal((await contactCandidates(foreign, "peer")).length, 0);
      await respondContact(peer, invitation.invitationId!, "accepted");
      await assert.rejects(respondContact(peer, invitation.invitationId!, "declined"), status(409));
      first = await decideEvent(admin, first.id, { decision: "approved", feedback: "", expectedVersion: first.version });
      const publicEvent = await findEvent(other, first.id);
      assert.equal(publicEvent.contacts[0]?.memberId, peer.id);
      assert.equal(publicEvent.contacts[0]?.status, "accepted");
      assert.equal((await listNotifications(peer)).find((n) => n.id === invitation.id)?.invitationStatus, "accepted");
      assert.equal((await db.select().from(membersTable).where(eq(membersTable.id, peer.id)))[0]?.role, "member");
      assert.ok((await listNotifications(org)).some((n) => n.kind === "poc_response"));
    });
    await t.test("released rooms can be booked, edits cannot restore a conflicting reservation", async () => {
      first = await decideEvent(admin, (await reviseEvent(org, first.id, { ...draft, pocMemberIds: [] }, first.version)).id, {
        decision: "changes_requested", feedback: "Please move this event.", expectedVersion: first.version + 1,
      });
      const replacement = await submitEvent(org, { ...draft, title: "Replacement booking", pocMemberIds: [] });
      await assert.rejects(reviseEvent(org, first.id, { ...draft, pocMemberIds: [] }, first.version), status(409));
      assert.equal((await findEvent(org, first.id)).status, "changes_requested");
      // Simulate legacy data containing collisions: reconciliation preserves it,
      // while the review path and management report flag it.
      const [legacy] = await db.insert(eventsTable).values({ ...draft, pocMemberIds: undefined, registrationDeadline: new Date(draft.registrationDeadline),
        institutionId: org.institutionId, organiserId: org.id, title: "Legacy duplicate", venueId: a.id, status: "pending" } as typeof eventsTable.$inferInsert).returning();
      assert.ok((await venueConflicts(admin)).some((c) => c.eventId === legacy!.id || c.otherEventId === legacy!.id));
      await assert.rejects(decideEvent(admin, legacy!.id, { decision: "approved", feedback: "", expectedVersion: legacy!.version }), status(409));
      await db.delete(eventsTable).where(eq(eventsTable.id, legacy!.id));
      await decideEvent(admin, replacement.id, { decision: "approved", feedback: "", expectedVersion: replacement.version });
    });
    await t.test("volunteer participation supports sign-up and withdrawal without changing team policy", async () => {
      const event = await submitEvent(org, { ...draft, title: "Volunteer recruitment", startTime: "14:00", endTime: "15:00", participationType: "volunteer", pocMemberIds: [] });
      const approved = await decideEvent(admin, event.id, { decision: "approved", feedback: "", expectedVersion: event.version });
      await registerEvent(peer, event.id, { teamId: null, expectedVersion: approved.version });
      assert.equal((await myRegistrations(peer))[0]?.participationType, "volunteer");
      await assert.rejects(registerEvent(peer, event.id, { teamId: null, expectedVersion: approved.version }), status(409));
      await withdrawVolunteer(peer, event.id);
      assert.equal((await myRegistrations(peer)).length, 0);
      await assert.rejects(withdrawVolunteer(peer, first.id), status(400));
    });
    await t.test("nested sections prevent cycles, cross-campus links and destructive removal", async () => {
      const courses = await saveSection(admin, { name: "Courses", parentId: null });
      const course = await saveSection(admin, { name: "Computer science", parentId: courses.id });
      const section = await saveSection(admin, { name: "Section A", parentId: course.id });
      await assert.rejects(saveSection(peer, { name: "Unauthorized", parentId: null }), status(403));
      await assert.rejects(saveSection(admin, { name: "Courses", parentId: section.id }, courses.id), status(400));
      await assert.rejects(saveSection(foreign, { name: "Other campus", parentId: courses.id }), status(404));
      await assert.rejects(deleteSection(admin, courses.id), status(409));
      await submitGroup(peer, { name: "Course group", category: "academic", description: "", sectionId: section.id, inviteUrl: "https://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV" });
      assert.equal((await listGroups(peer, "directory")).length, 0);
      assert.equal((await listGroups(peer, "mine"))[0]?.sectionId, section.id);
      await assert.rejects(deleteSection(admin, section.id), status(409));
      assert.equal((await listSections(foreign)).length, 0);
    });
    await t.test("same-link external events group teams and notify both leaders plus accepted members", async () => {
      const ext = { eventName: "Intercollege fixture", eventDate: date, externalLink: "https://example.invalid/contest/",
        description: "An external test event.", location: "Convention centre" };
      const input = { eventId: null, name: "First external team", description: "", externalEvent: ext,
        positions: [{ roleTitle: "Designer", skillsRequired: "UI", spotsTotal: 3 }] };
      await assert.rejects(createRecruitmentTeam(peer, { ...input, externalEvent: { ...ext, description: "", location: "" } }), status(400));
      const one = await createRecruitmentTeam(peer, input);
      await db.insert(teamJoinRequestsTable).values({ institutionId: org.institutionId, teamId: one.id, positionId: one.positions[0]!.id, applicantId: other.id, status: "accepted", message: "" });
      const two = await createRecruitmentTeam(org, { ...input, name: "Second external team", externalEvent: { ...ext, externalLink: "https://example.invalid/contest#details" } });
      assert.equal((await externalBoard(peer))[0]?.teams.length, 2);
      for (const m of [peer, other, org]) assert.equal((await listNotifications(m)).filter((n) => n.kind === "external_team_created").length, 1);
      await updateRecruitmentTeam(org, two.id, { name: "Second team renamed", description: "", externalEvent: ext });
      assert.equal((await listNotifications(org)).filter((n) => n.kind === "external_team_created").length, 1);
      await assert.rejects(createRecruitmentTeam(org, { ...input, name: "Wrong edition", externalEvent: { ...ext, eventDate: new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10) } }), status(409));
      assert.equal((await externalBoard(foreign)).length, 0);
    });
    await t.test("admins have Travel access without codes; non-admin access remains restricted", async () => {
      await assertTravelAccess(admin);
      await assert.rejects(assertTravelAccess(peer), status(403));
    });
    await t.test("sample setup is idempotent, clean removal preserves real and modified data", async () => {
      await assert.rejects(createSamples(peer), status(403));
      await createSamples(admin);
      const count = (await db.select().from(sampleRecordsTable).where(eq(sampleRecordsTable.institutionId, admin.institutionId))).length;
      assert.ok(count > 20);
      await createSamples(admin);
      assert.equal((await db.select().from(sampleRecordsTable).where(eq(sampleRecordsTable.institutionId, admin.institutionId))).length, count);
      const sampleChat = (await db.select().from(chatMessagesTable).where(eq(chatMessagesTable.institutionId, admin.institutionId)))[0]!;
      await db.update(chatMessagesTable).set({ body: "User edited this sample; preserve it." }).where(eq(chatMessagesTable.id, sampleChat.id));
      const result = await removeSamples(admin);
      assert.match(result.message, /Preserved/);
      assert.equal((await db.select().from(chatMessagesTable).where(eq(chatMessagesTable.id, sampleChat.id)))[0]?.body, "User edited this sample; preserve it.");
      assert.ok(await findEvent(org, first.id));
      const remaining = await db.select().from(sampleRecordsTable).where(eq(sampleRecordsTable.institutionId, admin.institutionId));
      assert.equal(remaining.length, 1);
      assert.equal(remaining[0]?.tableName, "chat_messages");
      const old = process.env.NODE_ENV;
      process.env.NODE_ENV = "production";
      try { await assert.rejects(createSamples(admin), status(403)); assert.equal((await sampleStatus(admin)).available, false); }
      finally { process.env.NODE_ENV = old; }
    });
  } finally {
    if (ids.length) {
      for (const table of ["sample_records", "notifications", "travel_team_links", "travel_routes", "registrations", "saved_events",
        "event_contacts", "team_join_requests", "team_positions", "external_events", "teams", "campus_groups", "chat_messages", "events", "venues"]) {
        await db.execute(sql`delete from ${sql.identifier(table)} where institution_id in (${sql.join(ids.map((id) => sql`${id}`), sql`,`)})`);
      }
      await db.execute(sql`update directory_sections set parent_id=null where institution_id in (${sql.join(ids.map((id) => sql`${id}`), sql`,`)})`);
      await db.execute(sql`delete from directory_sections where institution_id in (${sql.join(ids.map((id) => sql`${id}`), sql`,`)})`);
      await db.delete(membersTable).where(inArray(membersTable.institutionId, ids));
      await db.delete(institutionsTable).where(inArray(institutionsTable.id, ids));
    }
    await pool.end();
  }
});
