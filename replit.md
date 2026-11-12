# Beacon

Beacon is a private institutional community and opportunity platform, replacing fragmented campus groups with verified workspaces.

## Product source of truth and scope

- The uploaded PRD `attached_assets/beacon_prd_1794330302231.txt` defines the ordered build roadmap and exact visual requirements.
- The user finalized and explicitly approved **Beacon Tower** for the website: a geometric tower with outward light beams in Beacon's orange, black and warm-white palette. Use it consistently in the app, auth logo and favicons. The block-based, monogram and abstract alternatives were explorations, not the final identity. **Future logo revisions must be shown in chat first and explicitly approved before changing the website.**
- `attached_assets/Beacon_Project_Overview_v3_1794330377539.pdf` describes the broader product vision.
- Build **only the step explicitly requested**. Steps 1–8 are now in scope, including in-app notifications and personalized local opportunity matching. The user explicitly approved **local matching**, not AI-provider usage. Do not enable AI, email, push or WhatsApp messaging without separate approval.
- Do not scaffold UI, routes or tables for future steps. Marketing explanations on the landing page do not imply later modules are implemented.
- The detailed Step 1 PRD takes precedence over the overview's broader multi-institution vision: one institution per authenticated account for this stage; joining requires an active institution-issued code. Multiple simultaneous institution memberships are not in Step 1.

## Instructions for Replit Agent — Beacon

1. STRICT STEP-BY-STEP EXECUTION: Build ONLY the step currently requested by the user. Do NOT scaffold UI, routes, or database tables for future steps until asked.
2. SWISS / INTERNATIONAL STYLE UI: Design the one-page landing page and application in the Swiss/International Typographic Style. Use an exposed 1px solid hairline grid (`#D8D6D0`), warm archival background (`#F6F5F0`), high-contrast carbon typography (`#111111`), flush-left alignment, bold flat color fields with International Signal Orange (`#FF3B00`) as the primary accent, monospace metadata (`JetBrains Mono`) for codes/dates/times, and snappy, mechanical hover transitions (`120ms`) with zero blurry drop shadows.
3. TENANT ISOLATION: Every operational database table includes `institution_id`. All operational queries are scoped to the authenticated membership's institution. Institution root records and the auth-to-membership bootstrap lookup are necessary exceptions; never trust a client-supplied tenant ID.
4. SIMPLICITY & RELIABILITY: Use a single full-stack web app architecture with a persistent database. Keep components clean, readable, and mobile-responsive.
5. VERIFY & DEPLOY: After completing a step, verify compilation, schema application and running workflows. Publishing remains a user action.
6. CLARIFY AMBIGUITY: If any requirement in the current step is ambiguous, ask one short clarifying question instead of guessing.

## Architecture decisions

- Step 8 recommendations use deterministic local keyword/category matching, not an AI provider (explicit user choice). Skills are private to their owner; matching uses only that member's skills and approved-event registration/bookmark categories. **Why:** the user chose to avoid AI-provider costs and external sharing. Do not replace local matching with a paid provider without explicit approval.

- Step 7 directory policy (explicit user confirmation): all members, including organisers, faculty and admins, can submit WhatsApp group links. Every submission starts pending; only Faculty/Admin may approve or reject. Pending/rejected links are private to their submitter and Faculty/Admin; the campus directory shows approved groups only. Verification is institutional review, not an automated guarantee that an external invite remains valid.

- Replit-managed Clerk owns authentication, email verification and browser sessions; the application stores institution membership and roles in PostgreSQL. No local password storage. This keeps account security with the managed identity provider while tenant authorization remains enforced in application middleware.
- A creator becomes their new institution's founding admin. Member/organiser self-switching never grants faculty/admin authority. Faculty/admin can issue member/faculty codes and manage other members' roles, but cannot change their own administrative role.
- A join-code check in the landing terminal is informational only. Admission revalidates and consumes the code atomically in the membership transaction, so revocations and usage limits remain authoritative under concurrency.
- No seeded institutions or privileged demo accounts: campuses must be created by authenticated founders. This avoids confusing sample access with real institutional access.
- Campus event dates and clock times use **Asia/Kolkata / IST (UTC+05:30)**, matching this Indian-campus product's context. Registration deadlines are stored as instants and displayed in IST; never infer the event timezone from the visitor's browser.
- Any organiser edit resubmits an event as pending, including previously approved events. **Why:** faculty verification must apply to the actual content on the timetable, not an earlier revision. Stale event edits and faculty decisions return 409 rather than overwriting newer work; preserve the user's draft in that case.
- Saved events are private to each membership and institution. Keep a bookmark if an event loses approval, but hide the event from the Saved Events list until reapproved. **Why:** routine revisions should not delete a student's intent or expose unverified content. Saving is an explicit idempotent operation, never a retry-sensitive server toggle.
- Step 3 Google Calendar integration means a **prefilled draft link**, not OAuth, automatic insertion, or ongoing sync. The user must confirm saving in Google Calendar. Include the event description and registration deadline but no private faculty notes or membership data.
- Step 4 team registration enrolls **only the team leader**, not teammates (explicit user decision). Basic team creation/selection is event-linked, with one team per leader per event. Step 5 recruitment does not automatically register accepted teammates. **Why:** the user chose leader-only enrolment rather than registering a complete roster.
- Minimum team size means **members per team**, including the leader plus accepted teammates, never pending requests or advertised slots. New team-event forms default to minimum 2; existing team events were backfilled to minimum 1. Both limits are null for individual events. Minimum/maximum eligibility is enforced atomically when a leader newly registers, using recruitment's team-before-event lock order. Members leaving never cancel existing receipts or prevent leaving; leaders see roster warnings instead. **Why:** roster eligibility must not change the user's leader-only enrolment policy or trap members.
- Event organisers, faculty and admins may edit or delete events even after registration. Any saved edit cancels all registrations, notifies registered members, and returns the event to pending review; teams remain. Deletion requires UI confirmation and removes event-linked teams and registrations. Staff may attach an optional note; organisers and registered members are notified of staff changes/deletions. Deletion also notifies members whose registration a prior edit cancelled. **Why:** the user explicitly requested flexible event management with cancellation notices, superseding the earlier rule preserving receipts across event edits.
- Development task merges run `pnpm --filter @workspace/db run migrate:dev`: ordered SQL adds the minimum column, backfills only legacy team rows, then enforces the check. It is idempotent and refuses production. Populated databases deliberately use explicit development migrations rather than Drizzle's known destructive composite-constraint diff; add future feature migrations to that command. Completely empty development databases bootstrap from the current schema. Production schema changes remain owned by Publish, not this hook or app startup.
- Step 5 external listings may be published by **any member leading a team**, not only organisers (explicit user clarification resolving the PRD's inconsistent role matrix). They stay institution-scoped and always display `EXTERNAL — NOT FACULTY APPROVED`; they never enter the faculty event queue.
- Travel is available to **admins (including founding admins)** and invite-admitted members of other roles. The admin exception is an explicit later product decision. For other roles the server checks stored same-campus invite provenance; later revocation/exhaustion does not revoke valid admission. Matching remains normalized destination, same IST date, inclusive ±120 minutes, future departures only; not booking or seat holds.
- Volunteer is a **separate participation type** alongside Individual and Team, not an additional role alongside ordinary registration. Volunteer sign-ups can be withdrawn; team registration remains leader-only.
- Managed venues reserve the same-campus room for pending and approved events. All schedule mutations take the institution schedule lock before row locks, use half-open time ranges (adjacent bookings allowed), and preserve existing conflicts for explicit resolution.
- Development samples are admin-triggered in the current existing institution, never create authentication accounts, and must be removable without deleting real or modified records.
- External teams share travel only when their canonical official URL and event date match. Travel keeps an event snapshot independent of team-owned listings so deleting a listing cannot erase someone else's trip. A team's event identity change unlinks that team from old trips, preserving other teams' links. Route event changes are blocked while any teams remain linked; only each team's leader can link/unlink it. Travel writes lock team before route when both are involved.
- Participant names and emails are visible only to the event's actual organiser, not other organisers or faculty by role alone. Registration receipts survive event resubmission; they are not silently cancelled when approval is withdrawn.

## Run & Operate

- Use Node.js 24 (configured in `.replit`) and pnpm. The locked API proxy and code-generation dependencies are not compatible with Node.js 20.
- After a fresh import, run `pnpm install --frozen-lockfile`, then `pnpm --filter @workspace/db run push` to apply the schema to the development database.
- Start the managed workflows `artifacts/beacon: web` and `artifacts/api-server: API Server`; they provide the required `PORT` and `BASE_PATH` settings. The public app is served at `/` and its API at `/api`.
- This workspace has its own development database and Replit-managed Clerk instance. Repository imports do not copy the original app's accounts or campus data. Create an account and provision a campus through the landing page to start; no demo institutions or invite codes are seeded.
- `pnpm --filter @workspace/beacon run dev` — managed frontend workflow.
- `pnpm --filter @workspace/api-server run dev` — managed shared API workflow.
- `pnpm run typecheck` — full workspace typecheck.
- `pnpm --filter @workspace/api-spec run codegen` — regenerate hooks and validators after API contract edits.
- `pnpm --filter @workspace/db run push` — apply development database schema.
- Known schema-tool limitation: Drizzle can propose recreating equivalent composite constraints in the wrong dependency order. If a push tries to drop an unchanged unique constraint referenced by a foreign key, stop and compare live constraint definitions; never use force, truncation or `CASCADE` to bypass it. Apply only verified missing development changes transactionally. This does not change the managed production Publish flow.
- `pnpm --filter @workspace/api-server run test:events` — real-database event/bookmark/registration/recruitment lifecycles, deadlines, concurrency and tenant-isolation regressions, plus calendar link/timezone tests; fixtures are isolated and cleaned up.
- `pnpm --filter @workspace/api-server run test:community` — isolated two-campus chat, directory verification, history, invite-link safety and role/tenant restrictions.
- Restart artifact-owned workflows by their existing names; do not create replacements or inline their ports.
- Managed database schema reaches production through Replit's Publish flow, not app-startup DDL.

## Where things live

- Frontend: `artifacts/beacon`.
- Express server: `artifacts/api-server/src`.
- API contract: `lib/api-spec/openapi.yaml`.
- Tenant schema: `lib/db/src/schema`.
- Generated hooks and validation: `lib/api-client-react` and `lib/api-zod`.
