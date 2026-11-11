import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import {
  db, pool, institutionsTable, membersTable, eventsTable, teamsTable, registrationsTable,
  teamJoinRequestsTable, type Member,
} from "@workspace/db";
import { CreateEventBody, GetEventResponse, GetEventRegistrationResponse } from "@workspace/api-zod";
import { validateEventDraft, decideEvent, findEvent } from "./events";
import { submitFixtureEvent as submitEvent, reviseFixtureEvent as reviseEvent, clearFixtureVenues } from "./managed-event-fixtures";
import { createRecruitmentTeam, lockTeam } from "./teams";
import { applyToTeam, reviewTeamApplication, withdrawTeamApplication } from "./team-applications";
import { recruitmentTeam } from "./team-reads";
import { registerEvent, registrationContext, myRegistrations } from "./registrations";
import { HttpError } from "./tenant";

const status = (code: number) => (e: unknown) => e instanceof HttpError && e.status === code;

test("Minimum team size: accepted roster, preserved receipts and concurrent changes", async (t) => {
  const token = randomUUID(), campuses: number[] = [];
  try {
    const inserted = await db.insert(institutionsTable).values([
      { name: `Minimum A ${token}`, domain: "a.example.invalid", createdBy: `a-${token}` },
      { name: `Minimum B ${token}`, domain: "b.example.invalid", createdBy: `b-${token}` },
    ]).returning();
    campuses.push(...inserted.map((c) => c.id));
    const member = async (tag: string, role: Member["role"] = "member", institutionId = campuses[0]!) => {
      const [actor] = await db.insert(membersTable).values({
        institutionId, authId: `${tag}-${token}`, name: `Test ${tag}`, email: `${tag}@example.invalid`, role,
      }).returning();
      return actor!;
    };
    const organiser = await member("organiser", "organiser"), admin = await member("admin", "admin");
    const leader = await member("leader"), first = await member("first"), second = await member("second");
    const foreign = await member("foreign", "admin", campuses[1]);
    const date = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    const draft = {
      title: "Minimum team regression", description: "Testing accepted roster requirements and receipts.",
      category: "hackathon" as const, date, startTime: "10:00", endTime: "12:00", venue: "Test hall",
      registrationDeadline: new Date(`${date}T08:00:00+05:30`),
      participationType: "team" as const, minTeamSize: 3, maxTeamSize: 4,
    };
    const approve = (event: { id: number; version: number }) =>
      decideEvent(admin, event.id, { decision: "approved", feedback: "", expectedVersion: event.version });
    const makeEvent = async (minimum: number, maximum: number) =>
      approve(await submitEvent(organiser, { ...draft, minTeamSize: minimum, maxTeamSize: maximum }));
    const makeTeam = (eventId: number, actor = leader, spots = 2) => createRecruitmentTeam(actor, {
      name: "Minimum team", description: "", eventId, externalEvent: null,
      positions: [{ roleTitle: "Developer", skillsRequired: "", spotsTotal: spots }],
    });
    const apply = async (actor: Member, team: Awaited<ReturnType<typeof makeTeam>>) => {
      await applyToTeam(actor, team.id, { positionId: team.positions[0]!.id, message: "Test application" });
      return (await recruitmentTeam(leader, team.id)).applications.find((a) => a.applicantId === actor.id)!;
    };

    await t.test("whole-number boundaries and individual nulls are enforced in contract, service and database", async () => {
      for (const minimum of [0, -1, 1.5, 101, null, undefined]) {
        const invalid = { ...draft, minTeamSize: minimum } as typeof draft;
        assert.throws(() => validateEventDraft(invalid), status(400));
      }
      assert.throws(() => validateEventDraft({ ...draft, minTeamSize: 5 }), status(400));
      assert.throws(() => validateEventDraft({ ...draft, maxTeamSize: 1 }), status(400));
      assert.throws(() => validateEventDraft({ ...draft, participationType: "individual", maxTeamSize: null }), status(400));
      assert.equal(validateEventDraft({ ...draft, participationType: "individual", minTeamSize: null, maxTeamSize: null }).minTeamSize, null);
      assert.equal(validateEventDraft({ ...draft, minTeamSize: 1, maxTeamSize: 2 }).minTeamSize, 1);
      assert.equal(validateEventDraft({ ...draft, minTeamSize: 100, maxTeamSize: 100 }).minTeamSize, 100);
      const body = { ...draft, registrationDeadline: draft.registrationDeadline.toISOString() };
      assert.equal(CreateEventBody.safeParse({ ...body, minTeamSize: 1.5 }).success, false);
      const { minTeamSize: _minimum, ...missing } = body;
      assert.equal(CreateEventBody.safeParse(missing).success, false);
      const individual = await submitEvent(organiser, { ...draft, participationType: "individual", minTeamSize: null, maxTeamSize: null });
      await assert.rejects(db.update(eventsTable).set({ minTeamSize: 1 }).where(eq(eventsTable.id, individual.id)));
      const persisted = await makeEvent(100, 100);
      GetEventResponse.parse(persisted);
      assert.equal((await findEvent(leader, persisted.id)).minTeamSize, 100);
      await assert.rejects(db.update(eventsTable).set({ minTeamSize: 101 }).where(eq(eventsTable.id, persisted.id)));
      await assert.rejects(db.update(eventsTable).set({ minTeamSize: null }).where(eq(eventsTable.id, persisted.id)));
    });

    let event = await makeEvent(3, 4);
    let team = await makeTeam(event.id);
    await t.test("leader is one member; open spots, pending and declined requests never meet the minimum", async () => {
      const context = await registrationContext(leader, event.id);
      GetEventRegistrationResponse.parse(context);
      assert.equal(context.teams[0]?.memberCount, 1);
      await assert.rejects(registerEvent(leader, event.id, { teamId: team.id, expectedVersion: event.version }), /2 more accepted members/);
      const request = await apply(first, team);
      await reviewTeamApplication(leader, team.id, request.id, "declined");
      assert.equal((await registrationContext(leader, event.id)).teams[0]?.memberCount, 1);
      const pending = await apply(first, team);
      await apply(second, team);
      assert.equal((await registrationContext(leader, event.id)).teams[0]?.memberCount, 1);
      await reviewTeamApplication(leader, team.id, pending.id, "accepted");
      assert.equal((await registrationContext(leader, event.id)).teams[0]?.memberCount, 2);
      await assert.rejects(registerEvent(leader, event.id, { teamId: team.id, expectedVersion: event.version }), /1 more accepted member before registration/);
      await assert.rejects(registerEvent(foreign, event.id, { teamId: team.id, expectedVersion: event.version }), status(404));
      await assert.rejects(registerEvent(first, event.id, { teamId: team.id, expectedVersion: event.version }), status(403));
    });
    await t.test("exact minimum allows one leader receipt, not teammate receipts, even across duplicate sessions", async () => {
      team = await recruitmentTeam(leader, team.id);
      await reviewTeamApplication(leader, team.id, team.applications.find((a) => a.applicantId === second.id)!.id, "accepted");
      assert.equal((await registrationContext(leader, event.id)).teams[0]?.memberCount, 3);
      const attempts = await Promise.allSettled(Array.from({ length: 4 }, () =>
        registerEvent(leader, event.id, { teamId: team.id, expectedVersion: event.version })));
      assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
      assert.equal((await myRegistrations(leader)).length, 1);
      assert.equal((await myRegistrations(first)).length, 0);
      assert.equal((await myRegistrations(second)).length, 0);
    });
    await t.test("accepted members can leave below minimum, even after deadline; edits never delete existing receipts", async () => {
      team = await recruitmentTeam(leader, team.id);
      await withdrawTeamApplication(first, team.id, team.applications.find((a) => a.applicantId === first.id)!.id);
      team = await recruitmentTeam(leader, team.id);
      assert.equal(team.isRegistered, true);
      assert.equal(team.roster.length, 2);
      assert.equal(team.minTeamSize, 3);
      event = await reviseEvent(organiser, event.id, { ...draft, minTeamSize: 4 }, event.version);
      event = await approve(event);
      assert.equal((await recruitmentTeam(leader, team.id)).minTeamSize, 4);
      await db.update(eventsTable).set({ registrationDeadline: new Date(Date.now() - 1000) }).where(eq(eventsTable.id, event.id));
      await withdrawTeamApplication(second, team.id, team.applications.find((a) => a.applicantId === second.id)!.id);
      const context = await registrationContext(leader, event.id);
      assert.equal(context.teams[0]?.memberCount, 1);
      assert.ok(context.registration);
      assert.equal(context.registrationOpen, false);
      assert.equal((await myRegistrations(leader)).length, 1);
    });
    await t.test("registration waits for the roster lock and uses committed membership after a concurrent leave", async () => {
      const e = await makeEvent(2, 2), tm = await makeTeam(e.id, leader, 1);
      const request = await apply(first, tm);
      await reviewTeamApplication(leader, tm.id, request.id, "accepted");
      let signalLocked!: () => void, release!: () => void;
      const locked = new Promise<void>((resolve) => { signalLocked = resolve; });
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const leaving = db.transaction(async (tx) => {
        await lockTeam(tx, leader, tm.id);
        signalLocked();
        await gate;
        await tx.delete(teamJoinRequestsTable).where(and(eq(teamJoinRequestsTable.id, request.id), eq(teamJoinRequestsTable.institutionId, leader.institutionId)));
      });
      await locked;
      const registration = registerEvent(leader, e.id, { teamId: tm.id, expectedVersion: e.version });
      // Attach a handler immediately so a regression cannot create an unhandled rejection.
      const result = registration.then(() => "registered", (err: unknown) => err);
      try {
        const early = await Promise.race([result, new Promise<string>((resolve) => setTimeout(() => resolve("waiting"), 80))]);
        assert.equal(early, "waiting", "registration must wait for the same team lock as roster writes");
      } finally { release(); }
      await leaving;
      assert.equal(status(409)(await result), true);
      assert.equal((await registrationContext(leader, e.id)).registration, null);
    });
    await t.test("concurrent acceptance and registration serialize without deadlock or enrolling an undersized snapshot", async () => {
      const e = await makeEvent(2, 2), tm = await makeTeam(e.id, leader, 1);
      const request = await apply(first, tm);
      const attempts = await Promise.allSettled([
        reviewTeamApplication(leader, tm.id, request.id, "accepted"),
        registerEvent(leader, e.id, { teamId: tm.id, expectedVersion: e.version }),
      ]);
      assert.equal(attempts[0]!.status, "fulfilled");
      if (attempts[1]!.status === "rejected") {
        assert.equal(status(409)(attempts[1].reason), true);
        await registerEvent(leader, e.id, { teamId: tm.id, expectedVersion: e.version });
      }
      const context = await registrationContext(leader, e.id);
      assert.equal(context.teams[0]?.memberCount, 2);
      assert.ok(context.registration);
    });
    await t.test("reduced maximum blocks new registration until roster fits; legacy minimum one still permits the leader", async () => {
      let e = await makeEvent(1, 3);
      const tm = await makeTeam(e.id);
      for (const actor of [first, second]) {
        const request = await apply(actor, tm);
        await reviewTeamApplication(leader, tm.id, request.id, "accepted");
      }
      e = await approve(await reviseEvent(organiser, e.id, { ...draft, minTeamSize: 1, maxTeamSize: 2 }, e.version));
      await assert.rejects(registerEvent(leader, e.id, { teamId: tm.id, expectedVersion: e.version }), /above this event's maximum of 2/);
      const current = await recruitmentTeam(leader, tm.id);
      for (const request of current.applications) await withdrawTeamApplication(leader, tm.id, request.id);
      await registerEvent(leader, e.id, { teamId: tm.id, expectedVersion: e.version });
      assert.equal((await registrationContext(leader, e.id)).teams[0]?.memberCount, 1);
    });
  } finally {
    if (campuses.length) {
      await db.delete(registrationsTable).where(inArray(registrationsTable.institutionId, campuses));
      await db.delete(teamsTable).where(inArray(teamsTable.institutionId, campuses));
      await db.delete(eventsTable).where(inArray(eventsTable.institutionId, campuses));
      await db.delete(membersTable).where(inArray(membersTable.institutionId, campuses));
      await clearFixtureVenues(campuses);
      await db.delete(institutionsTable).where(inArray(institutionsTable.id, campuses));
    }
    await pool.end();
  }
});
