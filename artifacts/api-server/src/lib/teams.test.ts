import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import {
  db, pool, institutionsTable, membersTable, eventsTable, teamsTable, registrationsTable,
  teamJoinRequestsTable, teamPositionsTable, externalEventsTable, type Member,
} from "@workspace/db";
import { CreateRecruitmentTeamBody, GetRecruitmentTeamResponse } from "@workspace/api-zod";
import { decideEvent } from "./events";
import { submitFixtureEvent as submitEvent, reviseFixtureEvent as reviseEvent, clearFixtureVenues } from "./managed-event-fixtures";
import { createEventTeam, registerEvent, myRegistrations } from "./registrations";
import { createRecruitmentTeam, saveTeamPosition, updateRecruitmentTeam, deleteRecruitmentTeam, deleteTeamPosition } from "./teams";
import { listRecruitmentTeams, recruitmentTeam, myTeamApplications } from "./team-reads";
import { applyToTeam, reviewTeamApplication, withdrawTeamApplication } from "./team-applications";
import { HttpError } from "./tenant";

const status = (code: number) => (e: unknown) => e instanceof HttpError && e.status === code;

test("Step 5: tenant-private recruitment, roles, atomic decisions and external listings", async (t) => {
  const token = randomUUID(), campusIds: number[] = [];
  try {
    const campuses = await db.insert(institutionsTable).values([
      { name: `Recruitment A ${token}`, domain: "a.example.invalid", createdBy: `a-${token}` },
      { name: `Recruitment B ${token}`, domain: "b.example.invalid", createdBy: `b-${token}` },
    ]).returning();
    campusIds.push(...campuses.map((c) => c.id));
    const member = async (tag: string, role: Member["role"] = "member", institutionId = campusIds[0]!) => {
      const [actor] = await db.insert(membersTable).values({
        institutionId, authId: `${tag}-${token}`, name: `Test ${tag}`, email: `${tag}@example.invalid`, role,
      }).returning();
      return actor!;
    };
    const leader = await member("leader"), first = await member("first"), second = await member("second");
    const admin = await member("admin", "admin"), organiser = await member("organiser", "organiser");
    const foreign = await member("foreign", "admin", campusIds[1]);
    const date = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    const draft = {
      title: "Step 5 test event", description: "Recruitment regression event", category: "hackathon" as const,
      date, startTime: "10:00", endTime: "12:00", venue: "Hall",
      registrationDeadline: new Date(`${date}T08:00:00+05:30`), participationType: "team" as const, minTeamSize: 1, maxTeamSize: 3,
    };
    let event = await submitEvent(organiser, draft);
    const internalInput = { name: "Internal team", description: "Find teammates", eventId: event.id, externalEvent: null,
      positions: [{ roleTitle: "Developer", skillsRequired: "React", spotsTotal: 1 }] };
    await t.test("internal teams require approved same-campus team events and respect leader-inclusive capacities", async () => {
      await assert.rejects(createRecruitmentTeam(leader, internalInput), status(409));
      event = await decideEvent(admin, event.id, { decision: "approved", feedback: "", expectedVersion: event.version });
      await assert.rejects(createRecruitmentTeam(foreign, internalInput), status(404));
      await assert.rejects(createRecruitmentTeam(leader, { ...internalInput, positions: [{ roleTitle: "Dev", skillsRequired: "", spotsTotal: 3 }] }), status(400));
    });
    let team = await createRecruitmentTeam(leader, internalInput);
    let roleId = team.positions[0]!.id;
    await t.test("existing Step 4 teams appear and can recruit without duplicate creation", async () => {
      const legacy = await createEventTeam(second, event.id, { name: "Legacy team", description: "" });
      assert.ok((await listRecruitmentTeams(second)).some((x) => x.id === legacy.id));
      const upgraded = await saveTeamPosition(second, legacy.id, { roleTitle: "Designer", skillsRequired: "Figma", spotsTotal: 1 });
      assert.equal(upgraded.positions.length, 1);
      await assert.rejects(createRecruitmentTeam(second, internalInput), status(409));
    });
    await t.test("requests and management are private, duplicate applications and foreign identifiers fail", async () => {
      await applyToTeam(first, team.id, { positionId: roleId, message: "I build React apps." });
      await applyToTeam(second, team.id, { positionId: roleId, message: "I build accessible apps." });
      await assert.rejects(applyToTeam(first, team.id, { positionId: roleId, message: "Duplicate" }), status(409));
      await assert.rejects(applyToTeam(leader, team.id, { positionId: roleId, message: "" }), status(400));
      await assert.rejects(applyToTeam(foreign, team.id, { positionId: roleId, message: "" }), status(404));
      await assert.rejects(recruitmentTeam(foreign, team.id), status(404));
      assert.equal((await listRecruitmentTeams(foreign)).length, 0);
      assert.equal((await recruitmentTeam(first, team.id)).applications.length, 1);
      assert.equal((await recruitmentTeam(admin, team.id)).applications.length, 0);
      assert.equal((await recruitmentTeam(leader, team.id)).applications.length, 2);
      await assert.rejects(saveTeamPosition(first, team.id, { roleTitle: "No", skillsRequired: "", spotsTotal: 1 }), status(403));
      await assert.rejects(deleteRecruitmentTeam(admin, team.id), status(403));
      await assert.rejects(deleteTeamPosition(leader, team.id, roleId), status(409));
      GetRecruitmentTeamResponse.parse(await recruitmentTeam(leader, team.id));
    });
    await t.test("simultaneous leader decisions fill only the last available seat", async () => {
      const requests = (await recruitmentTeam(leader, team.id)).applications;
      await assert.rejects(reviewTeamApplication(first, team.id, requests[0]!.id, "accepted"), status(403));
      const attempts = await Promise.allSettled(requests.map((r) => reviewTeamApplication(leader, team.id, r.id, "accepted")));
      assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
      team = await recruitmentTeam(leader, team.id);
      assert.equal(team.positions[0]?.spotsFilled, 1);
      assert.equal(team.recruitmentOpen, false);
      assert.equal(team.roster.length, 2);
      assert.equal((await myRegistrations(first)).length, 0);
      assert.equal((await myRegistrations(second)).length, 0);
      assert.equal(team.roster[0]?.requestId, null);
      const accepted = team.applications.find((r) => r.status === "accepted")!;
      await assert.rejects(reviewTeamApplication(leader, team.id, accepted.id, "accepted"), status(409));
      const pending = team.applications.find((r) => r.status === "pending")!;
      await reviewTeamApplication(leader, team.id, pending.id, "declined");
      const rejectedActor = pending.applicantId === first.id ? first : second;
      assert.equal((await myTeamApplications(rejectedActor))[0]?.status, "declined");
      await assert.rejects(withdrawTeamApplication(admin, team.id, accepted.id), status(403));
      await withdrawTeamApplication(leader, team.id, accepted.id);
      await applyToTeam(rejectedActor, team.id, { positionId: roleId, message: "Reapply" });
      team = await recruitmentTeam(leader, team.id);
      assert.equal(team.positions[0]?.spotsFilled, 0);
      const pendingAgain = team.applications.find((r) => r.status === "pending")!;
      await withdrawTeamApplication(rejectedActor, team.id, pendingAgain.id);
      assert.equal((await recruitmentTeam(leader, team.id)).applications.length, 0);
    });
    await t.test("role editing, removal and tenant constraints preserve roster integrity", async () => {
      team = await saveTeamPosition(leader, team.id, { roleTitle: "Frontend engineer", skillsRequired: "TypeScript", spotsTotal: 2 }, roleId);
      assert.equal(team.positions[0]?.roleTitle, "Frontend engineer");
      await assert.rejects(saveTeamPosition(leader, team.id, { roleTitle: "Designer", skillsRequired: "", spotsTotal: 1 }), status(400));
      await assert.rejects(db.insert(teamJoinRequestsTable).values({
        institutionId: foreign.institutionId, teamId: team.id, positionId: roleId, applicantId: foreign.id, message: "",
      }));
      await assert.rejects(db.insert(teamJoinRequestsTable).values({
        institutionId: leader.institutionId, teamId: team.id, positionId: roleId, applicantId: foreign.id, message: "",
      }));
      await deleteTeamPosition(leader, team.id, roleId);
      team = await saveTeamPosition(leader, team.id, { roleTitle: "Engineer", skillsRequired: "", spotsTotal: 1 });
      roleId = team.positions[0]!.id;
    });
    const extInput = { name: "Outside team", description: "Competing outside campus", eventId: null,
      externalEvent: { eventName: "Outside hackathon", eventDate: date, externalLink: "https://example.org/hackathon", description: "An external hackathon fixture.", location: "Convention centre" },
      positions: [{ roleTitle: "Designer", skillsRequired: "Figma", spotsTotal: 1 }] };
    let external = await createRecruitmentTeam(first, extInput);
    await t.test("ordinary member leaders post immediately visible external listings without faculty approval", async () => {
      assert.equal(external.eventId, null);
      assert.equal(external.externalEvent?.eventName, "Outside hackathon");
      assert.equal((await recruitmentTeam(second, external.id)).recruitmentOpen, true);
      const ownEvents = await db.select().from(eventsTable).where(eq(eventsTable.institutionId, leader.institutionId));
      assert.equal(ownEvents.length, 1);
      const [stored] = await db.select().from(externalEventsTable).where(eq(externalEventsTable.postedByTeamId, external.id));
      assert.equal(stored?.isExternal, true);
      assert.equal(CreateRecruitmentTeamBody.safeParse({ ...extInput, positions: [{ roleTitle: "Dev", skillsRequired: "", spotsTotal: 0 }] }).success, false);
      await assert.rejects(createRecruitmentTeam(first, { ...extInput, externalEvent: { ...extInput.externalEvent, externalLink: "javascript:alert(1)" } }), status(400));
      await assert.rejects(createRecruitmentTeam(first, { ...extInput, externalEvent: { ...extInput.externalEvent, eventDate: "2030-02-30" } }), status(400));
      await assert.rejects(createRecruitmentTeam(first, { ...extInput, positions: [] }), status(400));
      await assert.rejects(createRecruitmentTeam(first, { ...extInput, eventId: event.id }), status(400));
      external = await updateRecruitmentTeam(first, external.id, { ...extInput, name: "Updated outside team" });
      assert.equal((await recruitmentTeam(second, external.id)).name, "Updated outside team");
      await assert.rejects(updateRecruitmentTeam(first, external.id, { name: "Convert", description: "", externalEvent: null }), status(400));
      await assert.rejects(deleteTeamPosition(first, external.id, external.positions[0]!.id), status(409));
      await applyToTeam(second, external.id, { positionId: external.positions[0]!.id, message: "" });
      const pending = (await recruitmentTeam(first, external.id)).applications[0]!;
      await reviewTeamApplication(first, external.id, pending.id, "accepted");
      assert.equal((await myTeamApplications(second)).find((r) => r.teamId === external.id)?.status, "accepted");
      await withdrawTeamApplication(second, external.id, pending.id);
      await db.update(externalEventsTable).set({ eventDate: "2020-01-01" }).where(and(eq(externalEventsTable.postedByTeamId, external.id), eq(externalEventsTable.institutionId, first.institutionId)));
      assert.equal((await recruitmentTeam(second, external.id)).recruitmentOpen, false);
      await assert.rejects(applyToTeam(second, external.id, { positionId: external.positions[0]!.id, message: "" }), status(409));
      await deleteRecruitmentTeam(first, external.id);
      await assert.rejects(recruitmentTeam(first, external.id), status(404));
    });
    await t.test("registered leaders retain receipts; event withdrawal hides team and blocks recruitment", async () => {
      await registerEvent(leader, event.id, { teamId: team.id, expectedVersion: event.version });
      await assert.rejects(deleteRecruitmentTeam(leader, team.id), status(409));
      await applyToTeam(first, team.id, { positionId: roleId, message: "Keep my application accessible." });
      const revised = await reviseEvent(organiser, event.id, draft, event.version);
      assert.equal(revised.status, "pending");
      assert.equal((await listRecruitmentTeams(second)).some((x) => x.id === team.id), false);
      assert.equal((await recruitmentTeam(leader, team.id)).recruitmentOpen, false);
      assert.equal((await recruitmentTeam(leader, team.id)).eventTitle, null);
      const ownApplication = await recruitmentTeam(first, team.id);
      assert.equal(ownApplication.eventTitle, null);
      assert.equal(ownApplication.recruitmentOpen, false);
      await withdrawTeamApplication(first, team.id, ownApplication.applications[0]!.id);
      await assert.rejects(applyToTeam(first, team.id, { positionId: roleId, message: "" }), status(409));
      assert.equal((await myRegistrations(leader)).length, 1);
    });
  } finally {
    if (campusIds.length) {
      await db.delete(registrationsTable).where(inArray(registrationsTable.institutionId, campusIds));
      await db.delete(teamsTable).where(inArray(teamsTable.institutionId, campusIds));
      await db.delete(eventsTable).where(inArray(eventsTable.institutionId, campusIds));
      await db.delete(membersTable).where(inArray(membersTable.institutionId, campusIds));
      await clearFixtureVenues(campusIds);
      await db.delete(institutionsTable).where(inArray(institutionsTable.id, campusIds));
    }
    await pool.end();
  }
});
