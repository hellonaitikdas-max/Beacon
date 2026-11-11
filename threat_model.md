# Threat Model

## Project Overview

Beacon is a private, multi-tenant institutional community and opportunity platform. Each authenticated account belongs to exactly one institution (tenant). It is a pnpm monorepo:

- **Frontend:** `artifacts/beacon` — React + Vite SPA, cookie-based Clerk sessions (no bearer token getter is registered for the web app).
- **API server:** `artifacts/api-server/src` — Express, Drizzle ORM over PostgreSQL, served under `/api`.
- **Design/mockup sandbox:** `artifacts/mockup-sandbox` — development-only "Canvas" artifact (`/__mockup`); not part of the production attack surface.
- **Auth:** Replit-managed Clerk owns authentication, email verification, and browser sessions. The app stores only membership + roles in PostgreSQL; there is no local password storage.

Users: students, organisers, faculty, and admins within a single campus/institution. Roles: `member`, `organiser`, `faculty`, `admin`.

## Assets

- **Clerk sessions / identity** — session cookies authorize all authenticated API calls. Compromise = account takeover.
- **Member PII** — names and email addresses (exposed narrowly: event participants only to the owning organiser).
- **Tenant data** — events, registrations, teams, recruitment applications, travel routes, community chat, WhatsApp group invite links, directory sections, notifications. All partitioned by `institution_id`.
- **Authorization state** — member roles, invite codes (grant institution membership + role), event/group approval status.
- **Application secrets** — `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `DATABASE_URL` (server-side only).

## Trust Boundaries

- **Browser → API** — every request is untrusted. `requireIdentity` establishes the Clerk subject; `requireMembership` resolves the server-verified membership (the only global/tenant-free lookup). Client-supplied tenant IDs are never trusted.
- **API → PostgreSQL** — all access via Drizzle parameterized queries; `institution_id` is attached server-side from the verified membership.
- **Public / Authenticated** — only `GET /api/invite-validation` (rate-limited code lookup) and `/api/health` are reachable pre-membership. Everything operational requires identity + membership.
- **User / Faculty-Admin** — `requireAdmin` gates faculty+admin actions (moderation, invites, member role management); venue management and development samples are strictly `admin`-only. The acting role is re-checked inside role-mutation transactions under an advisory lock.
- **Internal / Production** — development sample controls are blocked when `NODE_ENV=production` or `REPLIT_DEPLOYMENT=1`.

## Scan Anchors

- **Production entry points:** `artifacts/api-server/src/routes/*.ts` mounted under `/api` via `routes/index.ts`; business logic in `artifacts/api-server/src/lib/*.ts`.
- **Authorization core:** `lib/tenant.ts` (`requireIdentity`, `requireMembership`, `requireAdmin`), `app.ts` (Origin-check CSRF guard, Clerk middleware, JSON body limit 32kb).
- **Highest-risk areas to re-check on change:** anything accepting a raw numeric `:id` (events, teams, travel routes, registrations, directory sections, notifications, community groups/messages, invites, members) — confirm each lookup includes `eq(table.institutionId, actor.institutionId)` and the correct ownership/role predicate.
- **Tenant-isolation pattern:** every operational query filters by `institutionId`; ownership via `organiserId`/`leaderId`/`creatorId`/`memberId`/`submittedBy`/`recipientId`; concurrency via `pg_advisory_xact_lock` + row `for("update"|"share")`.
- **Dev-only (ignore unless proven production-reachable):** `artifacts/mockup-sandbox`, `lib/development-samples.ts`, `*.test.ts` files.

## Threat Categories

### Spoofing
Authentication is delegated to managed Clerk (cookie sessions, email verification). The API derives the subject only from `getAuth(req).userId` and never from client-supplied identifiers. Email verification is enforced (`verifiedEmail`) before an account may create or join an institution. Guarantee: every sensitive endpoint must pass `requireIdentity` + `requireMembership`.

### Tampering
Business rules (event prices/sizes, approval status, team capacity, registration deadlines, budgets) are validated and recomputed server-side; expectedVersion optimistic-concurrency guards prevent stale overwrites. Mass-assignment is avoided by whitelisting columns (e.g. `validateEventDraft` strips `expectedVersion`). Guarantee: clients may supply object IDs and content but never authoritative state (role, ownership, tenant, status).

### Information Disclosure
Reads are tenant-scoped and, where private, ownership-scoped (participant PII to the owning organiser only; group invite links only for approved groups, the submitter, or moderators; notifications only to their recipient). Error handler returns generic messages; no stack traces. Guarantee: no list/read endpoint may return cross-tenant rows or fields beyond the caller's authorization.

### Denial of Service
JSON body capped at 32kb. Rate limits on onboarding, invite-validation, join, and community writes. Guarantee: unauthenticated and high-frequency endpoints must remain rate-limited and bounded.

### Elevation of Privilege
Role checks are server-side (`requireAdmin`, `canReview`, `requireSubmitter`). Self-role changes are blocked and the actor's role is re-verified inside the transaction. Invite codes can only assign `member`/`faculty` (never `admin`). Venue/sample management is strict-admin. Travel access requires admin role or invite-based admission. Guarantee: no lower-privileged subject may perform admin/faculty actions or escalate role; faculty/admin role management is intentional and tenant-scoped.

### CSRF
The web app uses cookie sessions, so `app.ts` rejects state-changing requests (non GET/HEAD/OPTIONS) whose `Origin` host does not match the request host. Guarantee: maintain the Origin check (or add token-based CSRF defense) for all mutating routes.
