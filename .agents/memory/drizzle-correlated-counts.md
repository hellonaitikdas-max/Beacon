---
name: Drizzle correlated counts
description: Prevent silently incorrect counts when a nested SQL expression refers to an outer table.
---

Prefer grouped subqueries joined to the outer query over interpolating Drizzle column objects inside a correlated SQL expression in a single-table select.

**Why:** In this project's Drizzle version, single-table selection rendering can remove column qualification inside nested SQL templates. An intended outer-table reference can then resolve to the inner table instead, silently returning incorrect counts even though the query executes and type-checks.

**How to apply:** For derived roster or other relationship counts, use a grouped join with explicit subquery aliases, or inspect the emitted SQL to verify that outer references remain qualified. Regression tests must change related records and assert the displayed count changes, not just that the initial empty count is correct.
