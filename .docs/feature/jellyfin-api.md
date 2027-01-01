# Jellyfin API

`features/api/jellyfin/JellyfinApi.bs` provides the shared request functions for
authenticated Jellyfin and Starbase endpoints. Tasks import the endpoint module for
the operation, such as `pkg:/source/api/Items.bs` for item queries. Home, library
browsing, search, media actions, artwork, Live TV, account settings and log uploads
all use this API.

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
caller overrides. The shared HTTP timeout is 30 seconds per request. HttpClient handles transport, logging and response parsing.
Discovery, password login, Quick Connect, saved-token validation and logout use
`JellyfinApi.Authentication` with the selected server and the credentials for that
operation. These calls can run before an active session exists. External metadata
services use their own transport.

Trickplay starts a binary sheet download through `JellyfinApi.Trickplay`. The
task retains its transfer and message port so it can cancel a download, validate
the partial file and release cached sheets when playback ends.

## Item endpoints

- `JellyfinApi.Items.GetById(itemId, params, options)` requests one item from
  `/Items/{itemId}`. The ID is encoded as a single path segment.
- `JellyfinApi.Items.Get(params, options)` requests the list at `/Items`.
- `GetSpecialFeatures` and `GetThemeSongs` load the selected item's extras and theme music.
- `PostPlaybackInfo` negotiates audio and video with a serialized device profile.
- `JellyfinApi.Shows.GetEpisodes`, `GetSeasons` and `GetNextUp` serve TV details,
  playback queues and deep links. Callers supply filters and paging parameters.

These operations scope the query to the active viewer by assigning the
`{userId}` placeholder to `params.userId`. JellyfinApi resolves the placeholder
in place using the active session.

Movie details and selected versions use `Items.Fields.Movie`. Direct
playback uses `Items.Fields.Playback` for its initial item lookup. Transport
options carry the session generation when available. Playback negotiation checks
the original request against the active session before sending the device profile.

## Playback reports and cleanup

Playback reports, failed-tune live stream closure, and trailer encoding cleanup
use the session generation captured for playback. Leaving the player allows
queued requests to finish. Start, progress, and stop reports use a ten-second
timeout for movies, episodes, audio, and Live TV. If the viewer signs out before
dispatch, the shared API skips the old request. Failed-tune live stream cleanup has a five-second timeout. Trailer encoding cleanup uses the shared HTTP timeout.

## User items and Starbase templates

- `JellyfinApi.Users.GetItems(params, options)` requests `/Users/{userId}/Items`
  for the active viewer. The picker supplies its library ID in `params.parentId`.
  Enhanced Collections supplies the collection ID there for each page of members.
- `JellyfinApi.Users.GetItemById` loads the album metadata for a viewer.
  `GetItems` loads its tracks in disc and track order.
- `JellyfinApi.Starbase.EnhancedCollections.GetTemplates(sessionGeneration)`
  requests the template index. `GetTemplate(templateId, sessionGeneration)`
  also returns the relative template path used to resolve artwork.

## Starbase DVD

Import `pkg:/source/api/Dvd.bs` for `JellyfinApi.Starbase.Dvd`. Each operation requires
the generation captured when MainScene opened the DVD browser.

- `GetLibraries`, `GetLibrary` and `GetDiscManifest` load the catalog, titles and disc.
  Bookmark refresh uses the same library endpoint. `GetFilters` uses the shared HTTP timeout.
- `CreateSession`, `GetSession`, `SendCommand`, `SendHeartbeat`, `GetPlaylist` and
  `DeleteSession` use a ten-second timeout and double-precision JSON parsing.
  Commands carry their action for logging. Playlist readiness uses the API,
  while Roku Video performs streaming.

Tasks validate server-provided links against the selected library, disc, session
or playback identity. The API accepts those links with or without a leading slash.
The session worker owns retries, cancellation and [cleanup](dvd-menu-demo.md).

## Session changes and errors

For queued writes and multi-request operations, capture the session generation
at dispatch and pass it on every call. Omitting it selects the session active
when the call starts. A generation mismatch prevents dispatch. A session change
during transport discards the response, including a late 401. Both cases return
`ok = false` and `staleSession = true`. Stop that operation and discard its
results. A write already sent may still take effect on the original server.
Tasks retain responsibility for cancellation, pagination and response correlation.

Callers build worker requests from the fields each task consumes. Page settings, navigation state, and retry bookkeeping stay with the owner.

Authenticated tasks carry the issuing session generation through queued requests, retries
and follow-up calls. They pass it to JellyfinApi alongside any transport options.
Workers validate the issuing generation and their operation-specific inputs with
`TaskRequest.ValidateFields()`. A worker that resolves media or artwork URLs also
receives the server. Channel discovery keeps the viewer ID for response matching,
and guide schedules use it in the POST body. Owners retain their full session
context when creating Roku media nodes or tracking account-specific operations.
When a generation mismatch prevents dispatch, the diagnostic log records the operation and both generations. Calls without an operation label log the HTTP method. A late response does not produce a skipped-dispatch entry.

A signed-out call without a stale session guard returns `authenticationRequired` without contacting the server
or publishing an expiry event. For a current authenticated 401, JellyfinApi
publishes the token fingerprint through AuthToken and records success in
`authRejectionPublished`. Consumers should avoid publishing a second rejection.
AuthController owns session expiry. Other responses pass through unchanged.

JellyfinApi reports a current-session rejection even if the initiating page
has closed or the viewer has made another selection. Request IDs still govern
which results a feature can display. Session teardown stops theme audio and
Live TV and closes the active overlay. Deep links retain the latest launch
for sign-in.
