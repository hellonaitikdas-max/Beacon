import { Router, type IRouter } from "express";
import { and, eq, gt, sql } from "drizzle-orm";
import { rateLimit } from "express-rate-limit";
import { db, institutionsTable, membersTable, inviteCodesTable } from "@workspace/db";
import { GetMeResponse, CreateInstitutionBody, CreateInstitutionResponse, JoinInstitutionBody, JoinInstitutionResponse, ValidateInviteBody, ValidateInviteResponse } from "@workspace/api-zod";
import { requireIdentity, verifiedEmail, HttpError, memberJson, institutionJson, cleanText } from "../lib/tenant";
import { addVenueNames } from "../lib/venues";

const router: IRouter = Router();
const codeLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false, message: { error: "Too many code attempts. Try again in 15 minutes." } });
const onboardingLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false, message: { error: "Too many onboarding attempts. Try again later." } });

const activeCode = (code: string) => and(eq(inviteCodesTable.code, code.trim().toUpperCase()), eq(inviteCodesTable.isActive, true), gt(inviteCodesTable.maxUses, inviteCodesTable.usedCount));

router.post("/invite-validation", codeLimit, async (req, res): Promise<void> => {
  const parsed = ValidateInviteBody.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "Enter a valid institution join code.");
  const [result] = await db.select({ name: institutionsTable.name, role: inviteCodesTable.roleAssigned })
    .from(inviteCodesTable).innerJoin(institutionsTable, eq(institutionsTable.id, inviteCodesTable.institutionId))
    .where(activeCode(parsed.data.code));
  if (!result) throw new HttpError(400, "This join code is invalid, revoked, or fully used. Ask your institution for a new code.");
  res.setHeader("Cache-Control", "no-store");
  res.json(ValidateInviteResponse.parse({ institutionName: result.name, roleAssigned: result.role }));
});

router.get("/me", requireIdentity, async (req, res): Promise<void> => {
  const [member] = await db.select().from(membersTable).where(eq(membersTable.authId, req.authId));
  if (!member) { res.json(GetMeResponse.parse({ member: null, institution: null })); return; }
  const [institution] = await db.select().from(institutionsTable).where(eq(institutionsTable.id, member.institutionId));
  res.json(GetMeResponse.parse({ member: memberJson(member), institution: institutionJson(institution!) }));
});

router.post("/institutions", requireIdentity, onboardingLimit, async (req, res): Promise<void> => {
  const parsed = CreateInstitutionBody.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "Check the institution name, domain and your name.");
  if (!parsed.data.venues?.length) throw new HttpError(400, "Add at least one campus venue before creating your institution.");
  const name = cleanText(parsed.data.name, "Institution name");
  const memberName = cleanText(parsed.data.memberName, "Your name");
  const domain = parsed.data.domain.trim().toLowerCase();
  if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) throw new HttpError(400, "Enter a domain such as college.edu, without https:// or a path.");
  const email = await verifiedEmail(req.authId);
  const account = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${req.authId}))`);
    const [existing] = await tx.select({ id: membersTable.id }).from(membersTable).where(eq(membersTable.authId, req.authId));
    if (existing) throw new HttpError(409, "Your account already belongs to an institution.");
    const [institution] = await tx.insert(institutionsTable).values({ name, domain, description: parsed.data.description.trim(), createdBy: req.authId }).returning();
    await addVenueNames(tx, institution!.id, parsed.data.venues!);
    const [member] = await tx.insert(membersTable).values({ institutionId: institution!.id, authId: req.authId, name: memberName, email, role: "admin" }).returning();
    return { member: memberJson(member!), institution: institutionJson(institution!) };
  });
  res.status(201).json(CreateInstitutionResponse.parse(account));
});

router.post("/join", codeLimit, requireIdentity, async (req, res): Promise<void> => {
  const parsed = JoinInstitutionBody.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "Enter your name and a valid join code.");
  const name = cleanText(parsed.data.memberName, "Your name");
  const email = await verifiedEmail(req.authId);
  const account = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${req.authId}))`);
    const [existing] = await tx.select({ id: membersTable.id }).from(membersTable).where(eq(membersTable.authId, req.authId));
    if (existing) throw new HttpError(409, "Your account already belongs to an institution.");
    // An atomic conditional UPDATE prevents overuse, including simultaneous joins
    // and joins racing with revocation. Failed membership creation rolls this back.
    const [invite] = await tx.update(inviteCodesTable).set({ usedCount: sql`${inviteCodesTable.usedCount} + 1` }).where(activeCode(parsed.data.code)).returning();
    if (!invite) throw new HttpError(400, "This join code is invalid, revoked, or fully used.");
    const [institution] = await tx.select().from(institutionsTable).where(eq(institutionsTable.id, invite.institutionId));
    const [member] = await tx.insert(membersTable).values({ institutionId: invite.institutionId, authId: req.authId, name, email, role: invite.roleAssigned, joinedViaCodeId: invite.id }).returning();
    return { member: memberJson(member!), institution: institutionJson(institution!) };
  });
  res.status(201).json(JoinInstitutionResponse.parse(account));
});
export default router;
