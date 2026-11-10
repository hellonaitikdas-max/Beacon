#!/bin/bash
set -euo pipefail
pnpm install --frozen-lockfile
# Development only: reconcile ordered feature additions without losing campus data.
# Do not run this hook from deployment builds or application startup.
pnpm --filter @workspace/db run migrate:dev
