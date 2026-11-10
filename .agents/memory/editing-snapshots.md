---
name: Editing snapshots
description: Balance fresh faculty decisions on editor entry with protection against overwriting unsaved drafts.
---

An editing form must wait for a successful fresh fetch on entry before freezing its initial content and concurrency version. After that, background refreshes must not replace the user's draft.

**Why:** Immediately freezing cached detail data can leave an organiser editing an older pending submission even after faculty requested changes. A newer network response alone does not fix a deliberately frozen snapshot, and the user then gets an avoidable version conflict.

**How to apply:** Separate editor-entry freshness from dirty-form preservation. Capture the first post-entry successful response, retain that version while editing, preserve the draft on conflicts, and replace it only after an explicit discard/reload that successfully fetches the latest data.
