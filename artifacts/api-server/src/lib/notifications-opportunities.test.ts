import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import {
  db, pool, institutionsTable, membersTable, eventsTable, registrationsTable,
  savedEventsTable, teamsTable, notificationsTable, externalEventsTable, type Member,
} from "@workspace/db";
import type { EventInput } from "@workspace/api-zod";
import { decideEvent, findEvent } from "./events";
import { submitFixtureEvent as submitEvent, reviseFixtureEvent as reviseEvent, clearFixtureVenues } from "./managed-event-fixtures";
import { setEventSaved } from "./saved-events";
import { registerEvent } from "./registrations";
import { createRecruitmentTeam } from "./teams";
import { applyToTeam, reviewTeamApplication } from "./team-applications";
import { listNotifications, markAllNotificationsRead, setNotificationRead } from "./notifications";
import { personalizedOpportunities } from "./opportunities";
import { HttpError } from "./tenant";

const status = (code: number) => (error: unknown) => error instanceof HttpError && error.status === code;

test("Step 8: durable private alerts and genuine eligible local opportunities", async (t) => {
  const suffix = randomUUID();
  const tenants: number[] = [];
  const day = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const draft: EventInput = {
    title: "Campus opportunity", description: "A practical campus event for interested students.",
    category: "workshop", date: day, startTime: "10:00", endTime: "12:00",
    venue: "Auditorium", registrationDeadline: new Date(`${day}T09:00:00+05:30`),
    participationType: "individual", minTeamSize: null, maxTeamSize: null,
  };
  try {
    const campuses = await db.insert(institutionsTable).values([
      { name: `Alerts A ${suffix}`, domain: "alerts-a.example.invalid", createdBy: `alerts-a-${suffix}` },
      { name: `Alerts B ${suffix}`, domain: "alerts-b.example.invalid", createdBy: `alerts-b-${suffix}` },
    ]).returning();
    tenants.push(...campuses.map((campus) => campus.id));
    const member = async (name: string, role: Member["role"], tenant = tenants[0]!, skills = "") => {
      const [row] = await db.insert(membersTable).values({
        institutionId: tenant, authId: `alerts-${name}-${suffix}`, name, role, skills,
        email: `${name}@example.invalid`,
      }).returning();
      return row!;
    };
    const organiser = await member("organiser", "organiser");
    const faculty = await member("faculty", "faculty");
    const leader = await member("leader", "member");
    const applicant = await member("applicant", "member", tenants[0]!, "React, TypeScript, UI");
    const other = await member("other", "member");
    const newcomer = await member("newcomer", "member");
    const foreign = await member("foreign", "admin", tenants[1]!, "React");

    const approved = async (title: string, overrides: Partial<EventInput> = {}, owner = organiser, reviewer = faculty) => {
      const pending = await submitEvent(owner, { ...draft, title, ...overrides });
      return decideEvent(reviewer, pending.id, { decision: "approved", feedback: "", expectedVersion: pending.version });
    };
    const teamEvent = await approved("Team design workshop", {
      participationType: "team", minTeamSize: 2, maxTeamSize: 5,
    });
    const team = await createRecruitmentTeam(leader, {
      name: "Campus builders", description: "A React team", eventId: teamEvent.id, externalEvent: null,
      positions: [{ roleTitle: "React developer", skillsRequired: "TypeScript", spotsTotal: 2 }],
    });

    await t.test("event reviews alert the actual organiser, not reviewers or peers; retries do not duplicate", async () => {
      const own = await listNotifications(organiser);
      assert.equal(own.length, 1);
      assert.equal(own[0]!.kind, "event_status");
      assert.equal(own[0]!.href, `/workspace/events/${teamEvent.id}`);
      assert.equal((await listNotifications(faculty)).length, 0);
      assert.equal((await listNotifications(other)).length, 0);
      assert.equal((await listNotifications(foreign)).length, 0);
      await assert.rejects(decideEvent(faculty, teamEvent.id, {
        decision: "approved", feedback: "", expectedVersion: 1,
      }), status(409));
      assert.equal((await listNotifications(organiser)).length, 1);
    });

    await t.test("read/unread state persists and cannot be changed by another recipient or campus", async () => {
      const notification = (await listNotifications(organiser))[0]!;
      await assert.rejects(setNotificationRead(other, notification.id, true), status(404));
      await assert.rejects(setNotificationRead(foreign, notification.id, true), status(404));
      const read = await setNotificationRead(organiser, notification.id, true);
      assert.equal(read.isRead, true);
      assert.ok(read.readAt);
      assert.equal((await listNotifications(organiser))[0]!.isRead, true);
      assert.equal((await setNotificationRead(organiser, notification.id, true)).readAt, read.readAt);
      await setNotificationRead(organiser, notification.id, false);
      assert.equal((await listNotifications(organiser))[0]!.isRead, false);
      await assert.rejects(db.insert(notificationsTable).values({
        institutionId: organiser.institutionId, recipientId: foreign.id, kind: "event_status",
        sourceKey: "invalid-cross-campus", title: "Forbidden", body: "Must fail.", href: "/workspace",
      }));
    });

    await t.test("join requests alert only the leader and acceptance alerts only the applicant", async () => {
      const applied = await applyToTeam(applicant, team.id, { positionId: team.positions[0]!.id, message: "I know React." });
      const request = applied.applications[0]!;
      const inbox = await listNotifications(leader);
      assert.equal(inbox.length, 1);
      assert.equal(inbox[0]!.kind, "team_join_request");
      assert.equal(inbox[0]!.href, `/workspace/teams/${team.id}`);
      assert.equal((await listNotifications(applicant)).length, 0);
      await assert.rejects(applyToTeam(applicant, team.id, { positionId: team.positions[0]!.id, message: "" }), status(409));
      assert.equal((await listNotifications(leader)).length, 1);
      await reviewTeamApplication(leader, team.id, request.id, "accepted");
      const accepted = await listNotifications(applicant);
      assert.equal(accepted.length, 1);
      assert.equal(accepted[0]!.kind, "team_application_accepted");
      assert.equal(accepted[0]!.href, `/workspace/teams/${team.id}`);
      await assert.rejects(reviewTeamApplication(leader, team.id, request.id, "accepted"), status(409));
      assert.equal((await listNotifications(applicant)).length, 1);
      await markAllNotificationsRead(applicant);
      assert.equal((await listNotifications(applicant))[0]!.isRead, true);
      assert.equal((await listNotifications(leader))[0]!.isRead, false);
    });

    await t.test("a declined applicant can submit a genuinely new request and notify the leader again", async () => {
      const first = await applyToTeam(other, team.id, { positionId: team.positions[0]!.id, message: "First request" });
      const request = first.applications[0]!;
      await reviewTeamApplication(leader, team.id, request.id, "declined");
      assert.equal((await listNotifications(other)).length, 0);
      const count = (await listNotifications(leader)).length;
      await applyToTeam(other, team.id, { positionId: team.positions[0]!.id, message: "Revised application" });
      assert.equal((await listNotifications(leader)).length, count + 1);
    });

    await t.test("concurrent reviews create one alert, and all real review/resubmission status changes have deep links", async () => {
      let event = await submitEvent(organiser, { ...draft, title: "Review conflict fixture" });
      const count = (await listNotifications(organiser)).length;
      const results = await Promise.allSettled([
        decideEvent(faculty, event.id, { decision: "changes_requested", feedback: "Revise the venue.", expectedVersion: event.version }),
        decideEvent(faculty, event.id, { decision: "rejected", feedback: "Revise the venue.", expectedVersion: event.version }),
      ]);
      assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
      assert.equal((await listNotifications(organiser)).length, count + 1);
      event = await findEvent(organiser, event.id);
      event = await reviseEvent(organiser, event.id, { ...draft, title: "Resubmitted event" }, event.version);
      assert.equal(event.status, "pending");
      const latest = (await listNotifications(organiser))[0]!;
      assert.equal(latest.title, "Event pending review");
      assert.equal(latest.href, `/workspace/events/${event.id}`);
    });

    await t.test("suggestions match only own activity/skills and eligible same-campus opportunities", async () => {
      const source = await approved("Saved workshop source");
      await setEventSaved(applicant, source.id, true);
      const target = await approved("Relevant workshop");
      const skillTarget = await approved("React and UI seminar", { category: "seminar" });
      const closed = await approved("Closed React workshop");
      await db.update(eventsTable).set({ registrationDeadline: new Date(0) }).where(eq(eventsTable.id, closed.id));
      const pending = await submitEvent(organiser, { ...draft, title: "Pending React event" });
      const foreignEvent = await approved("Foreign React workshop", {}, foreign, foreign);
      const external = await createRecruitmentTeam(leader, {
        name: "Outside builders", description: "", eventId: null,
        externalEvent: { eventName: "External hackathon", eventDate: day, externalLink: "https://example.invalid/hackathon", description: "An external hackathon fixture.", location: "Convention centre" },
        positions: [{ roleTitle: "React developer", skillsRequired: "TypeScript", spotsTotal: 1 }],
      });
      const foreignExternal = await createRecruitmentTeam(foreign, {
        name: "Foreign builders", description: "", eventId: null,
        externalEvent: { eventName: "Foreign hackathon", eventDate: day, externalLink: "https://example.invalid/foreign", description: "Another campus fixture.", location: "Other centre" },
        positions: [{ roleTitle: "React developer", skillsRequired: "", spotsTotal: 1 }],
      });
      const freshTeam = await createRecruitmentTeam(organiser, {
        name: "Open campus team", description: "", eventId: teamEvent.id, externalEvent: null,
        positions: [{ roleTitle: "React developer", skillsRequired: "TypeScript", spotsTotal: 1 }],
      });
      const list = await personalizedOpportunities(applicant);
      assert.ok(list.some((row) => row.href === `/workspace/events/${target.id}` && row.reason.includes("categories")));
      assert.ok(list.some((row) => row.href === `/workspace/events/${skillTarget.id}` && row.reason.includes("skills")));
      assert.ok(list.some((row) => row.href === `/workspace/teams/${freshTeam.id}` && row.kind === "open_team_role"));
      assert.ok(list.some((row) => row.href === `/workspace/teams/${external.id}` && row.kind === "external_hackathon"));
      for (const id of [source.id, closed.id, pending.id, foreignEvent.id]) {
        assert.equal(list.some((row) => row.href === `/workspace/events/${id}`), false);
      }
      assert.equal(list.some((row) => row.href === `/workspace/teams/${team.id}`), false, "Already accepted applicant is not recommended their own team");
      assert.equal(list.some((row) => row.href === `/workspace/teams/${foreignExternal.id}`), false);
      assert.deepEqual(await personalizedOpportunities(newcomer), [], "No invented personalization for a new member");
      await applyToTeam(applicant, freshTeam.id, { positionId: freshTeam.positions[0]!.id, message: "" });
      assert.equal((await personalizedOpportunities(applicant)).some((row) => row.href === `/workspace/teams/${freshTeam.id}`), false);
      const extApplication = await applyToTeam(other, external.id, { positionId: external.positions[0]!.id, message: "" });
      await reviewTeamApplication(leader, external.id, extApplication.applications[0]!.id, "accepted");
      assert.equal((await personalizedOpportunities(applicant)).some((row) => row.href === `/workspace/teams/${external.id}`), false, "Full roles are not suggested");
      await reviseEvent(organiser, target.id, { ...draft, title: "Withdrawn from approval" }, target.version);
      assert.equal((await personalizedOpportunities(applicant)).some((row) => row.href === `/workspace/events/${target.id}`), false);
    });

    await t.test("past registrations personalize results, but withdrawn sources no longer influence them", async () => {
      let source = await approved("Sports registration source", { category: "sports" });
      await registerEvent(newcomer, source.id, { teamId: null, expectedVersion: source.version });
      const target = await approved("Sports opportunity", { category: "sports" });
      assert.ok((await personalizedOpportunities(newcomer)).some((row) => row.href === `/workspace/events/${target.id}`));
      assert.equal((await personalizedOpportunities(newcomer)).some((row) => row.href === `/workspace/events/${source.id}`), false, "Already registered events are not suggested");
      source = await reviseEvent(organiser, source.id, { ...draft, title: source.title, category: "sports" }, source.version);
      assert.equal((await personalizedOpportunities(newcomer)).some((row) => row.href === `/workspace/events/${target.id}`), false);
      await decideEvent(faculty, source.id, { decision: "approved", feedback: "", expectedVersion: source.version });
      await db.update(eventsTable).set({ date: "2020-01-01", registrationDeadline: new Date(0) }).where(eq(eventsTable.id, source.id));
      assert.ok((await personalizedOpportunities(newcomer)).some((row) => row.href === `/workspace/events/${target.id}`));
      assert.equal((await personalizedOpportunities(newcomer)).some((row) => row.href === `/workspace/events/${source.id}`), false);
    });

    await t.test("external hackathons also match own saved categories, but expired listings and withdrawn sources are excluded", async () => {
      const source = await approved("Hackathon category source", { category: "hackathon" });
      await setEventSaved(other, source.id, true);
      const external = await createRecruitmentTeam(leader, {
        name: "Category match team", description: "", eventId: null,
        externalEvent: { eventName: "Campus-linked Hackathon", eventDate: day, externalLink: "https://example.invalid/category-hackathon", description: "An external hackathon fixture.", location: "Convention centre" },
        positions: [{ roleTitle: "Team contributor", skillsRequired: "", spotsTotal: 1 }],
      });
      const href = `/workspace/teams/${external.id}`;
      assert.ok((await personalizedOpportunities(other)).some((row) => row.href === href && row.reason.includes("categories")));
      const revised = await reviseEvent(organiser, source.id, { ...draft, title: source.title, category: "hackathon" }, source.version);
      assert.equal((await personalizedOpportunities(other)).some((row) => row.href === href), false);
      await decideEvent(faculty, source.id, { decision: "approved", feedback: "", expectedVersion: revised.version });
      await db.update(externalEventsTable).set({ eventDate: "2020-01-01" }).where(eq(externalEventsTable.postedByTeamId, external.id));
      assert.equal((await personalizedOpportunities(other)).some((row) => row.href === href), false);
    });
  } finally {
    if (tenants.length) {
      await db.delete(registrationsTable).where(inArray(registrationsTable.institutionId, tenants));
      await db.delete(savedEventsTable).where(inArray(savedEventsTable.institutionId, tenants));
      await db.delete(teamsTable).where(inArray(teamsTable.institutionId, tenants));
      await db.delete(eventsTable).where(inArray(eventsTable.institutionId, tenants));
      await db.delete(membersTable).where(inArray(membersTable.institutionId, tenants));
      await clearFixtureVenues(tenants);
      await db.delete(institutionsTable).where(inArray(institutionsTable.id, tenants));
    }
    await pool.end();
  }
});
