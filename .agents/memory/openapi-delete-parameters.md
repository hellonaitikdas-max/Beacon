---
name: OpenAPI deletion parameters
description: Avoid conflicting generated path and query parameter type names for versioned deletions.
---

Use a dedicated JSON request body for an optimistic deletion version when the endpoint also has a path identifier, unless generated path/query names are explicitly disambiguated.

**Why:** This workspace's Orval client and Zod generator produced two incompatible exports with the same operation-level `Params` name when a DELETE operation combined a path ID with a version query parameter. Generation succeeded, but the shared TypeScript barrel failed with a duplicate export.

**How to apply:** Check both generated packages together after changing an operation's parameter locations. Keep the client and server contract consistent; do not fix collisions by hand-editing generated files.
