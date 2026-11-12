import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { db, pool, institutionsTable, membersTable, eventsTable, registrationsTable, notificationsTable, teamsTable, type Member } from "@workspace/db";
import { reviseEvent, removeEvent, findEvent, decideEvent } from "./events";
import { submitFixtureEvent, clearFixtureVenues } from "./managed-event-fixtures";
import { registerEvent, createEventTeam } from "./registrations";
import { HttpError } from "./tenant";

const status = (code: number) => (error: unknown) => error instanceof HttpError && error.status === code;

test("Event management: edits cancel enrolment and staff/owner deletion notifies safely", async (t) => {
  const token = randomUUID();
  const ids: number[] = [];
  try {
    const campuses = await db.insert(institutionsTable).values([0, 1].map((n) => ({
      name: `Event management ${n} ${token}`, domain: "example.invalid", createdBy: `${token}-${n}`,
    }))).returning();
    ids.push(...campuses.map((c) => c.id));
    const member = async (role: Member["role"], tag: string = role, institutionId = ids[0]!) => {
      const [row] = await db.insert(membersTable).values({ institutionId, authId: `${tag}-${token}`, name: `Test ${tag}`, email: `${tag}@example.invalid`, role }).returning();
      return row!;
    };
    const owner = await member("organiser");
    const peer = await member("member");
    const outsider = await member("organiser", "outsider");
    const admin = await member("admin");
    const faculty = await member("faculty");
    const foreign = await member("admin", "foreign", ids[1]);
    const date = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const draft = { title: "Managed event", description: "A regression event for mutation safety.", category: "workshop" as const,
      date, startTime: "10:00", endTime: "12:00", venue: "Managed room",
      registrationDeadline: new Date(`${date}T08:00:00+05:30`), participationType: "individual" as const, minTeamSize: null, maxTeamSize: null };
    const approve = (e: { id: number; version: number }) => decideEvent(admin, e.id, { decision: "approved", feedback: "", expectedVersion: e.version });
    const notices = (id: number) => db.select().from(notificationsTable).where(eq(notificationsTable.recipientId, id));

    await t.test("both faculty and admin edit registered events, cancel receipts and include optional notes", async () => {
      for (const staff of [admin, faculty]) {
        let event = await approve(await submitFixtureEvent(owner, draft));
        const edit = { ...event, registrationDeadline: new Date(event.registrationDeadline) };
        const registeredVersion = event.version;
        await registerEvent(peer, event.id, { teamId: null, expectedVersion: event.version });
        await assert.rejects(reviseEvent(outsider, event.id, edit, event.version), status(403));
        await assert.rejects(reviseEvent(foreign, event.id, edit, event.version), status(404));
        await assert.rejects(reviseEvent(staff, event.id, { ...edit, note: "x".repeat(201) }, event.version), status(400));
        assert.equal((await db.select().from(registrationsTable).where(eq(registrationsTable.eventId, event.id))).length, 1);
        event = await reviseEvent(staff, event.id, { ...edit, participationType: "volunteer", title: "x".repeat(180), note: "n".repeat(200) }, event.version);
        assert.equal(event.status, "pending");
        assert.equal(event.organiserName, owner.name);
        assert.equal((await db.select().from(registrationsTable).where(eq(registrationsTable.eventId, event.id))).length, 0);
        const cancelled = (await notices(peer.id)).find((n) => n.sourceKey === `event:${event.id}:version:${event.version}:registration-cancelled`)!;
        assert.ok(cancelled.body.includes("n".repeat(200)));
        assert.ok(cancelled.body.includes("registration was cancelled"));
        assert.equal(cancelled.href, "/workspace/my-registrations");
        assert.ok((await notices(owner.id)).some((n) => n.sourceKey === `event:${event.id}:version:${event.version}` && n.body.includes("n".repeat(200))));
        await assert.rejects(reviseEvent(staff, event.id, edit, registeredVersion), status(409));
        await assert.rejects(registerEvent(peer, event.id, { teamId: null, expectedVersion: event.version }), status(409));
        event = await approve(event);
        await registerEvent(peer, event.id, { teamId: null, expectedVersion: event.version });
      }
    });
    await t.test("a concurrent registration cannot survive an organiser edit", async () => {
      const event = await approve(await submitFixtureEvent(owner, draft));
      const result = await Promise.allSettled([
        registerEvent(peer, event.id, { teamId: null, expectedVersion: event.version }),
        reviseEvent(owner, event.id, { ...event, registrationDeadline: new Date(event.registrationDeadline), description: "An updated detailed description." }, event.version),
      ]);
      assert.equal(result[1]!.status, "fulfilled");
      assert.equal((await db.select().from(registrationsTable).where(eq(registrationsTable.eventId, event.id))).length, 0);
      if (result[0]!.status === "fulfilled") assert.ok((await notices(peer.id)).some((n) => n.sourceKey.includes(`event:${event.id}:`) && n.title.includes("cancelled")));
      else assert.equal(status(409)(result[0].reason), true);
    });
    await t.test("organiser, faculty and admin deletion cancels registrations, cascades teams and notifies both parties", async () => {
      for (const actor of [owner, faculty, admin]) {
        let event = await approve(await submitFixtureEvent(owner, { ...draft, participationType: "team", minTeamSize: 1, maxTeamSize: 4 }));
        const team = await createEventTeam(peer, event.id, { name: "Deletion test team", description: "" });
        await registerEvent(peer, event.id, { teamId: team.id, expectedVersion: event.version });
        await assert.rejects(removeEvent(outsider, event.id, event.version), status(403));
        await assert.rejects(removeEvent(peer, event.id, event.version), status(403));
        await assert.rejects(removeEvent(foreign, event.id, event.version), status(404));
        await assert.rejects(removeEvent(actor, event.id, event.version - 1), status(409));
        assert.equal((await db.select().from(registrationsTable).where(eq(registrationsTable.eventId, event.id))).length, 1);
        await removeEvent(actor, event.id, event.version, actor.id === owner.id ? undefined : "Schedule cancelled");
        await assert.rejects(findEvent(owner, event.id), status(404));
        assert.equal((await db.select().from(teamsTable).where(eq(teamsTable.id, team.id))).length, 0);
        assert.equal((await db.select().from(registrationsTable).where(eq(registrationsTable.eventId, event.id))).length, 0);
        for (const recipient of [owner, peer]) {
          const deleted = (await notices(recipient.id)).filter((n) => n.sourceKey === `event:${event.id}:deleted`);
          assert.equal(deleted.length, 1);
          assert.equal(deleted[0]!.href, "/workspace/discover");
          if (actor.id !== owner.id) assert.ok(deleted[0]!.body.includes("Schedule cancelled"));
        }
      }
    });
    await t.test("only one concurrent delete succeeds and notifications are not duplicated", async () => {
      const event = await submitFixtureEvent(owner, draft);
      const results = await Promise.allSettled([removeEvent(owner, event.id, event.version), removeEvent(admin, event.id, event.version)]);
      assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
      assert.equal((await notices(owner.id)).filter((n) => n.sourceKey === `event:${event.id}:deleted`).length, 1);
    });
    await t.test("deletion also notifies members whose registration was cancelled by a previous edit", async () => {
      let event = await approve(await submitFixtureEvent(owner, draft));
      await registerEvent(peer, event.id, { teamId: null, expectedVersion: event.version });
      event = await reviseEvent(faculty, event.id, { ...event, registrationDeadline: new Date(event.registrationDeadline), note: "Revised schedule" }, event.version);
      assert.equal((await db.select().from(registrationsTable).where(eq(registrationsTable.eventId, event.id))).length, 0);
      await removeEvent(admin, event.id, event.version, "Event cancelled");
      for (const recipientId of [owner.id, peer.id]) {
        const deleted = (await notices(recipientId)).filter((n) => n.sourceKey === `event:${event.id}:deleted`);
        assert.equal(deleted.length, 1);
        assert.ok(deleted[0]!.body.includes("Event cancelled"));
      }
    });
    await t.test("team registration and event deletion serialize without retaining receipts or deadlocking", async () => {
      const event = await approve(await submitFixtureEvent(owner, { ...draft, participationType: "team", minTeamSize: 1, maxTeamSize: 4 }));
      const team = await createEventTeam(peer, event.id, { name: "Concurrent team", description: "" });
      const results = await Promise.allSettled([
        registerEvent(peer, event.id, { teamId: team.id, expectedVersion: event.version }),
        removeEvent(admin, event.id, event.version),
      ]);
      assert.equal(results[1]!.status, "fulfilled");
      if (results[0]!.status === "rejected") assert.ok(status(404)(results[0].reason) || status(409)(results[0].reason));
      assert.equal((await db.select().from(registrationsTable).where(eq(registrationsTable.eventId, event.id))).length, 0);
    });
  } finally {
    if (ids.length) {
      await db.delete(eventsTable).where(inArray(eventsTable.institutionId, ids));
      await db.delete(membersTable).where(inArray(membersTable.institutionId, ids));
      await clearFixtureVenues(ids);
      await db.delete(institutionsTable).where(inArray(institutionsTable.id, ids));
    }
    await pool.end();
  }
});
