import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import {
  db, pool, institutionsTable, membersTable, inviteCodesTable, eventsTable, teamsTable, registrationsTable,
  travelRoutesTable, travelTeamLinksTable, notificationsTable, type Member,
} from "@workspace/db";
import { GetTravelRouteResponse, CreateTravelRouteBody, RequestTravelLinkResponse } from "@workspace/api-zod";
import { createTravelRoute, updateTravelRoute, deleteTravelRoute, setTravelTeam, requestTravelLink } from "./travel-writes";
import { getTravelRoute, listTravelRoutes } from "./travel-reads";
import { travelOptions } from "./travel-context";
import { externalTravelKey, normalizeDestination, validateTravelDraft } from "./travel-utils";
import { createRecruitmentTeam, updateRecruitmentTeam, deleteRecruitmentTeam } from "./teams";
import { decideEvent } from "./events";
import { submitFixtureEvent as submitEvent, reviseFixtureEvent as reviseEvent, clearFixtureVenues } from "./managed-event-fixtures";
import { registerEvent, myRegistrations } from "./registrations";
import { HttpError } from "./tenant";

const status = (code: number) => (e: unknown) => e instanceof HttpError && e.status === code;

test("Verified travel: code admission, tenant privacy, route matching, ownership and shared teams", async (t) => {
  const token = randomUUID(), campuses: number[] = [];
  try {
    const inserted = await db.insert(institutionsTable).values([
      { name: `Travel A ${token}`, domain: "a.example.invalid", createdBy: `a-${token}` },
      { name: `Travel B ${token}`, domain: "b.example.invalid", createdBy: `b-${token}` },
    ]).returning();
    campuses.push(...inserted.map((c) => c.id));
    const codes = await db.insert(inviteCodesTable).values(campuses.map((institutionId) => ({
      institutionId, code: `TRAVEL-${institutionId}-${token}`, roleAssigned: "member" as const, maxUses: 10,
    }))).returning();
    const member = async (tag: string, role: Member["role"] = "member", campus = 0, viaCode = true) => {
      const [actor] = await db.insert(membersTable).values({
        institutionId: campuses[campus]!, authId: `${tag}-${token}`, name: `Test ${tag}`, email: `${tag}@example.invalid`,
        role, joinedViaCodeId: viaCode ? codes[campus]!.id : null,
      }).returning();
      return actor!;
    };
    const owner = await member("owner"), peer = await member("peer"), leader2 = await member("leader2");
    const founder = await member("founder", "admin", 0, false), faculty = await member("faculty", "faculty");
    const foreign = await member("foreign", "admin", 1), organiser = await member("organiser", "organiser");
    const date = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    const nextDate = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
    const trip = { origin: "Campus gate", destination: "New Delhi", travelDate: date, travelTime: "10:00",
      type: "ride_offered" as const, seatsAvailable: 4, budgetInr: 299.95, eventKey: null };
    const eventDraft = {
      title: "Travel test event", description: "Shared travel coordination regression event", category: "hackathon" as const,
      date, startTime: "16:00", endTime: "18:00", venue: "Event hall",
      registrationDeadline: new Date(`${date}T14:00:00+05:30`), participationType: "team" as const, minTeamSize: 1, maxTeamSize: 4,
    };
    const approve = (e: { id: number; version: number }) => decideEvent(faculty, e.id, { decision: "approved", feedback: "", expectedVersion: e.version });
    const newEvent = async () => approve(await submitEvent(organiser, eventDraft));
    const teamFor = (actor: Member, eventId: number) => createRecruitmentTeam(actor, {
      name: "Travel team", description: "", eventId, externalEvent: null, positions: [],
    });
    let route = await createTravelRoute(owner, trip);

    await t.test("founding admins can use travel but cannot manage another member's route; invite revocation preserves admission", async () => {
      await travelOptions(founder);
      assert.equal((await getTravelRoute(founder, route.id)).id, route.id);
      const ownRoute = await createTravelRoute(founder, trip);
      await deleteTravelRoute(founder, ownRoute.id, ownRoute.version);
      const denied = [
        () => updateTravelRoute(founder, route.id, trip, route.version),
        () => deleteTravelRoute(founder, route.id, route.version),
      ];
      for (const call of denied) await assert.rejects(call(), status(403));
      await db.update(inviteCodesTable).set({ isActive: false, usedCount: 10 }).where(eq(inviteCodesTable.id, codes[0]!.id));
      assert.equal((await getTravelRoute(owner, route.id)).id, route.id);
      assert.equal((await listTravelRoutes(faculty)).length, 1);
      // The service verifies current stored admission, not the supplied object's flag.
      assert.equal((await listTravelRoutes({ ...owner, joinedViaCodeId: null })).length, 1);
    });
    await t.test("all route identifiers are tenant scoped and only the creator may edit or delete", async () => {
      assert.equal((await listTravelRoutes(foreign)).length, 0);
      await assert.rejects(getTravelRoute(foreign, route.id), status(404));
      await assert.rejects(updateTravelRoute(foreign, route.id, trip, route.version), status(404));
      await assert.rejects(deleteTravelRoute(foreign, route.id, route.version), status(404));
      await assert.rejects(updateTravelRoute(peer, route.id, trip, route.version), status(403));
      await assert.rejects(deleteTravelRoute(faculty, route.id, route.version), status(403));
      GetTravelRouteResponse.parse(await getTravelRoute(peer, route.id));
      await assert.rejects(db.insert(travelRoutesTable).values({
        institutionId: owner.institutionId, creatorId: foreign.id, origin: "Gate", destination: "Town", destinationKey: "town",
        travelDate: date, travelTime: "10:00", type: "ride_needed", seatsAvailable: 1, budgetPaise: 0,
      }));
    });
    await t.test("real dates, IST departures, whole seats and precise nonnegative INR amounts are validated", async () => {
      for (const invalid of [
        { travelDate: "2099-02-30" }, { travelDate: "2020-01-01" }, { travelTime: "24:00" },
        { seatsAvailable: 0 }, { seatsAvailable: 101 }, { seatsAvailable: 1.5 },
        { budgetInr: -1 }, { budgetInr: 1000000.01 }, { budgetInr: 1.001 }, { budgetInr: Infinity }, { origin: " " },
      ]) assert.throws(() => validateTravelDraft({ ...trip, ...invalid }), status(400));
      assert.equal(validateTravelDraft({ ...trip, budgetInr: 29.9 }).budgetPaise, 2990);
      assert.equal(validateTravelDraft({ ...trip, budgetInr: 0, seatsAvailable: 100 }).budgetPaise, 0);
      assert.equal(CreateTravelRouteBody.safeParse({ ...trip, seatsAvailable: 1.5 }).success, false);
      const departure = Date.parse(`${date}T10:00:00+05:30`);
      assert.throws(() => validateTravelDraft(trip, departure), status(400));
      assert.equal(validateTravelDraft(trip, departure - 1).travelTime, "10:00");
      await assert.rejects(createTravelRoute(owner, { ...trip, eventKey: "external:2099-02-30:https://example.org/" }), status(400));
      await assert.rejects(createTravelRoute(owner, { ...trip, eventKey: "internal:99999999999999999" }), status(400));
      const [stored] = await db.select().from(travelRoutesTable).where(eq(travelRoutesTable.id, route.id));
      assert.equal(stored!.budgetPaise, 29995);
    });
    await t.test("matching normalizes destination and includes both exact two-hour boundaries, not other dates or campuses", async () => {
      assert.equal(normalizeDestination("  Ｎｅｗ   Delhi  "), "new delhi");
      const early = await createTravelRoute(peer, { ...trip, destination: " new   DELHI ", travelTime: "08:00", type: "ride_needed" });
      const late = await createTravelRoute(peer, { ...trip, travelTime: "12:00" });
      await createTravelRoute(peer, { ...trip, travelTime: "07:59" });
      await createTravelRoute(peer, { ...trip, travelTime: "12:01" });
      await createTravelRoute(peer, { ...trip, travelDate: nextDate });
      await createTravelRoute(peer, { ...trip, destination: "Delhi" });
      await createTravelRoute(foreign, trip);
      route = await getTravelRoute(owner, route.id);
      assert.deepEqual(route.matches.map((m) => m.id).sort((a, b) => a - b), [early.id, late.id].sort((a, b) => a - b));
      assert.ok(route.matches.every((m) => Math.abs(m.timeDifferenceMinutes) === 120));
      assert.equal(route.matches.find((m) => m.id === early.id)?.timeDifferenceMinutes, -120);
      assert.equal(route.matches.find((m) => m.id === late.id)?.timeDifferenceMinutes, 120);
      assert.ok((await getTravelRoute(peer, early.id)).matches.some((m) => m.id === route.id));
      const firstId = Math.min(route.id, early.id), secondId = Math.max(route.id, early.id);
      const matchNotices = await db.select().from(notificationsTable).where(and(
        eq(notificationsTable.institutionId, owner.institutionId),
        eq(notificationsTable.sourceKey, `travel:match:${firstId}:${secondId}`),
      ));
      assert.equal(matchNotices.length, 2);
      assert.ok(matchNotices.find((n) => n.recipientId === owner.id)?.body.includes(peer.email));
      assert.ok(matchNotices.find((n) => n.recipientId === peer.id)?.body.includes(owner.email));
      assert.deepEqual(route.matches.find((m) => m.id === early.id)?.creatorId, peer.id);
      const request = await requestTravelLink(owner, route.id, early.id);
      assert.deepEqual(RequestTravelLinkResponse.parse(request), { sent: true });
      assert.deepEqual(await requestTravelLink(owner, route.id, early.id), { sent: false });
      await assert.rejects(requestTravelLink(peer, route.id, early.id), status(403));
      const [requestNotice] = await db.select().from(notificationsTable).where(and(
        eq(notificationsTable.institutionId, owner.institutionId),
        eq(notificationsTable.recipientId, peer.id),
        eq(notificationsTable.sourceKey, `travel:link-request:${route.id}:${early.id}`),
      ));
      assert.ok(requestNotice);
      assert.ok(requestNotice.body.includes(owner.email));
      assert.equal(requestNotice.href, `/workspace/travel/${route.id}`);
      const midnight = await createTravelRoute(peer, { ...trip, travelTime: "00:30", destination: "Airport" });
      await createTravelRoute(peer, { ...trip, travelTime: "23:30", destination: "Airport" });
      const nearby = await createTravelRoute(peer, { ...trip, travelTime: "02:30", destination: "Airport" });
      await createTravelRoute(peer, { ...trip, travelTime: "00:30", travelDate: nextDate, destination: "Airport" });
      assert.deepEqual((await getTravelRoute(peer, midnight.id)).matches.map((m) => m.id), [nearby.id]);
    });
    await t.test("editing and deletion use optimistic versions, update matches and preserve drafts on stale requests", async () => {
      const changes = await Promise.allSettled([
        updateTravelRoute(owner, route.id, { ...trip, destination: "Airport" }, route.version),
        updateTravelRoute(owner, route.id, { ...trip, destination: "Mumbai" }, route.version),
      ]);
      assert.equal(changes.filter((r) => r.status === "fulfilled").length, 1);
      assert.equal(changes.filter((r) => r.status === "rejected" && status(409)(r.reason)).length, 1);
      await assert.rejects(deleteTravelRoute(owner, route.id, route.version), status(409));
      route = await getTravelRoute(owner, route.id);
      assert.equal(route.matches.length, 0);
      assert.equal((await getTravelRoute(peer, route.id)).destination, route.destination);
    });
    let event = await newEvent();
    const ownTeam = await teamFor(owner, event.id), secondTeam = await teamFor(leader2, event.id);
    const wrongEvent = await newEvent(), wrongTeam = await teamFor(peer, wrongEvent.id);
    let shared = await createTravelRoute(owner, { ...trip, eventKey: `internal:${event.id}` });
    await t.test("multiple leaders link only their own same-event teams, idempotently without booking seats or enrolling peers", async () => {
      await assert.rejects(setTravelTeam(peer, shared.id, ownTeam.id, true), status(403));
      await assert.rejects(setTravelTeam(foreign, shared.id, ownTeam.id, true), status(404));
      await assert.rejects(setTravelTeam(peer, shared.id, wrongTeam.id, true), status(400));
      await assert.rejects(createTravelRoute(foreign, { ...trip, eventKey: `internal:${event.id}` }), status(409));
      await Promise.all([setTravelTeam(owner, shared.id, ownTeam.id, true), setTravelTeam(owner, shared.id, ownTeam.id, true)]);
      shared = await setTravelTeam(leader2, shared.id, secondTeam.id, true);
      assert.equal(shared.linkedTeams.length, 2);
      assert.equal(shared.seatsAvailable, 4);
      assert.equal(shared.version, 3);
      assert.equal((await myRegistrations(owner)).length, 0);
      assert.equal((await myRegistrations(leader2)).length, 0);
      await assert.rejects(updateTravelRoute(owner, shared.id, { ...trip, eventKey: null }, shared.version), status(409));
      await assert.rejects(setTravelTeam(owner, shared.id, secondTeam.id, false), status(403));
      await assert.rejects(db.insert(travelTeamLinksTable).values({ institutionId: foreign.institutionId, routeId: shared.id, teamId: ownTeam.id }));
    });
    await t.test("route event edits and new team links serialize; no linked team can end up on a different event", async () => {
      const raceRoute = await createTravelRoute(owner, { ...trip, eventKey: `internal:${event.id}` });
      const attempts = await Promise.allSettled([
        updateTravelRoute(owner, raceRoute.id, { ...trip, eventKey: null }, raceRoute.version),
        setTravelTeam(owner, raceRoute.id, ownTeam.id, true),
      ]);
      assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
      for (const r of attempts) if (r.status === "rejected") assert.ok(status(400)(r.reason) || status(409)(r.reason));
      const after = await getTravelRoute(owner, raceRoute.id);
      assert.ok(after.event !== null || after.linkedTeams.length === 0);
      await deleteTravelRoute(owner, after.id, after.version);
    });
    await t.test("withdrawn internal event metadata is hidden and new links fail, but leaders can always unlink", async () => {
      event = await reviseEvent(organiser, event.id, eventDraft, event.version);
      const visible = await getTravelRoute(peer, shared.id);
      assert.equal(visible.eventAvailable, false);
      assert.equal(visible.event?.title, "Internal event unavailable");
      assert.equal(visible.event?.date, null);
      assert.equal(visible.linkedTeams.length, 0);
      assert.equal((await travelOptions(peer)).events.some((e) => e.eventId === event.id), false);
      await assert.rejects(setTravelTeam(owner, shared.id, ownTeam.id, true), status(409));
      await setTravelTeam(owner, shared.id, ownTeam.id, false);
      shared = await setTravelTeam(leader2, shared.id, secondTeam.id, false);
      assert.equal(shared.hasLinkedTeams, false);
      event = await approve(event);
    });
    await t.test("external teams share canonical URL/date identity and changing one team's event safely unlinks only that team", async () => {
      const externalInput = { name: "External travel team", description: "", eventId: null,
        externalEvent: { eventName: "Outside conference", eventDate: date, externalLink: "https://example.org/conference/?b=2&a=1#first", description: "An outside conference fixture.", location: "Conference centre" },
        positions: [{ roleTitle: "Developer", skillsRequired: "", spotsTotal: 1 }] };
      const first = await createRecruitmentTeam(owner, externalInput);
      const second = await createRecruitmentTeam(leader2, { ...externalInput,
        externalEvent: { ...externalInput.externalEvent, externalLink: "https://example.org/conference?a=1&b=2#second" } });
      const key = externalTravelKey(date, externalInput.externalEvent.externalLink);
      assert.equal(key, externalTravelKey(date, second.externalEvent!.externalLink));
      assert.equal((await travelOptions(peer)).events.filter((e) => e.key === key).length, 1);
      let external = await createTravelRoute(peer, { ...trip, eventKey: key });
      await setTravelTeam(owner, external.id, first.id, true);
      external = await setTravelTeam(leader2, external.id, second.id, true);
      assert.equal(external.linkedTeams.length, 2);
      await updateRecruitmentTeam(owner, first.id, { ...externalInput, externalEvent: {
        ...externalInput.externalEvent, eventDate: nextDate, externalLink: "https://example.org/conference/next-edition",
      } });
      external = await getTravelRoute(peer, external.id);
      assert.deepEqual(external.linkedTeams.map((team) => team.id), [second.id]);
      assert.equal(external.event?.key, key);
      await assert.rejects(setTravelTeam(owner, external.id, first.id, true), status(400));
      await deleteRecruitmentTeam(owner, first.id);
      assert.equal((await getTravelRoute(peer, external.id)).event?.key, key);
      await deleteRecruitmentTeam(leader2, second.id);
      external = await getTravelRoute(peer, external.id);
      assert.equal(external.hasLinkedTeams, false);
      assert.equal(external.eventAvailable, false);
      assert.equal(external.event?.title, "Outside conference");
      external = await updateTravelRoute(peer, external.id, { ...trip, eventKey: key, budgetInr: 0 }, external.version);
      assert.equal(external.budgetInr, 0);
    });
    await t.test("departure blocks new links; deleting a trip removes links without losing event registrations", async () => {
      shared = await setTravelTeam(owner, shared.id, ownTeam.id, true);
      await registerEvent(owner, event.id, { teamId: ownTeam.id, expectedVersion: event.version });
      await db.update(travelRoutesTable).set({ travelDate: "2020-01-01" }).where(eq(travelRoutesTable.id, shared.id));
      await assert.rejects(setTravelTeam(leader2, shared.id, secondTeam.id, true), status(409));
      shared = await setTravelTeam(owner, shared.id, ownTeam.id, false);
      await deleteTravelRoute(owner, shared.id, shared.version);
      await assert.rejects(getTravelRoute(peer, shared.id), status(404));
      assert.equal((await myRegistrations(owner)).length, 1);
      const remaining = await db.select().from(travelTeamLinksTable).where(and(
        eq(travelTeamLinksTable.routeId, shared.id), eq(travelTeamLinksTable.institutionId, owner.institutionId),
      ));
      assert.equal(remaining.length, 0);
    });
  } finally {
    if (campuses.length) {
      await db.delete(travelRoutesTable).where(inArray(travelRoutesTable.institutionId, campuses));
      await db.delete(registrationsTable).where(inArray(registrationsTable.institutionId, campuses));
      await db.delete(teamsTable).where(inArray(teamsTable.institutionId, campuses));
      await db.delete(eventsTable).where(inArray(eventsTable.institutionId, campuses));
      await db.delete(membersTable).where(inArray(membersTable.institutionId, campuses));
      await db.delete(inviteCodesTable).where(inArray(inviteCodesTable.institutionId, campuses));
      await clearFixtureVenues(campuses);
      await db.delete(institutionsTable).where(inArray(institutionsTable.id, campuses));
    }
    await pool.end();
  }
});
