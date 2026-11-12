import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db, pool, institutionsTable, membersTable, eventsTable, registrationsTable, teamsTable, type Member } from "@workspace/db";
import { createEventTeam, registerEvent, registrationContext, eventParticipants, myRegistrations } from "./registrations";
import { decideEvent } from "./events";
import { submitFixtureEvent as submitEvent, reviseFixtureEvent as reviseEvent, clearFixtureVenues } from "./managed-event-fixtures";
import { HttpError } from "./tenant";

const status = (code: number) => (e: unknown) => e instanceof HttpError && e.status === code;

test("Step 4 registration: leader-only enrolment, deadlines, duplicates and tenant privacy", async (t) => {
  const token = randomUUID();
  const ids: number[] = [];
  try {
    const campuses = await db.insert(institutionsTable).values([
      { name: `Registration test A ${token}`, domain: "a.example.invalid", createdBy: `a-${token}` },
      { name: `Registration test B ${token}`, domain: "b.example.invalid", createdBy: `b-${token}` },
    ]).returning();
    ids.push(...campuses.map((c) => c.id));
    const makeMember = async (tag: string, role: Member["role"], institutionId = ids[0]!) => {
      const [member] = await db.insert(membersTable).values({ institutionId, authId: `${tag}-${token}`, name: `Test ${tag}`, email: `${tag}@example.invalid`, role }).returning();
      return member!;
    };
    const owner = await makeMember("owner", "organiser");
    const leader = await makeMember("leader", "member");
    const other = await makeMember("other", "member");
    const admin = await makeMember("admin", "admin");
    const foreign = await makeMember("foreign", "admin", ids[1]);
    const date = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    const input = { title: "Registration regression", description: "Testing real persisted event registrations.", category: "workshop" as const,
      date, startTime: "10:00", endTime: "12:00", venue: "Test hall", registrationDeadline: new Date(`${date}T08:00:00+05:30`),
      participationType: "individual" as const, minTeamSize: null, maxTeamSize: null };
    const approve = async (id: number, version: number) => decideEvent(admin, id, { decision: "approved", feedback: "", expectedVersion: version });
    let individual = await submitEvent(owner, input);
    let teamEvent = await submitEvent(owner, { ...input, participationType: "team", minTeamSize: 1, maxTeamSize: 4 });

    await t.test("pending/foreign events cannot accept registrations or teams", async () => {
      await assert.rejects(registerEvent(leader, individual.id, { teamId: null, expectedVersion: individual.version }), status(409));
      await assert.rejects(registerEvent(foreign, individual.id, { teamId: null, expectedVersion: individual.version }), status(404));
      await assert.rejects(createEventTeam(leader, teamEvent.id, { name: "Not yet", description: "" }), status(409));
      individual = await approve(individual.id, individual.version);
      teamEvent = await approve(teamEvent.id, teamEvent.version);
    });
    await t.test("concurrent individual submissions create one receipt; duplicate and stale attempts fail", async () => {
      await assert.rejects(registerEvent(leader, individual.id, { teamId: null, expectedVersion: individual.version - 1 }), status(409));
      const attempts = await Promise.allSettled(Array.from({ length: 5 }, () => registerEvent(leader, individual.id, { teamId: null, expectedVersion: individual.version })));
      assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
      assert.equal((await eventParticipants(owner, individual.id)).total, 1);
      assert.equal((await registrationContext(leader, individual.id)).registration?.memberId, leader.id);
      assert.equal((await registrationContext(other, individual.id)).registration, null);
      await assert.rejects(createEventTeam(leader, individual.id, { name: "Wrong type", description: "" }), status(400));
    });
    let ownTeam: Awaited<ReturnType<typeof createEventTeam>>;
    await t.test("create/select only own event-linked team; enrolling does not register peers", async () => {
      ownTeam = await createEventTeam(leader, teamEvent.id, { name: "  Test team  ", description: "Team description" });
      assert.equal(ownTeam.name, "Test team");
      await assert.rejects(createEventTeam(leader, teamEvent.id, { name: "Duplicate", description: "" }), status(409));
      await assert.rejects(createEventTeam(foreign, teamEvent.id, { name: "Foreign", description: "" }), status(404));
      await assert.rejects(registerEvent(leader, teamEvent.id, { teamId: null, expectedVersion: teamEvent.version }), status(400));
      await assert.rejects(registerEvent(other, teamEvent.id, { teamId: ownTeam.id, expectedVersion: teamEvent.version }), status(403));
      await assert.rejects(registerEvent(leader, individual.id, { teamId: ownTeam.id, expectedVersion: individual.version }), status(400));
      const receipt = await registerEvent(leader, teamEvent.id, { teamId: ownTeam.id, expectedVersion: teamEvent.version });
      assert.equal(receipt.teamName, "Test team");
      assert.equal((await eventParticipants(owner, teamEvent.id)).total, 1);
      assert.equal((await myRegistrations(other)).length, 0);
      assert.equal((await registrationContext(other, teamEvent.id)).teams.length, 0);
    });
    await t.test("only actual organiser can read participant names/emails; all reads tenant scoped", async () => {
      const dashboard = await eventParticipants(owner, teamEvent.id);
      assert.equal(dashboard.participants[0]?.email, leader.email);
      assert.equal(dashboard.participants[0]?.teamName, "Test team");
      await assert.rejects(eventParticipants(admin, teamEvent.id), status(403));
      await assert.rejects(eventParticipants(other, teamEvent.id), status(403));
      await assert.rejects(eventParticipants(foreign, teamEvent.id), status(404));
      assert.equal((await myRegistrations(foreign)).length, 0);
      await assert.rejects(db.insert(registrationsTable).values({ institutionId: ids[0]!, eventId: teamEvent.id, memberId: other.id, teamId: ownTeam.id }));
    });
    await t.test("editing cancels receipts, preserves teams and blocks registration until reapproval", async () => {
      teamEvent = await reviseEvent(owner, teamEvent.id, { ...input, participationType: "team", minTeamSize: 1, maxTeamSize: 4 }, teamEvent.version);
      assert.equal((await myRegistrations(leader)).find((r) => r.eventId === teamEvent.id), undefined);
      assert.equal((await eventParticipants(owner, teamEvent.id)).total, 0);
      assert.equal((await db.select().from(teamsTable).where(eq(teamsTable.id, ownTeam.id))).length, 1);
      await assert.rejects(registerEvent(other, teamEvent.id, { teamId: null, expectedVersion: teamEvent.version }), status(409));
      teamEvent = await approve(teamEvent.id, teamEvent.version);
      await registerEvent(leader, teamEvent.id, { teamId: ownTeam.id, expectedVersion: teamEvent.version });
    });
    await t.test("server wall clock rejects registrations and team creation after deadline", async () => {
      await db.update(eventsTable).set({ registrationDeadline: new Date(Date.now() - 1000) })
        .where(and(eq(eventsTable.institutionId, ids[0]!), eq(eventsTable.id, teamEvent.id)));
      assert.equal((await registrationContext(other, teamEvent.id)).registrationOpen, false);
      await assert.rejects(registerEvent(other, teamEvent.id, { teamId: null, expectedVersion: teamEvent.version }), status(409));
      await assert.rejects(createEventTeam(other, teamEvent.id, { name: "Too late", description: "" }), status(409));
      assert.equal((await eventParticipants(owner, teamEvent.id)).total, 1);
    });
  } finally {
    if (ids.length) {
      await db.delete(registrationsTable).where(inArray(registrationsTable.institutionId, ids));
      await db.delete(teamsTable).where(inArray(teamsTable.institutionId, ids));
      await db.delete(eventsTable).where(inArray(eventsTable.institutionId, ids));
      await db.delete(membersTable).where(inArray(membersTable.institutionId, ids));
      await clearFixtureVenues(ids);
      await db.delete(institutionsTable).where(inArray(institutionsTable.id, ids));
    }
    await pool.end();
  }
});
