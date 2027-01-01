# Architecture notes

## Feature layout and build paths

Each feature and all its constituent parts are grouped under `features/<feature>/`.

| Directory | Role within the feature |
|---|---|
| `components/` | Contains the UI, with each SceneGraph component's XML and script side by side. |
| `controllers/` | Coordinates feature workflows. |
| `tasks/` | Runs background work. |
| `helpers/` | Holds logic shared within the feature. |
| `settings/` | Contains the settings editor UI and its adapters for features with settings editors. |

The build maps the feature-based source tree into the package layout Roku expects.

| Code | Roku package directory |
|---|---|
| SceneGraph components | `pkg:/components/` |
| Shared scripts | `pkg:/source/` |

Each `src`/`dest` mapping preserves the subdirectories beneath the source path. BrighterScript imports and XML script URIs refer to the resulting `pkg:/` paths. For example, the trailers feature lives in one directory in the repository and spans three directories in the package.

| Repository directory | Roku package directory |
|---|---|
| `features/trailers/components/` | `pkg:/components/pages/Video/Trailers/` |
| `features/trailers/tasks/` | `pkg:/components/tasks/Video/Trailers/` |
| `features/trailers/helpers/` | `pkg:/source/trailers/` |

The [production](../bsconfig.json), [Rooibos](../bsconfig-test.json), and [automation](../bsconfig-automation.json) build configurations each declare these mappings, so the same package paths work in all three builds.

## One-shot task execution

`TaskRunner` is available for evaluation alongside `TaskPool` in `source/task-lifecycle/`. Each `Run(request)` creates a child task and observes its response before starting it. A response handler can immediately start another request while the first task finishes. Each runner owns its active tasks in a separate SceneGraph group and releases each task on its terminal state, so one task can publish multiple responses. `StopAll()` cancels that runner's outstanding work and detaches its callbacks. Production consumers currently use the existing task dispatch mechanisms.

## Tasks that receive session fields

For a standard authenticated request, `JellyfinApi` gets the server URL, token, and user ID from `AuthSession`. A caller can pass `sessionGeneration` to tie the operation to the session that started it. Of the 62 production SceneGraph task types, 14 also receive `server`, `token`, or `userId` on at least one request path. The other 48 receive none of these three fields.

| Task | Caller | Fields sent | How the task uses them |
|---|---|---|---|
| `TVEpisodeDetailsTask` | `TVEpisode` on initial load and after playback | `server` | Builds artwork URLs when it fetches missing series details. Validation also requires the server when the series details are cached. |
| `ThemeAudioPlaybackInfoTask` | `ThemeAudioController`, `AudioPlayer` | `server` | Resolves the selected audio stream URL. |
| `VideoPlaybackInfoTask` | `VideoPlayer`, `LiveTvPlayer`, `TrailerDialog` | `server` | Resolves video stream and external subtitle URLs. |
| `TrickplayPreloadTask` | `TrickplayController` | `server`, `token`, `userId` | Builds the trickplay image sheet URL and supplies the session fields to the authenticated media download. |
| `AlbumTracksTask` | `AudioPlayer` | `server`, `token`, `userId` | Checks the server and token during validation. The user ID goes unread. Both album and track lookups use `sessionGeneration`. |
| `MusicArtistsTask` | `MusicLibrary` | `server`, `token`, `userId` | Validates all three fields and copies the user ID into the query. The API helper then replaces it with the authenticated user's ID. |
| `ArtworkTask` | `ArtworkDialog`, `MediaActionsController` during backdrop refresh | `server`, `token`, `userId` | Receives the artwork or refresh context. The inventory lookup uses only `itemId` and `sessionGeneration`. |
| `ArtworkSelectionTask` | `ArtworkPicker`, `ArtworkOptionsDialog` | `server`, `token` | Receives both fields for browse, apply, remove, and move. All four operations use `sessionGeneration` for their API calls. |
| `AccountSubtitleTask` | `SubtitlePreferencesController` | `server`, `token`, `userId` | Validates all three fields and checks the returned account ID. The controller matches responses by request ID, server, and user ID. |
| `ClientLogUploadTask` | `LogDialog` | `server`, `token`, `userId` | Checks the server and token before checking upload availability or sending a log. The dialog matches responses by request ID, server, and user ID. |
| `LiveTvChannelsTask` | `LiveTV` | `userId` | Validates and echoes the user ID. The channel query gets its user from `AuthSession`. |
| `LiveTvScheduleTask` | `LiveTV` guide, `LiveTvPlayer` current-airing lookup | `userId` | Writes the user ID into the programs request body. |
| `AuthTask` | `AuthController` | Varies by operation | Login uses the selected `server`. Logout uses the original `server` and `token`. Saved-account validation uses `server`, `token`, and `userId`. |
| `QuickConnectTask` | `QuickConnectController` | `server` | Initiates, polls, and completes Quick Connect against the selected server before sign-in. |

`TrailerCatalogTask` returns full trailer and thumbnail URLs, so its caller no longer passes `server` for discovery. When a viewer plays a local trailer, `TrailerDialog` passes `server` to `VideoPlaybackInfoTask` in a separate request to negotiate playback.
