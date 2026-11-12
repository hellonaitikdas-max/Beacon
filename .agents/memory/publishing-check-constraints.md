---
name: Publishing check constraints
description: Ensure expanded PostgreSQL CHECK rules are included in the managed publish schema diff.
---

A changed PostgreSQL CHECK expression can be invisible to the publishing schema diff when the constraint name stays unchanged. Compare actual development and production definitions, then inspect the pending publish statements rather than assuming a successful publish updated the rule.

**Why:** Production rejected new travel notification types even though development allowed them. The publishing diff reported no changes until the expanded development constraint received a new descriptive name.

**How to apply:** If an expression-only change is not detected, use a new descriptive constraint name consistently in the schema source and development reconciliation. Confirm the pending publish diff replaces the old rule with the expanded one without dropping rows or tables. Let Publish apply it to production; never add production DDL to startup or build scripts.

Development reconciliation must preserve the complete supported value set when it replays older feature additions.

**Why:** A replayed migration can restore an outdated constraint or fail on notification rows created by newer features.

**How to apply:** Test the full ordered reconciliation twice, inserting newer notification types between passes and checking that their data and read state survive.
