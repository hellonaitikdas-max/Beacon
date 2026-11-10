import { randomBytes } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, count, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { db, institutionsTable, membersTable, inviteCodesTable } from "@workspace/db";
import { GetWorkspaceResponse, ListInvitesResponse, CreateInviteBody, CreateInviteResponse, RevokeInviteParams, RevokeInviteResponse, ListMembersResponse, UpdateMemberRoleParams, UpdateMemberRoleBody, UpdateMemberRoleResponse, UpdateMyModeBody, UpdateMyModeResponse } from "@workspace/api-zod";
import { requireIdentity, requireMembership, requireAdmin, HttpError, memberJson, institutionJson, inviteJson } from "../lib/tenant";
import { GetMySkillsResponse, UpdateMySkillsBody, UpdateMySkillsResponse } from "@workspace/api-zod";

const router: IRouter = Router();
router.use(requireIdentity, requireMembership);

router.get("/workspace", async (req, res): Promise<void> => {
  const tenant = req.member.institutionId;
  const admin = req.member.role === "admin" || req.member.role === "faculty";
  const [[institution], [members], [organisers], [faculty], invites] = await Promise.all([
    db.select().from(institutionsTable).where(eq(institutionsTable.id, tenant)),
    db.select({ n: count() }).from(membersTable).where(eq(membersTable.institutionId, tenant)),
    db.select({ n: count() }).from(membersTable).where(and(eq(membersTable.institutionId, tenant), eq(membersTable.role, "organiser"))),
    db.select({ n: count() }).from(membersTable).where(and(eq(membersTable.institutionId, tenant), inArray(membersTable.role, ["faculty", "admin"]))),
    admin ? db.select({ n: count() }).from(inviteCodesTable).where(and(eq(inviteCodesTable.institutionId, tenant), eq(inviteCodesTable.isActive, true), gt(inviteCodesTable.maxUses, inviteCodesTable.usedCount))) : Promise.resolve(null),
  ]);
  res.json(GetWorkspaceResponse.parse({ institution: institutionJson(institution!), member: memberJson(req.member), memberCount: members!.n, organiserCount: organisers!.n, facultyCount: faculty!.n, activeInviteCount: invites ? invites[0]!.n : null }));
});

router.get("/me/skills", async (req, res): Promise<void> => {
  res.json(GetMySkillsResponse.parse({ skills: req.member.skills }));
});

router.put("/me/skills", async (req, res): Promise<void> => {
  const parsed = UpdateMySkillsBody.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "Skills must be 1000 characters or fewer.");
  const [updated] = await db.update(membersTable).set({ skills: parsed.data.skills.trim() }).where(and(
    eq(membersTable.id, req.member.id), eq(membersTable.institutionId, req.member.institutionId),
  )).returning({ skills: membersTable.skills });
  if (!updated) throw new HttpError(404, "Membership not found.");
  res.json(UpdateMySkillsResponse.parse(updated));
});

router.get("/invites", requireAdmin, async (req, res): Promise<void> => {
  const invites = await db.select().from(inviteCodesTable).where(eq(inviteCodesTable.institutionId, req.member.institutionId)).orderBy(desc(inviteCodesTable.createdAt));
  res.json(ListInvitesResponse.parse(invites.map(inviteJson)));
});

router.post("/invites", requireAdmin, async (req, res): Promise<void> => {
  const parsed = CreateInviteBody.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "Select a member or faculty role and a usage limit from 1 to 10,000.");
  const [invite] = await db.insert(inviteCodesTable).values({
    institutionId: req.member.institutionId,
    code: randomBytes(8).toString("hex").toUpperCase(),
    roleAssigned: parsed.data.roleAssigned,
    maxUses: parsed.data.maxUses,
  }).returning();
  res.status(201).json(CreateInviteResponse.parse(inviteJson(invite!)));
});

router.post("/invites/:id/revoke", requireAdmin, async (req, res): Promise<void> => {
  const params = RevokeInviteParams.safeParse(req.params);
  if (!params.success) throw new HttpError(400, "Invalid invite identifier.");
  const [invite] = await db.update(inviteCodesTable).set({ isActive: false }).where(and(eq(inviteCodesTable.id, params.data.id), eq(inviteCodesTable.institutionId, req.member.institutionId))).returning();
  if (!invite) throw new HttpError(404, "Invite code not found.");
  res.json(RevokeInviteResponse.parse(inviteJson(invite)));
});

router.get("/members", requireAdmin, async (req, res): Promise<void> => {
  const members = await db.select().from(membersTable).where(eq(membersTable.institutionId, req.member.institutionId)).orderBy(desc(membersTable.joinedAt));
  res.json(ListMembersResponse.parse(members.map(memberJson)));
});

router.patch("/members/:id/role", requireAdmin, async (req, res): Promise<void> => {
  const params = UpdateMemberRoleParams.safeParse(req.params);
  const parsed = UpdateMemberRoleBody.safeParse(req.body);
  if (!params.success || !parsed.success) throw new HttpError(400, "Choose a valid member and role.");
  if (params.data.id === req.member.id) throw new HttpError(400, "You cannot change your own administrative role.");
  const member = await db.transaction(async (tx) => {
    // Serialize role changes inside this institution, then recheck the actor.
    // Two administrators demoting each other must not leave a campus with no
    // administrator because both passed middleware using an older role.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('beacon-membership-roles'), ${req.member.institutionId})`);
    const [actor] = await tx.select().from(membersTable).where(and(eq(membersTable.id, req.member.id), eq(membersTable.institutionId, req.member.institutionId)));
    if (!actor || (actor.role !== "admin" && actor.role !== "faculty")) throw new HttpError(403, "Your administrative role has changed. Reload your workspace.");
    const [updated] = await tx.update(membersTable).set({ role: parsed.data.role }).where(and(eq(membersTable.id, params.data.id), eq(membersTable.institutionId, req.member.institutionId))).returning();
    return updated;
  });
  if (!member) throw new HttpError(404, "Member not found.");
  res.json(UpdateMemberRoleResponse.parse(memberJson(member)));
});

router.patch("/me/mode", async (req, res): Promise<void> => {
  const parsed = UpdateMyModeBody.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "Choose Member or Organiser mode.");
  if (req.member.role !== "member" && req.member.role !== "organiser") throw new HttpError(403, "Faculty and administrators retain their administrative role.");
  const [member] = await db.update(membersTable).set({ role: parsed.data.mode }).where(and(eq(membersTable.id, req.member.id), eq(membersTable.institutionId, req.member.institutionId), inArray(membersTable.role, ["member", "organiser"]))).returning();
  if (!member) throw new HttpError(409, "Your role has changed. Reload your workspace.");
  res.json(UpdateMyModeResponse.parse(memberJson(member)));
});
export default router;
