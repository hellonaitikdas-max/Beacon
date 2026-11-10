---
name: GitHub upload access
description: Avoid repeated OAuth prompts when the connector attaches but supplies no usable connection.
---

A successful connector attachment does not guarantee that the session can obtain a usable GitHub connection. Do not repeatedly ask the user to reconnect when attachment succeeds but account access remains unavailable.

**Why:** Reconnecting and attaching repeatedly did not provide connector credentials in this workspace, while an existing authenticated GitHub CLI session could access GitHub.

**How to apply:** If the connector remains unavailable, check whether an already authenticated GitHub CLI can perform the requested operation without exposing credentials. Confirm the CLI account with the user before uploading private project code, since it may differ from the newly connected account. Do not retrieve or print tokens.

If `git push` reports a local remote-tracking-ref safeguard after showing the remote accepted the branch update, verify the branch with read-only `git ls-remote` before retrying. A remote at the local commit means the push succeeded; avoid a duplicate push or unsafe `.git` repair.
