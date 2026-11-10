import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { db, pool, institutionsTable, membersTable, eventsTable, type Member } from "@workspace/db";
import type { EventInput } from "@workspace/api-zod";
import { discoverEvents, ownEvents, reviewQueue, findEvent, submitEvent, reviseEvent, decideEvent, eventSummary, validateEventDraft, validCalendarDate } from "./events";
import { HttpError } from "./tenant";

const hasStatus = (status: number) => (err: unknown) => err instanceof HttpError && err.status === status;

test("Step 2: persistent event lifecycle, role checks and tenant boundaries", async (t) => {
  const suffix = randomUUID();
  const tenantIds: number[] = [];
  const eventDay = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const deadline = new Date(`${eventDay}T08:00:00+05:30`);
  const draft: EventInput = {
    title: `Regression workshop ${suffix}`, description: "A detailed test-only campus workshop.",
    category: "workshop", date: eventDay, startTime: "10:00", endTime: "12:00",
    venue: "Test auditorium", registrationDeadline: deadline, participationType: "individual", maxTeamSize: null,
  };
  try {
    const institutions = await db.insert(institutionsTable).values([
      { name: `Regression campus A ${suffix}`, domain: "a.example.invalid", createdBy: `test-a-${suffix}` },
      { name: `Regression campus B ${suffix}`, domain: "b.example.invalid", createdBy: `test-b-${suffix}` },
    ]).returning();
    tenantIds.push(...institutions.map((i) => i.id));
    const createMember = async (tag: string, role: Member["role"], institutionId = tenantIds[0]!) => {
      const [m] = await db.insert(membersTable).values({ institutionId, authId: `test-${tag}-${suffix}`, name: `Test ${tag}`, email: `${tag}@example.invalid`, role }).returning();
      return m!;
    };
    const admin = await createMember("admin", "admin");
    const organiser = await createMember("organiser", "organiser");
    const peer = await createMember("member", "member");
    const secondOrganiser = await createMember("other-organiser", "organiser");
    const foreignAdmin = await createMember("foreign", "admin", tenantIds[1]!);
    let current!: Awaited<ReturnType<typeof submitEvent>>;

    await t.test("rejects invalid calendar dates, time order, deadlines and team sizes", () => {
      assert.equal(validCalendarDate("2099-02-30"), false);
      assert.equal(validCalendarDate("2028-02-29"), true);
      assert.throws(() => validateEventDraft({ ...draft, date: "2099-02-30" }), hasStatus(400));
      assert.throws(() => validateEventDraft({ ...draft, endTime: "09:00" }), hasStatus(400));
      assert.throws(() => validateEventDraft({ ...draft, title: "   " }), hasStatus(400));
      assert.throws(() => validateEventDraft({ ...draft, registrationDeadline: new Date(`${eventDay}T11:00:00+05:30`) }), hasStatus(400));
      assert.throws(() => validateEventDraft({ ...draft, registrationDeadline: new Date(0) }), hasStatus(400));
      assert.throws(() => validateEventDraft({ ...draft, participationType: "team", maxTeamSize: null }), hasStatus(400));
      assert.throws(() => validateEventDraft({ ...draft, maxTeamSize: 3 }), hasStatus(400));
      assert.equal(Object.hasOwn(validateEventDraft({ ...draft, expectedVersion: 7 } as EventInput), "expectedVersion"), false);
    });
    await t.test("only organisers can submit and new submissions are always pending", async () => {
      await assert.rejects(submitEvent(peer, draft), hasStatus(403));
      current = await submitEvent(organiser, draft);
      assert.equal(current.status, "pending");
      assert.equal(current.version, 1);
      assert.equal(current.institutionId, organiser.institutionId);
      assert.equal(current.registrationDeadline, deadline.toISOString());
    });
    await t.test("unapproved events stay private to owners and faculty in the same institution", async () => {
      assert.equal((await discoverEvents(peer)).length, 0);
      assert.equal((await ownEvents(organiser)).length, 1);
      assert.equal((await ownEvents(foreignAdmin)).length, 0);
      await assert.rejects(findEvent(peer, current.id), hasStatus(404));
      await assert.rejects(findEvent(foreignAdmin, current.id), hasStatus(404));
      assert.equal((await findEvent(admin, current.id)).id, current.id);
      assert.equal((await reviewQueue(admin)).length, 1);
      await assert.rejects(reviewQueue(peer), hasStatus(403));
      await assert.rejects(decideEvent(peer, current.id, { decision: "approved", feedback: "", expectedVersion: current.version }), hasStatus(403));
    });
    await t.test("review feedback is required and changes requested reach the organiser", async () => {
      await assert.rejects(decideEvent(admin, current.id, { decision: "rejected", feedback: "  ", expectedVersion: current.version }), hasStatus(400));
      await assert.rejects(decideEvent(admin, current.id, { decision: "changes_requested", feedback: "", expectedVersion: current.version }), hasStatus(400));
      current = await decideEvent(admin, current.id, { decision: "changes_requested", feedback: "Please add accessibility details.", expectedVersion: current.version });
      assert.equal((await findEvent(organiser, current.id)).adminFeedback, "Please add accessibility details.");
      assert.equal(current.status, "changes_requested");
      assert.equal((await reviewQueue(admin)).length, 0);
    });
    await t.test("resubmission persists edits and stale writers cannot overwrite them", async () => {
      const oldVersion = current.version;
      current = await reviseEvent(organiser, current.id, { ...draft, venue: "Accessible test auditorium" }, current.version);
      assert.equal(current.status, "pending");
      assert.equal(current.adminFeedback, null);
      assert.equal((await findEvent(organiser, current.id)).venue, "Accessible test auditorium");
      await assert.rejects(reviseEvent(organiser, current.id, draft, oldVersion), hasStatus(409));
      await assert.rejects(reviseEvent(secondOrganiser, current.id, draft, current.version), hasStatus(404));
      await assert.rejects(reviseEvent(foreignAdmin, current.id, draft, current.version), hasStatus(404));
    });
    await t.test("simultaneous reviewers cannot apply conflicting decisions to one version", async () => {
      const results = await Promise.allSettled([
        decideEvent(admin, current.id, { decision: "approved", feedback: "Internal faculty note.", expectedVersion: current.version }),
        decideEvent(admin, current.id, { decision: "approved", feedback: "Other note.", expectedVersion: current.version }),
      ]);
      assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
      const failure = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      assert.equal(hasStatus(409)(failure.reason), true);
      current = await findEvent(organiser, current.id);
      assert.equal(current.status, "approved");
    });
    await t.test("approved discovery supports text, category and dates without tenant or feedback leaks", async () => {
      assert.equal((await discoverEvents(peer, { q: suffix, category: "workshop", from: eventDay, to: eventDay })).length, 1);
      assert.equal((await discoverEvents(peer, { q: "%" })).length, 0);
      assert.equal((await discoverEvents(peer, { category: "sports" })).length, 0);
      assert.equal((await discoverEvents(foreignAdmin)).length, 0);
      assert.equal((await findEvent(peer, current.id)).adminFeedback, null);
      await assert.rejects(discoverEvents(peer, { from: "2099-02-30" }), hasStatus(400));
      await assert.rejects(discoverEvents(peer, { from: "2099-12-01", to: "2099-01-01" }), hasStatus(400));
      const summary = await eventSummary(organiser);
      assert.equal(summary.approvedCount, 1);
      assert.equal(summary.myCounts.approved, 1);
      assert.equal(summary.pendingReviewCount, null);
      assert.equal((await eventSummary(foreignAdmin)).approvedCount, 0);
    });
    await t.test("editing approved content removes it from discovery until reapproved; rejection can be resubmitted", async () => {
      await assert.rejects(reviseEvent(secondOrganiser, current.id, draft, current.version), hasStatus(403));
      current = await reviseEvent(organiser, current.id, { ...draft, title: `Revised ${suffix}` }, current.version);
      assert.equal(current.status, "pending");
      assert.equal((await discoverEvents(peer)).length, 0);
      current = await decideEvent(admin, current.id, { decision: "rejected", feedback: "Please select a different venue.", expectedVersion: current.version });
      assert.equal((await ownEvents(organiser))[0]?.adminFeedback, "Please select a different venue.");
      current = await reviseEvent(organiser, current.id, { ...draft, venue: "Different test hall" }, current.version);
      assert.equal(current.status, "pending");
      assert.equal((await eventSummary(admin)).pendingReviewCount, 1);
    });
  } finally {
    if (tenantIds.length) {
      await db.delete(eventsTable).where(inArray(eventsTable.institutionId, tenantIds));
      await db.delete(membersTable).where(inArray(membersTable.institutionId, tenantIds));
      await db.delete(institutionsTable).where(inArray(institutionsTable.id, tenantIds));
    }
    await pool.end();
  }
});
