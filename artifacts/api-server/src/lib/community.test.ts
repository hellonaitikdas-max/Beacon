import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { db, pool, institutionsTable, membersTable, chatMessagesTable, campusGroupsTable, type Member } from "@workspace/db";
import { ListChatMessagesResponse, SubmitCampusGroupResponse, ListCampusGroupsResponse } from "@workspace/api-zod";
import { listChat, postChat, deleteChat, listGroups, submitGroup, reviewGroup, deleteGroup, groupLink, normalizeWhatsAppLink } from "./community";
import { HttpError } from "./tenant";

const status = (code: number) => (e: unknown) => e instanceof HttpError && e.status === code;
test("community persists campus chat and verified groups while isolating tenants and roles", async (t) => {
  const token = randomUUID(), campuses: number[] = [];
  try {
    const rows = await db.insert(institutionsTable).values(["A", "B"].map((name) => ({
      name: `Community ${name} ${token}`, domain: `${name.toLowerCase()}.example.invalid`, createdBy: `${name}-${token}`,
    }))).returning();
    campuses.push(...rows.map((c) => c.id));
    const member = async (tag: string, role: Member["role"], campus = 0) => {
      const [m] = await db.insert(membersTable).values({
        institutionId: campuses[campus]!, authId: `${tag}-${token}`, name: tag, email: `${tag}@example.invalid`, role,
      }).returning();
      return m!;
    };
    const student = await member("Student", "member"), peer = await member("Peer", "member");
    const organiser = await member("Organiser", "organiser"), faculty = await member("Faculty", "faculty");
    const admin = await member("Admin", "admin"), outsider = await member("OtherAdmin", "admin", 1);
    const input = { name: "Robotics Society", category: "club" as const, description: "Campus engineering", inviteUrl: "https://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV?mode=ac_t" };
    const message = await postChat(student, "  Is the lab open?  ");
    await t.test("chat persists, trims, validates and reveals no foreign messages", async () => {
      assert.equal((await listChat(peer))[0]!.body, "Is the lab open?");
      assert.equal((await listChat(outsider)).length, 0);
      ListChatMessagesResponse.parse(await listChat(faculty));
      await assert.rejects(postChat(student, " \n "), status(400));
      await assert.rejects(postChat(student, "x".repeat(2001)), status(400));
      await assert.rejects(deleteChat(outsider, message.id), status(404));
      for (const actor of [student, organiser]) await assert.rejects(deleteChat(actor, message.id), status(403));
      await assert.rejects(db.insert(chatMessagesTable).values({ institutionId: student.institutionId, authorId: outsider.id, body: "Cross-campus" }));
      await deleteChat(faculty, message.id);
      assert.equal((await listChat(peer)).length, 0);
      const another = await postChat(admin, "Campus announcement");
      await deleteChat(admin, another.id);
    });
    await t.test("older chat history is accessible and fresh reads honor moderation", async () => {
      await db.insert(chatMessagesTable).values(Array.from({ length: 105 }, (_, i) => ({
        institutionId: student.institutionId, authorId: student.id, body: `History ${i}`,
      })));
      const newest = await listChat(student);
      assert.equal(newest.length, 100);
      assert.ok(newest[0]!.id > newest[99]!.id);
      const older = await listChat(peer, newest[99]!.id);
      assert.equal(older.length, 5);
      await deleteChat(admin, older[0]!.id);
      assert.equal((await listChat(peer, newest[99]!.id)).length, 4);
    });
    const group = await submitGroup(student, input);
    await t.test("all roles submit pending; only submitter and moderators inspect unapproved links", async () => {
      assert.equal(group.status, "pending");
      const publicShape = SubmitCampusGroupResponse.parse(group);
      assert.ok(!("inviteUrl" in publicShape));
      assert.ok(!("institutionId" in publicShape));
      assert.equal((await listGroups(peer, "directory")).length, 0);
      assert.equal((await listGroups(student, "mine")).length, 1);
      assert.equal((await listGroups(peer, "mine")).length, 0);
      for (const actor of [peer, organiser]) {
        await assert.rejects(groupLink(actor, group.id), status(404));
        await assert.rejects(listGroups(actor, "review"), status(403));
        await assert.rejects(reviewGroup(actor, group.id, "approved"), status(403));
        await assert.rejects(deleteGroup(actor, group.id), status(403));
      }
      assert.equal((await groupLink(student, group.id)).url, "https://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV");
      assert.equal((await groupLink(faculty, group.id)).url, (await groupLink(student, group.id)).url);
      for (const actor of [organiser, faculty, admin]) {
        const own = await submitGroup(actor, { ...input, name: `${actor.name} group` });
        assert.equal(own.status, "pending");
      }
    });
    await t.test("foreign campus cannot search, review, remove or retrieve links", async () => {
      for (const scope of ["directory", "mine", "review"] as const) assert.equal((await listGroups(outsider, scope, "Robotics")).length, 0);
      await assert.rejects(groupLink(outsider, group.id), status(404));
      await assert.rejects(reviewGroup(outsider, group.id, "approved"), status(404));
      await assert.rejects(deleteGroup(outsider, group.id), status(404));
      await assert.rejects(db.insert(campusGroupsTable).values({
        institutionId: student.institutionId, submittedBy: outsider.id, ...input, inviteUrl: normalizeWhatsAppLink(input.inviteUrl),
      }));
    });
    await t.test("verification is atomic, searchable, and revocable", async () => {
      const decisions = await Promise.allSettled([reviewGroup(faculty, group.id, "approved"), reviewGroup(admin, group.id, "rejected")]);
      assert.equal(decisions.filter((r) => r.status === "fulfilled").length, 1);
      const failure = decisions.find((r) => r.status === "rejected") as PromiseRejectedResult;
      assert.ok(status(409)(failure.reason));
      const winner = decisions.find((r) => r.status === "fulfilled") as PromiseFulfilledResult<{ status: string }>;
      if (winner.value.status === "rejected") {
        assert.equal((await listGroups(peer, "directory", "Robotics")).length, 0);
        await assert.rejects(groupLink(peer, group.id), status(404));
      }
      const verified = await submitGroup(student, { ...input, name: "Official Robotics" });
      await reviewGroup(faculty, verified.id, "approved");
      for (const query of ["robotics", "engineering", "club"]) {
        const result = ListCampusGroupsResponse.parse(await listGroups(peer, "directory", query));
        assert.ok(result.some((g) => g.id === verified.id));
        assert.ok(result.every((g) => !("inviteUrl" in g)));
      }
      assert.equal((await listGroups(peer, "directory", "%")).length, 0);
      assert.equal((await groupLink(peer, verified.id)).url, normalizeWhatsAppLink(input.inviteUrl));
      await deleteGroup(admin, verified.id);
      await assert.rejects(groupLink(peer, verified.id), status(404));
      assert.ok(!(await listGroups(peer, "directory")).some((g) => g.id === verified.id));
    });
    await t.test("rejects unsafe or non-group links and blank names", async () => {
      for (const url of ["javascript:alert(1)", "http://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV",
        "https://chat.whatsapp.com.evil.test/ABCDEFGHIJKLMNOPQRSTUV", "https://evil@chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV",
        "https://chat.whatsapp.com/short", "https://wa.me/12345", "https://chat.whatsapp.com:444/ABCDEFGHIJKLMNOPQRSTUV"]) {
        assert.throws(() => normalizeWhatsAppLink(url), status(400));
      }
      await assert.rejects(submitGroup(student, { ...input, name: "  " }), status(400));
    });
  } finally {
    if (campuses.length) {
      await db.delete(chatMessagesTable).where(inArray(chatMessagesTable.institutionId, campuses));
      await db.delete(campusGroupsTable).where(inArray(campusGroupsTable.institutionId, campuses));
      await db.delete(membersTable).where(inArray(membersTable.institutionId, campuses));
      await db.delete(institutionsTable).where(inArray(institutionsTable.id, campuses));
    }
    await pool.end();
  }
});
