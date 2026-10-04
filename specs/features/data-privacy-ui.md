# Data & Privacy UI — Phase 8 / Set 23

Add a Data & Privacy section to Account.

Export my data: starts a direct portable JSONL download, no server archive.

Delete all workspace data: explain that Chat, Journal, Memories, Goals, Projects, Sources/derived workspace state are deleted; Aevum account/profile remains; all sessions are signed out; irreversible. Require exact phrase `DELETE ALL WORKSPACE DATA`.

Delete my account: explain workspace + Aevum identity/profile deletion, all-session sign-out, irreversible, Google account unaffected. Require exact phrase `DELETE MY ACCOUNT` plus exact verified email. Do not call this cryptographic reauthentication.

Export may be recommended before destructive actions but is optional. No hidden export is created.

Validate desktop/mobile, focus/keyboard/dialog behavior, stale sessions, phrase/email validation, signed-out transition, and no visible client personal state after successful reset/account deletion.
