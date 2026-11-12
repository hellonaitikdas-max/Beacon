import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db, pool, institutionsTable, membersTable, eventsTable, savedEventsTable, type Member } from "@workspace/db";
import type { EventInput } from "@workspace/api-zod";
import { discoverEvents, savedEvents, ownEvents, reviewQueue, findEvent, decideEvent, eventSummary, validateEventDraft, validCalendarDate } from "./events";
import { submitFixtureEvent as submitEvent, reviseFixtureEvent as reviseEvent, clearFixtureVenues } from "./managed-event-fixtures";
import { setEventSaved } from "./saved-events";
import { HttpError } from "./tenant";

const hasStatus = (status: number) => (err: unknown) => err instanceof HttpError && err.status === status;

test("Beacon events: lifecycle, tenant isolation and persistent bookmarks", async (t) => {
  const suffix = randomUUID();
  const tenantIds: number[] = [];
  const eventDay = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const deadline = new Date(`${eventDay}T08:00:00+05:30`);
  const draft: EventInput = {
    title: `Regression workshop ${suffix}`, description: "A detailed test-only campus workshop.",
    category: "workshop", date: eventDay, startTime: "10:00", endTime: "12:00",
    venue: "Test auditorium", registrationDeadline: deadline, participationType: "individual", minTeamSize: null, maxTeamSize: null,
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
    const faculty = await createMember("faculty", "faculty");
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
      assert.throws(() => validateEventDraft({ ...draft, category: "other", customCategory: " " }), hasStatus(400));
      assert.equal(validateEventDraft({ ...draft, category: "other", customCategory: " Student showcase " }).customCategory, "Student showcase");
      assert.equal(validateEventDraft({ ...draft, customCategory: "Ignored for workshop" }).customCategory, null);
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
      assert.equal((await reviewQueue(faculty)).length, 1);
      assert.equal((await reviewQueue(foreignAdmin, "all")).length, 0);
      await assert.rejects(reviewQueue(peer), hasStatus(403));
      await assert.rejects(reviewQueue(organiser), hasStatus(403));
      await assert.rejects(decideEvent(peer, current.id, { decision: "approved", feedback: "", expectedVersion: current.version }), hasStatus(403));
      await assert.rejects(decideEvent(organiser, current.id, { decision: "approved", feedback: "", expectedVersion: current.version }), hasStatus(403));
      await assert.rejects(decideEvent(foreignAdmin, current.id, { decision: "approved", feedback: "", expectedVersion: current.version }), hasStatus(404));
    });
    await t.test("review feedback is required and changes requested reach the organiser", async () => {
      await assert.rejects(decideEvent(admin, current.id, { decision: "rejected", feedback: "  ", expectedVersion: current.version }), hasStatus(400));
      await assert.rejects(decideEvent(admin, current.id, { decision: "changes_requested", feedback: "", expectedVersion: current.version }), hasStatus(400));
      current = await decideEvent(faculty, current.id, { decision: "changes_requested", feedback: "Please add accessibility details.", expectedVersion: current.version });
      assert.equal((await findEvent(organiser, current.id)).adminFeedback, "Please add accessibility details.");
      assert.equal(current.status, "changes_requested");
      assert.equal((await reviewQueue(admin)).length, 0);
      await assert.rejects(decideEvent(admin, current.id, { decision: "approved", feedback: "", expectedVersion: current.version }), hasStatus(409));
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
    await t.test("only approved same-institution events can be saved", async () => {
      await assert.rejects(setEventSaved(peer, current.id, true), hasStatus(409));
      await assert.rejects(setEventSaved(foreignAdmin, current.id, true), hasStatus(404));
      await assert.rejects(setEventSaved(foreignAdmin, current.id, false), hasStatus(404));
      await assert.rejects(setEventSaved(peer, 2147483647, true), hasStatus(404));
      assert.deepEqual(await savedEvents(peer), []);
      current = await decideEvent(admin, current.id, { decision: "approved", feedback: "", expectedVersion: current.version });
    });
    await t.test("repeated and simultaneous saves are idempotent, persistent and private", async () => {
      const results = await Promise.all(Array.from({ length: 4 }, () => setEventSaved(peer, current.id, true)));
      assert.ok(results.every((r) => r.eventId === current.id && r.isSaved));
      const records = await db.select().from(savedEventsTable).where(and(eq(savedEventsTable.memberId, peer.id), eq(savedEventsTable.eventId, current.id)));
      assert.equal(records.length, 1);
      assert.equal((await savedEvents(peer))[0]?.id, current.id);
      assert.equal((await discoverEvents(peer))[0]?.isSaved, true);
      assert.equal((await findEvent(peer, current.id)).isSaved, true);
      assert.equal((await findEvent(organiser, current.id)).isSaved, false);
      assert.deepEqual(await savedEvents(organiser), []);
      assert.deepEqual(await savedEvents(foreignAdmin), []);
      await setEventSaved(organiser, current.id, true);
      assert.equal((await ownEvents(organiser))[0]?.isSaved, true);
      await setEventSaved(organiser, current.id, false);
      assert.equal((await findEvent(peer, current.id)).isSaved, true, "another member's removal must not change my bookmark");
    });
    await t.test("database constraints prevent cross-institution bookmark relationships", async () => {
      await assert.rejects(db.insert(savedEventsTable).values({ institutionId: peer.institutionId, memberId: foreignAdmin.id, eventId: current.id }));
      const foreignEvent = await submitEvent(foreignAdmin, draft);
      await assert.rejects(db.insert(savedEventsTable).values({ institutionId: peer.institutionId, memberId: peer.id, eventId: foreignEvent.id }));
      await assert.rejects(setEventSaved(peer, foreignEvent.id, true), hasStatus(404));
    });
    await t.test("withdrawn approval hides saved events, reapproval restores them, and removal remains possible", async () => {
      current = await reviseEvent(organiser, current.id, draft, current.version);
      assert.deepEqual(await savedEvents(peer), []);
      await assert.rejects(findEvent(peer, current.id), hasStatus(404));
      await assert.rejects(setEventSaved(peer, current.id, true), hasStatus(409));
      current = await decideEvent(admin, current.id, { decision: "approved", feedback: "", expectedVersion: current.version });
      assert.equal((await savedEvents(peer))[0]?.isSaved, true);
      current = await reviseEvent(organiser, current.id, draft, current.version);
      assert.deepEqual(await setEventSaved(peer, current.id, false), { eventId: current.id, isSaved: false });
      await setEventSaved(peer, current.id, false);
      current = await decideEvent(admin, current.id, { decision: "approved", feedback: "", expectedVersion: current.version });
      assert.deepEqual(await savedEvents(peer), []);
      assert.equal((await discoverEvents(peer))[0]?.isSaved, false);
    });
  } finally {
    if (tenantIds.length) {
      await db.delete(eventsTable).where(inArray(eventsTable.institutionId, tenantIds));
      await db.delete(membersTable).where(inArray(membersTable.institutionId, tenantIds));
      await clearFixtureVenues(tenantIds);
      await db.delete(institutionsTable).where(inArray(institutionsTable.id, tenantIds));
    }
    await pool.end();
  }
});
