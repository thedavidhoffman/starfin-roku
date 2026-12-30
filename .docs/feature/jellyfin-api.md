# Jellyfin API

`features/api/jellyfin/JellyfinApi.bs` provides the shared request functions for
authenticated Jellyfin and Starbase endpoints. Import `pkg:/source/api/JellyfinApi.bs`
from task-side code. Collections, movie details and playback metadata use this API.

Shared transport and payload helpers live directly in `features/api/`.
Jellyfin endpoints live alongside `JellyfinApi.bs` and Starbase extensions
live in its `starbase/` subdirectory. The build mappings preserve existing
package filenames and imports while the older helpers retain their namespaces.

## Requests

- `JellyfinApi.Get(path, params = {}, options = {})`
- `JellyfinApi.Post(path, body = "", params = {}, options = {})`
- `JellyfinApi.Delete(path, params = {}, options = {})`

Use a path starting with a single slash, relative to the configured server
base. Pass query values separately. The helper rejects absolute URLs, network
paths, inline queries and fragments. Use `{userId}` in the path or as the
value of the `userId` query parameter to select the current viewer. Other query
values remain literal. The helper encodes each value once.

```brightscript
params = { parentId: collectionId, userId: "{userId}" }
options = { sessionGeneration: request.sessionGeneration }
response = JellyfinApi.Users.GetItems(params, options)
```

Supply the serialized POST body with the field casing required by Jellyfin.
Options support `headers`, `timeoutMs`, `displayRequest`, `jsonFlags` and
`logAction`. JellyfinApi supplies Authorization from the session and ignores
caller overrides. HttpClient handles transport, logging and response parsing.
Keep public requests, sign-in, external URLs and previous-session cleanup on
their existing explicit request paths.

## Item endpoints

- `JellyfinApi.Items.GetById(itemId, params, options)` requests one item from
  `/Items/{itemId}`. The ID is encoded as a single path segment.
- `JellyfinApi.Items.Get(params, options)` requests the list at `/Items`.

Both operations scope the query to the active viewer by assigning the
`{userId}` placeholder to `params.userId`. JellyfinApi resolves the placeholder
in place using the active session.

Movie details and selected versions use `Items.Fields.Movie`. Direct
playback uses `Items.Fields.Playback` for its initial item lookup. Transport
options carry the session generation captured at dispatch. Playback negotiation
continues to use the original request credentials.

## User items and Starbase templates

- `JellyfinApi.Users.GetItems(params, options)` requests `/Users/{userId}/Items`
  for the active viewer. The picker supplies its library ID in `params.parentId`.
  Enhanced Collections supplies the collection ID there for each page of members.
- `JellyfinApi.Starbase.EnhancedCollections.GetTemplates(sessionGeneration)`
  requests the template index. `GetTemplate(templateId, sessionGeneration)`
  also returns the relative template path used to resolve artwork.

## Session changes and errors

For queued writes and multi-request operations, capture the session generation
at dispatch and pass it on every call. Omitting it selects the session active
when the call starts. A generation mismatch prevents dispatch. A session change
during transport discards the response, including a late 401. Both cases return
`ok = false` and `staleSession = true`. Stop that operation and discard its
results. A write already sent may still take effect on the original server.
Tasks retain responsibility for cancellation, pagination and response correlation.

A signed-out call returns `authenticationRequired` without contacting the server
or publishing an expiry event. For a current authenticated 401, JellyfinApi
publishes the token fingerprint through AuthToken and records success in
`authRejectionPublished`. Consumers should avoid publishing a second rejection.
AuthController owns session expiry. Other responses pass through unchanged.
