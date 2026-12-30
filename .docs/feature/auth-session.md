# Active Authentication Session

The auth feature owns Login, account selection, server discovery, Quick Connect,
AuthController, auth tasks and helpers. The feature and its Rooibos specs live
under `features/auth` and `tests/rooibos/specs/features/auth`. Existing component
names, package imports and registry keys are unchanged.

## Runtime ownership

Startup calls `AuthSession.RegisterFields(globalNode)` before creating the scene.
Registration starts signed out at generation zero and preserves an existing
snapshot. AuthSession owns the runtime snapshot and its generation. AuthStore
owns the saved accounts. A saved token alone does not authenticate a viewer.

AuthController is the sole production writer. Password login, Quick Connect,
resume and account selection use the same successful commit path. The controller
persists the account, calls `AuthSession.Set(session)`, then emits the
`authenticationCompleted` signal. Login receives only the saved server and
username. Pending authorization tracks the attempted account and picker source
without retaining a second token.

Each successful authentication advances the generation, including signing
into the same account again. Logout, reset and active-session expiry call
`AuthSession.Clear()`. Clearing an already signed-out session leaves the
generation unchanged. A failed account switch leaves the outgoing snapshot
intact when the candidate is a different account. Only the candidate's stored
token is removed on expiry. Login can also reselect the active account. If
authorization rejects its active token, AuthController removes the stored
token and clears the runtime session once. The pending request records the
generation and whether the token matched at launch. A rejection from an
earlier generation cannot remove replacement credentials. If Login attempts a
different saved token for the same account, its rejection ends the selection
without expiring the active token.

## Reading a session

Use `AuthSession.Current()` and check `isAuthenticated`. An authenticated
snapshot contains the server, user ID, token, account key, generation, username,
profile image tag, permissions, administrator flag and Home preferences.
Treat the snapshot as read-only. Capture it once per operation and pass the
required fields explicitly to pages and tasks. MainScene builds the Home,
Live TV and Search requests with the generation from that same snapshot.
Signed-out snapshots have no credentials or privileges.

`AuthSession.IsCurrent(snapshot)` checks authentication, account key and
generation. MainScene checks the account key, token and generation supplied
by a task request before forwarding an authentication failure. A stale token
or generation cannot expire a later login to the same account.

`AuthSession.ObserveChanges(callbackName)` registers a scoped
observer. Media Actions dismisses stale dialogs and the recording folder
resolver discards old results and outstanding lookups when the session changes.
Application Log reads the session when it opens.
