---
name: Safe additive schema changes
description: Preserve populated campus data when Drizzle prompts about adding unique constraints.
---

Drizzle's development schema push may offer to truncate a populated table when adding a composite unique constraint, even if one column is already the primary key. Do not accept truncation or force the push to avoid the prompt.

**Why:** An additive tenant-integrity change must not erase existing institution members. The prompt is not evidence that duplicate data exists.

**How to apply:** Inspect the existing constraints and verify the proposed uniqueness is safe, add the constraint with a non-destructive development SQL statement, and rerun the normal schema push for the remaining changes. Never add startup-time production DDL; managed production migrations remain part of Publish.
