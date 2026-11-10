#!/bin/bash
set -euo pipefail
pnpm install --frozen-lockfile
# Development only: backfill legacy rows before validating new constraints.
# Do not run this hook from deployment builds or application startup.
pnpm --filter @workspace/db run migrate:dev
