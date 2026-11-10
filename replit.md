# Beacon

Beacon is a private institutional community and opportunity platform, replacing fragmented campus groups with verified workspaces.

## Product source of truth and scope

- The uploaded PRD `attached_assets/beacon_prd_1794316949196.txt` defines the ordered build roadmap and exact visual requirements.
- `attached_assets/Beacon_Project_Overview_v3_1794316945159.pdf` describes the broader product vision.
- Build **only the step explicitly requested**. Current implementation scope is Step 1: landing, institutions, invite codes, membership and roles. Wait for user confirmation before Step 2.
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

- Replit-managed Clerk owns authentication, email verification and browser sessions; the application stores institution membership and roles in PostgreSQL. No local password storage. This keeps account security with the managed identity provider while tenant authorization remains enforced in application middleware.
- A creator becomes their new institution's founding admin. Member/organiser self-switching never grants faculty/admin authority. Faculty/admin can issue member/faculty codes and manage other members' roles, but cannot change their own administrative role.
- A join-code check in the landing terminal is informational only. Admission revalidates and consumes the code atomically in the membership transaction, so revocations and usage limits remain authoritative under concurrency.
- No seeded institutions or privileged demo accounts: campuses must be created by authenticated founders. This avoids confusing sample access with real institutional access.

## Run & Operate

- `pnpm --filter @workspace/beacon run dev` — managed frontend workflow.
- `pnpm --filter @workspace/api-server run dev` — managed shared API workflow.
- `pnpm run typecheck` — full workspace typecheck.
- `pnpm --filter @workspace/api-spec run codegen` — regenerate hooks and validators after API contract edits.
- `pnpm --filter @workspace/db run push` — apply development database schema.
- Restart artifact-owned workflows by their existing names; do not create replacements or inline their ports.
- Managed database schema reaches production through Replit's Publish flow, not app-startup DDL.

## Where things live

- Frontend: `artifacts/beacon`.
- Express server: `artifacts/api-server/src`.
- API contract: `lib/api-spec/openapi.yaml`.
- Tenant schema: `lib/db/src/schema`.
- Generated hooks and validation: `lib/api-client-react` and `lib/api-zod`.
