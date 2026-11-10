---
name: Safe additive schema changes
description: Preserve populated campus data when Drizzle prompts about adding unique constraints.
---

Drizzle's development schema push may offer to truncate a populated table when adding a composite unique constraint, even if one column is already the primary key. Do not accept truncation or force the push to avoid the prompt.

**Why:** An additive tenant-integrity change must not erase existing institution members. The prompt is not evidence that duplicate data exists.

**How to apply:** Inspect the existing constraints and verify the proposed uniqueness is safe, add the constraint with a non-destructive development SQL statement, and rerun the normal schema push for the remaining changes. Never add startup-time production DDL; managed production migrations remain part of Publish.

Composite-constraint introspection can also propose dropping and recreating an unchanged unique constraint or foreign key with reordered columns. A dependent foreign key can make that plan fail before the real additions are applied.

**Why:** The introspector may lose declared composite-column order; an apparent schema difference is not sufficient evidence that an existing constraint needs replacement.

**How to apply:** Compare the live `pg_get_constraintdef` definitions with the intended schema before applying a diff. Preserve equivalent constraints and apply only genuinely missing development additions transactionally. Never use `CASCADE` or remove integrity constraints merely to get a schema push through.

Validate development reconciliation from the oldest supported populated schema, not only fixtures that already contain a later feature's prerequisites.

**Why:** Individual feature migrations can pass while the complete update still omits intermediate tables, referenced composite keys, or required nullability changes.

**How to apply:** Include legacy-schema fixtures and run the affected service regressions after reconciliation. A successful migration command alone does not prove the imported features can use the resulting schema.
