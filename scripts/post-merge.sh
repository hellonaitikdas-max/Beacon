#!/bin/bash
set -euo pipefail
pnpm install --frozen-lockfile
# Development only: backfill legacy rows and add travel/community tables safely.
# Do not run this hook from deployment builds or application startup.
pnpm --filter @workspace/db run migrate:dev
