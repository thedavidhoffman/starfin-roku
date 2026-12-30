# Active Authentication Session

`features/auth/helpers/AuthSession.bs` is packaged as
`pkg:/source/auth/AuthSession.bs`. This first step defines the helper and
its tests. Application startup and AuthController still use the existing
authentication lifecycle.

## Session contract

Call `AuthSession.RegisterFields(globalNode)` before reading or publishing a
session. Registration creates a signed-out snapshot at generation zero.
Repeat registration preserves the current value.

AuthController is the intended sole writer. `Set(session, sessionGeneration)`
takes the authenticated session after its account key and permissions are
resolved. `Clear(sessionGeneration)` removes credentials and privileges. The
caller owns generation changes. Neither operation writes to the registry.

`Current()` returns the server, user ID, token, account key, session generation,
administrator flag and authentication flag. Signed-out snapshots have empty
strings and false flags. Treat snapshots as read-only. Capture one snapshot
when starting an operation. `IsCurrent(snapshot)` requires an authenticated
snapshot matching the active account key and generation.
