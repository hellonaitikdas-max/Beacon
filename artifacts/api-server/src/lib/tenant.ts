import { getAuth, clerkClient } from "@clerk/express";
import type { Request, Response, NextFunction } from "express";
import { db, membersTable, type Member, type Institution, type Invite } from "@workspace/db";
import { eq } from "drizzle-orm";

declare global {
  namespace Express {
    interface Request {
      authId: string;
      member: Member;
    }
  }
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function requireIdentity(req: Request, res: Response, next: NextFunction) {
  const id = getAuth(req).userId;
  if (!id) { res.status(401).json({ error: "Sign in to continue." }); return; }
  req.authId = id;
  res.setHeader("Cache-Control", "no-store");
  next();
}

// Identity is the only permitted global membership lookup. Every operational
// resource lookup below derives its tenant from this server-verified membership.
export async function requireMembership(req: Request, res: Response, next: NextFunction) {
  const [member] = await db.select().from(membersTable).where(eq(membersTable.authId, req.authId));
  if (!member) { res.status(403).json({ error: "Join or create an institution first." }); return; }
  req.member = member;
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.member.role !== "admin" && req.member.role !== "faculty") {
    res.status(403).json({ error: "Faculty or administrator access required." }); return;
  }
  next();
}

export async function verifiedEmail(authId: string) {
  const user = await clerkClient.users.getUser(authId);
  const email = user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId && e.verification?.status === "verified");
  if (!email) throw new HttpError(403, "Verify your email address before joining or creating an institution.");
  return email.emailAddress;
}

export function memberJson(m: Member) {
  return { id: m.id, institutionId: m.institutionId, name: m.name, email: m.email, role: m.role, joinedViaCode: m.joinedViaCodeId !== null, joinedAt: m.joinedAt.toISOString() };
}
export function institutionJson(i: Institution) {
  return { id: i.id, name: i.name, domain: i.domain, description: i.description, createdAt: i.createdAt.toISOString() };
}
export function inviteJson(i: Invite) {
  return { ...i, createdAt: i.createdAt.toISOString() };
}

export function cleanText(value: string, label: string) {
  const result = value.trim();
  if (result.length < 2) throw new HttpError(400, `${label} must contain at least two characters.`);
  return result;
}
