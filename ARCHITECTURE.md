# Starfin Roku Architecture

This document is a working map of the application. It describes responsibility
boundaries and runtime relationships; feature-specific implementation details
belong beside the owning component.

## Runtime entry point

`source/main.bs` creates the `roSGScreen`, initializes global resolution, the active theme, and
logging services, creates `MainScene`, and owns application exit and Roku memory
events.

`components/pages/MainScene` is the app shell. Its XML owns authentication,
top-level page hosting, the header, shared acknowledgment dialogs and loading UI, global overlays,
and app-level controllers. Its local helper files divide routing by feature while
keeping the `MainScene` component context.

`DeepLinkController` owns the app-wide deep-link lifecycle. It normalizes launch
and input events, retains the latest request while authentication is unavailable,
serializes correlated resolver work, and publishes destination requests without
holding page references. `MainScene` executes those destinations and reports
readiness or failure back to the controller. This keeps Roku performance beacon
signaling at the app-shell boundary while playback and season pages remain the
owners of their own loading and rendering lifecycles.

## Directory responsibilities

- `components/pages/`: User-facing screens and feature surfaces. A page owns its
  feature-specific loading, response handling, local state, focus, and navigation.
- `components/controls/`: Reusable SceneGraph UI controls. Controls expose narrow
  fields and interface functions and should not own page-specific API behavior.
- `components/controllers/`: Long-lived coordinators used across page changes,
  such as authentication, playback lifecycle, and theme audio.
- `components/tasks/`: SceneGraph task nodes for API and background work. Tasks
  accept explicit request data and publish correlated response data; they do not
  reach into page or scene state.
- `components/services/`: App-wide service nodes, currently including logging.
- `components/screensavers/`: Screensaver surfaces and lifecycle behavior.
- `features/<feature>/`: Use `controllers/` for workflow ownership, `helpers/`
  for calculations and shared rules, `tasks/` for background work, and
  `components/` for feature UI. Keep each SceneGraph component's XML and script
  together. Use `settings/` for Settings editor UI and its session adapters.
  Create a directory when the feature has code that belongs in it.
- `features/api/` holds HTTP transport and response handling. Jellyfin contracts
  and endpoints live in `jellyfin/`, with Starbase extensions in `jellyfin/starbase/`.
  All three builds preserve the existing `pkg:/source/api/` imports. Rooibos specs
  mirror the source layout under `tests/rooibos/specs/features/api/`.
  [JellyfinApi](.docs/feature/jellyfin-api.md) uses AuthSession for authenticated
  requests to the active server. Tasks also use its endpoint modules for sign-in,
  playback cleanup and trickplay sheet downloads. HttpClient owns JSON transport and response parsing.
- `features/auth/` owns login, account selection, server discovery, Quick Connect,
  authentication tasks, credential storage, request authentication helpers and
  the runtime session. All three builds retain the existing package paths.
  See [Active Authentication Session](.docs/feature/auth-session.md).
- `features/starbase/` owns session-scoped plugin discovery. All three builds
  map the controller to `components/controllers`, the task to `components/tasks`,
  and shared discovery and DVD schema contracts to `source/starbase`. See
  [Starbase Discovery](.docs/feature/starbase-discovery.md).
- `features/collections/` owns the Collections picker, EnhancedCollection page,
  their tasks, and CollectionDesign rules. All three builds map these to
  `components/pages`, `components/tasks`, and `source/collections`. MainScene
  routes selections and retains the picker and enhanced page across detail
  navigation. See [Enhanced Collections](.docs/feature/enhanced-collections.md).
- `features/dvd/` owns the library browser, native player, dialogs, controls,
  settings UI, helpers and tasks. The build maps shared namespaces to
  `source/dvd` and packages component scripts with their owners. See
  [DVD playback](.docs/feature/dvd-menu-demo.md).
- `features/live-tv/` owns the guide, player, recording and schedule tasks, On Now task,
  browse preferences, and guide rules. All three builds retain the existing package
  paths. The session-scoped RecordingFolderResolver owns recording-folder discovery
  and caches successful results for Home and the guide. The guide owns pending
  navigation and timer snapshots. VideoLibrary owns the committed recordings and
  derives show cards and episode lists from them. MainScene routes destinations,
  and Home owns the On Now shelf.
- `features/media-actions/`: Media Actions and delete-confirmation UI, the
  MediaActionsController, watched/favorite/deletion tasks, and shared item-change
  helpers. Detail pages and VideoPlayer can use WatchedTask directly.
- `features/artwork/` owns the artwork inventory, overview navigation, and the poster picker. The picker owns candidate paging and poster saves. The dialog refreshes the inventory after a successful save.
- `features/trickplay/`: Jellyfin scrub previews. VideoPlayer owns the seek position and
  playback lifecycle. Its TrickplayController owns the active preload run and ready
  sheet URIs. Each run has a dedicated task that downloads and cleans up its files.
  All three builds package the controller, preload task, and preview strip under
  `pkg:/components/trickplay/` and the shared playback helpers under `pkg:/source/trickplay/`.
  See [Preview Sheets](.docs/feature/preview-sheets.md).
- `source/`: Shared BrighterScript namespaces and application startup. Put reused
  pure logic, formatting, state helpers, and stores here.
  Startup and general-purpose helpers live at the root. `store/` holds registry persistence and
  migrations. `home-helpers/` and `video-player-helpers/` hold feature-specific
  helpers. `playback/` holds shared player contracts and policies. `library-browse/`,
  `media-presentation/`, and `settings/` hold shared browsing, card, artwork,
  status badge, and settings helpers. `media-options/` holds stream, chapter,
  and version selection. `tv/` holds series and episode helpers and task responses.
  `ui/` holds shared SceneGraph interaction helpers. `appearance/` holds themes,
  resolution profiles, and local visual assets. `task-lifecycle/` holds task
  contracts and request lifecycle helpers, and `diagnostics/` holds logging and
  log upload.
- `tests/rooibos/`: Rooibos entry point, fixtures, and unit/component specs. The
  specs mirror production ownership.
- `tests/automation/`: Off-device RTA smoke tests, support helpers, and local
  automation environment configuration.

## Component-local helpers versus shared source

Large SceneGraph components may split responsibilities into local helper `.bs`
files imported by the owning component. Those functions share the component's
`m` context and remain lower-camel-case component functions.

Shared helpers under `source/` use BrighterScript namespaces and should generally
be independent of a particular component context. Qualify calls across namespace
boundaries using `Namespace.Member()` syntax. Within the same namespace, prefer
unqualified calls unless explicit qualification is needed to resolve ambiguity.
File-private namespace helpers use the `__` prefix.

Move logic to `source/` when it is reused or is a self-contained calculation.
Keep it local when it coordinates child nodes, focus, observers, or the owning
component's state.

For field callbacks that require initialized references or state, establish those
dependencies before registering observers in script, then explicitly process
current field values. This avoids early XML callbacks and renders values assigned
before registration. Handlers do not rerun `init()` to recover state. Controls
with an explicit consumer-owned render request, such as MediaMetadataRow, wait
for that request rather than rendering placeholder inputs during initialization.
See [List and Grid Item Initialization](.docs/feature/list-item-initialization.md)
for the affected controls and test coverage boundaries.

AuthController owns session persistence for password login and Quick Connect.
Its QuickConnectController child owns the approval attempt, polling tasks and
timers, and rejection of stale responses. MainScene observes progress through
AuthController. Only a successful current attempt delivers credentials to the
parent for session storage.

AuthSession owns the runtime snapshot and generation. AuthController is its only
writer. It publishes a complete session before signaling authenticationCompleted.
MainScene reads AuthSession.Current() when building explicit request contexts.
Signed-out snapshots have isAuthenticated set to false. Media Actions and the
recording folder resolver observe replacements to retire session-specific work.

When a component needs a one-time startup function to receive dependencies from
MainScene and register handlers, name that interface function `initFromMainScene(...)`.
The component stores its dependencies before registering handlers or subscriptions
that use them. Roku's `init()` handles component-local setup.

## Cross-feature events

A component can publish a named fact with `EventBus.Publish(eventName, payload)`.
Subscribers register during initialization with `EventBus.Subscribe(eventName, callbackName)`.
For a subscription tied to page visibility, subscribe on activation and call
`EventBus.Unsubscribe(eventName)` on deactivation. This removes the calling
component's scoped observers for that event. Other subscribers continue receiving it.
Signals without a payload use `EventBus.Publish(eventName)` and an always-notifying boolean field.
Header publishes diagnostic open signals after closing the System menu. MainScene initializes the primary
OverlayHost at startup. That host subscribes to both signals and reads the current
session when opening Application Log.
Each event has its own always-notifying global field, registered before scene creation.
SceneGraph delivers the payload to the scoped callback. Use direct calls for operations
that need a specific recipient or reply. MainScene owns shell navigation. MediaActionsController subscribes to
`Events.Media.OpenActionsDialog`, obtains the active session from AuthSession,
and supplies the primary OverlayHost with the Media Actions dialog fields and teardown function. It also subscribes to
`Events.Media.OpenArtworkDialog` and supplies the confirmation host with private
`dialogFields` and a `teardownFunction` for the artwork dialog. The host applies
those fields before opening and invokes teardown before removal. ArtworkDialog hosts the nested ArtworkOptionsDialog above its gallery. The options dialog owns its move or removal request, and the gallery applies the result when the dialog closes. The media event fields
are `openMediaActions`, `openMediaArtwork`, `mediaArtworkChanged`, and `mediaItemChanged`.
Artwork editors publish changes with the item ID, image type, tags, and account context. If a committed backdrop edit lacks a fresh inventory, MediaActionsController owns one recovery read for that item and session so dismissing the editor does not interrupt the update.
Pages update their retained item data or reload it. Cards render from their owner's content. See [Media Actions](.docs/feature/media-actions.md) and [Artwork](.docs/feature/artwork.md).

The Live TV guide, tuned-channel airing lookup, JellyfinApi and channel favorite operations publish `Events.Auth.TokenRejected`
with the SHA-256 fingerprint of the token used by the rejected request. Callers with the rejected token use
`AuthToken.PublishRejection(token)`, which returns the published fingerprint or an empty string
if fingerprinting fails. JellyfinApi publishes the rejection for the session that issued a channel, schedule
or recording request. The returned publication flag prevents duplicate handling. AuthController compares the
fingerprint with the active token and owns session expiration. MainScene routes
its `sessionExpired` notification to sign-in. MainScene skips the guide and player
when registering task observers. Other consumers of shared playback tasks and
Home's On Now shelf keep their existing routing. A missing or mismatched fingerprint
leaves the active session in place.

## Navigation and overlays

The overlay feature owns the shared `Overlay` enum in `features/overlay/helpers/Overlay.bs`.
Request producers, registered handlers, and close dispatch use its members as routing IDs.
Feature components own the menu choices and events that lead to those requests.
See [Overlay routing](.docs/feature/overlay-routing.md).

`MainScene` routes between major surfaces. Feature pages emit narrow event-like
fields such as selected items, close requests, or overlay requests rather than
delegating their internal task workflow to the scene.

Dynamic pages are hosted under `dynamicPageHost`. Pages are responsible for
activation, deactivation, focus restoration, and clearing stale local state.

Dialogs that must cover the current page and header are requested through
`OverlayHost`. The originating page emits an `overlayRequested` assocarray that
identifies the dialog/content component, open function, close field, source page,
and feature payload. `MainScene` routes the request; the feature handles the
result and restores focus.

Message presentation uses a dedicated top-level OverlayHost above ordinary overlays
and the spinner. AppMessage.Show/Dismiss route through narrow MainScene interfaces.
MainScene owns deferred opening, deduplication, modal focus protection, and return
focus; MessageDialog and MessageContent own frame, layout, acknowledgment, and
scrolling. Dismissal releases retained node references. Successful background work
must not dismiss messages. Home aggregates failures within its current refresh
before presenting them; progress and empty-state labels remain with their owners.
MainScene routes Home hiding through hideHome() and suppresses outgoing refresh
messages during page/session cleanup. Home owns that refresh-level suppression.
Message acknowledgment respects the current confirmation host and blocking spinner
before restoring older focus. MainScene chooses the active layer; the Settings
failure dialog owns its default Keep editing focus through the Dialog focusContent
interface. Message dismissal does not restart save progress or make save decisions.

The same confirmation host also preserves the Application Log dialog while its
feature-owned upload confirmation is open. MainScene routes the result to the
correlated active owner; LogDialog owns availability, the captured snapshot,
upload state, task cleanup, and acknowledgment messages. ClientLogUploadTask owns
configuration reads and plain-text uploads with explicit session data. LogContent
owns scrolling and Send navigation. See [.docs/feature/log-upload.md](.docs/feature/log-upload.md).

## Requests, responses, and state

Subtitle-specific code lives under `features/subtitles/`. Its `controllers/` directory
holds both controllers. The `settings/` directory holds the dialog session adapter
and editor UI. The `tasks/` directory holds AccountSubtitleTask. The `helpers/`
directory holds account preference, selection, delivery, capability, and burn-in rules. All three builds map the
feature into `pkg:/components/subtitles/` and `pkg:/source/subtitles/`. Rooibos specs mirror
the packaged directories. The production function-header audit includes the feature tree.

SettingsDialog creates a SubtitlePreferencesController for each account editing
session. The controller owns pending and original preferences, the language
catalog, and correlated AccountSubtitleTask requests. SettingsDialog owns
save-on-close sequencing, the delayed blocking spinner, local persistence, and
the Retry/Discard/Keep editing presentation through the confirmation OverlayHost.
SettingsContent captures return focus and retains the complete local settings
snapshot. SettingsSubtitlesPanel owns both editor pages, the language picker,
and subtitle control focus. The account task receives explicit session data.

- For active-session Jellyfin requests, pass the issuing `sessionGeneration` and
  operation inputs such as library and item IDs. Include `server` for workers
  that resolve media URLs, or `userId` for a request body or response correlation
  that needs it. Playback reports and cleanup carry the generation of the session that started playback.
- Task responses should include a success field, correlation identity such as
  `itemId` or query ID, payload data on success, and an error message on failure.
- Use `AsyncLifecycle` when responses can arrive after a page changes. Use
  `LatestRequestLifecycle` when Task work must serialize replaceable requests:
  it assigns request generations, coalesces pending work, and rejects stale
  responses even when two generations target the same item. When a response
  observer needs to start pending work immediately, use `TaskPool`.
  Supply the task type, response callback name and optional state callback name.
  The pool creates one child on the owning component and registers its observers.
  It creates a second child only if the first is running at dispatch, then rotates
  between the two, skipping busy tasks. With both busy, `Run` returns false.
  `Stop` stops all allocated tasks. Features retain their own retry and
  ordering policies. Pool logs identify the owner and task type without payloads.
- API response data uses Jellyfin's PascalCase field names. Component-owned view
  models may use locally defined lower-camel-case fields.
- Group related component state under a named state object rather than adding
  several unrelated `m.*` variables.

Media Actions submits each watched, favorite, and confirmed delete to
MediaActionsController. The controller retains independent tasks until their
response or deadline. OverlayHost presents the dialog and restores focus. MediaActionsController handles
selection, deletion confirmation, and result publication. MainScene handles series and season navigation.
Pages subscribe to `Events.Media.ItemChanged` and update their own content
for matching server and user IDs. See [Media Actions](.docs/feature/media-actions.md).

## Theme state and rendering

The theme preference remains in SettingsStore's per-account registry data.
`source/main.bs` creates the observable global string field `theme` with Blue
before creating MainScene. MainScene's `syncTheme` is the runtime writer: settings
fan-out publishes the loaded or committed account theme, while login routing and
application reset restore Blue. Settings selection previews travel through
SettingsContent, SettingsDialog, and OverlayHost events to syncTheme without
changing committed settings. Dismissal restores the current session theme. Components read the global value without registry
access or knowledge of the active session.

`ThemeBackground` owns the app-shell background's solid backing Rectangle and themed gradient
Poster, reading the current theme during initialization and observing subsequent
changes. `source/appearance/Theme.bs` owns normalization, background colors, and image paths. MainScene
hosts a single ThemeBackground behind its pages and overlays. Up Next has no
local backdrop and shows this same background after the player is removed. HeaderDropdownMenu
also observes the global theme and applies the Theme.HeaderMenu palette to its
background layers, identity divider/text, and existing menu item buttons. Theme
asset paths are centralized under images/themes/{theme}, with fhd/hd variants
for nine-patch menu and dialog assets. Shared Dialog observes global.theme and
uses Theme.DialogPanelUri to update its frame without replacing content or focus. The existing Theme.Get palette used by other controls
remains unchanged. SquareButton observes the same global field, applying its
Theme.SquareButton palette to fixed tiles, wide-button tints, and active text.
Header observes theme changes and supplies Theme.AccountBadge colors to the
badge; AccountBadge continues to own its renderer-compatible compositing.

## Theme audio ownership

ThemeAudioController owns theme-song lookup, stream resolution, and audio playback.
Movie and TVShow emit source requests with explicit session data and sourceItemId
after loading eligible metadata. MainScene routes these requests and submits the
series source after a single-season shortcut opens TVSeason. TVSeason owns no
theme lookup, and direct season entry does not start theme music.

Lookup and stream resolution have separate correlated latest-request lifecycles
and bounded task pairs. New source selections invalidate old stream work immediately;
stop, navigation away, playback, trailer opening, settings disable, and session
replacement invalidate outstanding work. Theme lookup can survive removal of the
skipped series page. Trailer closure resubmits the retained source request through
the normal routing checks.

## Media flow

The DVD library and native playback feature is under `features/dvd`.
Its StartupArtwork helper owns the authenticated, rounded poster shown only during
initial loading, reusing the library selection's poster request and scaling its
card size and mask together by 1.5×,
with stale-image guards and release
when the first menu/content is ready or the session is cleaned up.
`DvdLibraryPage` also owns in-memory title/release-date sorting and account/library
browse preferences through the existing LibraryViewStateStore with DVD-prefixed
keys. Its feature-local LibraryBrowse helper coordinates shared Browse By/Sort
controls and BrowseDialog via OverlayHost; MainScene passes the account key and
routes close events only. DateTime owns calendar-date parsing for sorting. Full
metadata endpoints are not fetched for cards or sorting. DvdLibraryPage owns a fixed
five-column poster layout and the title-only beta notice with centered text;
DvdPosterCard consumes its shared grid spec for image size, masks, and request widths.
SettingsStore owns the account-scoped DVD menu highlight mode; title columns are not a setting. SettingsContent owns the DVD category via its DvdSettings helper
and layout-only SettingsDvdPanel; the Libraries table excludes DVD titles.
MainScene passes the normalized highlight choice explicitly when opening DvdPlayer;
rectangle mode bypasses sheet loading. Folder cards remain four-column thumbnails.
`DvdLibraryPage` owns correlated catalog and library requests, automatic
single-library entry, placeholder library cards, metadata grouping, poster presentation,
and retained grid focus. Its `DvdPosterCard` owns authenticated image loading and
stale-load isolation. `helpers/LibraryModel.bs` stays feature-local. Multi-disc
selection uses `Dialogs/DvdDiscDialog` through the top-level OverlayHost.
The feature-local Paths namespace validates returned UUID-scoped relative paths,
including metadata poster version queries, for tasks and rendering.
MainScene passes explicit session context and retains the hidden browser while
DvdPlayer is active. Player exit restores the retained browser grid and focus without rebuilding posters;
DvdLibraryPage separately refreshes and merges disc user data for resume availability;
browser exit returns Home. DvdLibraryPage owns inline catalog/library navigation: a single library is opened directly, multiple libraries use four-column landscape cards with supplied authenticated artwork. The browser is transparent beneath the shared header/clock; only DVD menus and playback hide the header. Global reset cleans up both pages. Disc
menus and finite media now come from the plugin's libdvdnav session snapshots.
DvdPlayer owns revision-checked state, serialized command intent, button focus,
and authenticated menu/finite-media rendering. Its local Playback helper reports
actual Roku started/progress/pause/resume/EOF events; encoding completion alone
never advances the DVD. Options requests the authored main menu; playback Back requests the backend last-menu checkpoint. Back dismisses visible controls first and exits from authored menus/errors.
DVD automatic menu continuation remains backend-owned, without a countdown UI.
Finite still completion remains task-owned. Menu updates preserve unchanged media
and local focus; successful command acknowledgments reconcile backend selection.
DvdSessionTask owns start, status polling, command retries, heartbeats, timed still
completion, final-position stop before DELETE, and cleanup after a cancelled/lost start request.
DvdPlayer's Resume helper owns startup choice and resume-unavailable fallback.
Lifecycle owns final-position capture, exit/restart/failure teardown, and detaching
the session worker before releasing media. The session task classifies a missing
established session; DvdPlayer owns one automatic reopen from an expired menu,
clearing old commands and using a new session identity. A shared resource-release path leaves
the worker running to complete stop/DELETE and its cleanup-completion signal. Dialogs/DvdResumeDialog reuses DvdPickerContent with
two rows through OverlayHost. MainScene only routes these overlay events.
DvdLibraryPage owns correlated bookmark refresh and pending selection by group key.
The session task signals cleanup through a per-session completion node; MainScene
hands that node back to the browser on immediate player exit. The browser observes
completion before refreshing user data, without owning or cancelling the session
worker. Initial startup choices are consumed when a session snapshot is accepted.
Static mappings and the old DvdPlaybackTask are removed. DVD tasks pass the generation from MainScene to
JellyfinApi.Starbase.Dvd for every request. The player and browser retain explicit
credentials for Roku media and image loading. If the generation changes, the worker
abandons remaining requests and still signals cleanup completion.
The existing playback controllers are not involved. See
[.docs/feature/dvd-menu-demo.md](.docs/feature/dvd-menu-demo.md).

DvdPlayer's Presentation helper owns control show/hide, auto-hide timing, spinner
presentation and player focus recovery. Session/media handlers update state and
enter one presentation reconciliation path; TransportControls only derives control
data and issues transport intent. Filter transition completion is reconciled before
presentation; messages are emitted afterward. Timeline ticks remain independent.

DVD menu rendering reconciles declared background sources independently of hotspot
updates. MenuNavigation owns local selection, backend selection reconciliation,
directional neighbors and auto-action dispatch; rendering never chooses focus.
Artwork or highlight-sheet changes within the same menu instance preserve local
selection. A changed valid menuContinuation.menuInstance, changed button data,
backend-selected button or command acknowledgment reconciles backend selection.
Missing instance identities retain the button/selection comparison.
Unchanged buttons retain their nodes unless their display scale changes. The feature-local rendering helper owns background reuse, ready-still
retention and overlay replacement; MenuPreview owns HLS/MP4 playback, fallback,
loop covering, cooldowns and preview event cleanup. DvdPlayer owns pending
navigation visibility and command locks. Unchanged sources keep playing through
menu/preparation updates; content playback clears menu media before presentation.
Rendering owns the menu background reveal gate; MenuPreview releases it on usable
video progress or fallback, while static menus release it when their image is ready.
Presentation owns the startup cover/spinner and focus gating. Replacement menus
retain the previous ready still until reveal; unchanged backgrounds bypass this wait.
The renderer's feature-local HighlightSheet helper validates optional authored
session-selected sprite descriptors against live raster bounds and button IDs,
and owns authenticated sheet loading, crop/transform presentation, rectangle
fallback, a two-second maximum hidden-highlight wait, and stale-load/timer cleanup.
The wait never cancels image loading; late artwork can replace the rectangle.
DvdPlayer supplies command activation/acknowledgment state; live session buttons
remain authoritative. The backend owns stream/palette/menu-context selection;
the client never chooses manifest variants. Immutable sheet path/dimensions own
image identity independently of sprite mappings and menu background identity.

DvdPlayer's feature-local Timeline helper owns current-snapshot cache lifetime and
visible timeline presentation. features/dvd/helpers/DvdTimeline.bs owns pure numeric/range
validation and binary position lookup. Visible updates lazily prepare the accepted
mapping once and combine it with local Video position; hidden controls skip that
work. Every accepted snapshot invalidates the cache, including equal revisions;
video release clears it. DvdPlaybackControls receives only derived presentation.
Position updates never invoke control focus or filter refresh;
session revisions and playback identity govern mapping lifetime. The controls
render the standard-player timeline geometry without networking or seeking.
Existing 15-second server progress reporting remains independent.
DvdSessionTask forwards same-revision snapshots for advancing timeline coverage;
the player's equal-revision path refreshes data without restarting media or controls.
Commands carry snapshots in their acknowledgments without a duplicate snapshot event;
both event forms enter one guarded page receiver. Presentation show/hide does not
request session work; controls use the latest available snapshot.
Its feature-local Scheduling helper owns status deadlines: no routine status
polling for playing or awaiting-completion playback,
one second for startup/menu evaluation, two seconds for unknown menus/stills or pending filters. Explicit waitingForInput menus disable status
polling while retaining heartbeats; scheduled menus use a server-relative expiry
anchored to a local monotonic deadline and keyed by menu instance/timer identity.
Commands take priority over scheduled GETs, and accepted snapshots reconcile
the deadline. Successful session-renewing requests reset the 30-second heartbeat
deadline; finite-still deadlines and completion retry timing remain separate within
the same task, with no second poller.

DVD playback filter selection is owned by DvdPlayer's feature-local Filters helper.
DvdFilterModel carries presentation and selection/refresh intent between that owner
and the centered DvdFilterDialog/DvdFilterContent through OverlayHost.
DvdFilterContent owns three-column remote navigation, Clear focus, and filter-ID
focus retention. Its MarkupLists render/scroll five rows per column without owning
remote input; DvdFilterItem derives rounded-card focus and checkbox presentation
from row data. DvdPlayer consumes the API categories/noFilter catalog and publishes
capability-aware effect/Clear availability. No category inventory or flat-catalog
compatibility lives in the renderer.
Unchanged presentation is suppressed at the owner and row boundaries; filter
intent may queue behind progress, with revision/position captured by dispatch. MainScene
routes close events only. DvdFiltersTask owns authenticated filter catalog and detailed capability requests through the Filters endpoint; DvdPlayer owns their lifetime and session-scoped capability timer.
Startup discovery gates both Playback Filters entry points, with active-effect
Clear access retained when capability drops. Menu Play/Pause opens the same picker;
content Play/Pause retains transport behavior. DvdPlayer's presentation helper owns
the once-per-session five-second menu hint, fade, and teardown; it never takes focus.
Discovery tracks transport failure separately from capability and retries the failed
catalog request after 5/15/30 seconds using its existing timer and request guard.
Successful responses reset transport retries. Capability checking backs off to a
one-minute cap; picker reopening reuses a successful session catalog, while Options
explicitly refreshes. Cleanup cancels pending work and deadlines.
Menu filter commands omit playback identity/position and retain menu media.
DvdFilterItem uses fixed XML positions for consistent top padding regardless of description length.
DvdSessionTask's Filters helper owns setFilter serialization, recoverable rejection
handling and request-correlated late acknowledgments. It polls the existing session
status instead of creating a competing session worker. Selected-versus-rendered
state is distinct from command acknowledgment. Every actual title filter change
uses the existing playback-identity replacement path, including shader-to-shader;
Roku starts the replacement at zero and reconciles the session pause state.
DvdPlayer also owns a cancellable blocking filter spinner from selection through
replacement readiness; acknowledgment alone does not clear it. The dialog closes
on selection, and failures use AppMessage. No filter preference is persisted.

StarbaseController owns one authenticated discovery attempt per connection,
task cancellation, response correlation and the credential-free capabilities
snapshot. MainScene starts discovery on authentication, resets it on logout
and login routing, and forwards each module to its consumer. Settings reads
the installed version independently of module availability. Authentication
expiry events carry the session generation so stale failures cannot affect a
new account. Other discovery failures are logged and silently disable Starbase.

The DVD feature's HomeEntry helper composes a local DVDs card
into My Media without adding it to server library data or Recently Added queries.
Home owns row visibility and focus; MainScene routes selection and browser return.
The header has no DVD entry. Discovery does not load libraries, poll, or participate
in playback return. Home artwork uses Images/Home with the encoded tag directly;
library and title artwork use supplied tag-versioned image paths. VideoMediaCardBase
supports optional image headers and isolates authenticated Poster reuse; DVD path
construction/validation remains feature-local.

DVD transport controls remain feature-owned: DvdPlaybackControls owns the compact
bottom metadata/Play-Pause presentation, focus, reduced gradient and shared Clock
visibility through its parent overlay, and emits narrow intent events.
DvdPlayer's TransportControls helper owns availability, local/server pause
reconciliation, and overlay timing; DvdSessionTask returns authoritative snapshots
with command acknowledgments. Accepted main-menu or last-menu navigation revokes the previous Video
before subsequent media begins. PlayerToolbarButton/assets are reused without
changing standard player controls. Previous/Next and title timelines are deferred.
See [.docs/feature/dvd-playback-controls-handoff.md](.docs/feature/dvd-playback-controls-handoff.md).

Libraries own loading, filtering, paging, and their grid state. Selecting an item
emits the context required to open a detail page. Detail pages own metadata,
watched state, stream selection, local browse state, and playback selections.
Playback is launched using a selection payload containing the item identity,
media context, resume position, selected streams/mode, and any applicable queue.
Progress and watched-state results flow back as narrow events so the originating
surface can update its data.

`MediaOptionsDialog` is shared by movie/episode detail pages and VideoPlayer.
Its content owns an initial snapshot and pending selections; Back publishes one
change-only result through OverlayHost. Pages own applying those selections.
VideoPlayer owns a single combined commit that selects local updates or one
correlated playback restart. Effective changes resume playback; unchanged closes
preserve prior playing/paused state. MainScene
and PlaybackController route the overlay without applying individual options.
MediaOptionsSession calculates display defaults and detail-page stream changes
without side effects. Its context accepts selection intent and an optional resolved
subtitle index separately; playback supplies both and detail pages supply intent. ActivePlayback owns accepted stream indices; subtitle request intent remains separate
from the resolved subtitle index used for same-title recovery. VideoPlaybackInfoTask
owns bounded automatic-subtitle discovery and delivery negotiation; startup
restoration intent stays on the playback request until the first playing state,
including across recovery retries.

`PlaybackController` selects and owns the active player node. It creates the
player, routes its events, captures the restoration request, and tears it down.
`VideoPlayer` owns on-demand playback state, queue transitions, and Roku runtime
mechanics. `LiveTvPlayer` owns channel playback, guide-window presentation,
and airing timing. Each player binds a SubtitlePlaybackController to its own native Video node and
forwards track-availability notifications. The controller attaches external tracks,
applies local selections, and restores the previous caption mode on release.
Both players use the playback-info and playstate tasks and
the same retry-mode policy. Each player owns its own recovery and presentation.
The scene-owned `LiveTvPlaystateReporter` serializes Live TV reports across
player teardown and replacement. `PlaybackController` supplies its reference
when it creates a Live TV player.
`MainScene` owns page visibility, navigation, and focus restoration.

`LiveTV` owns the recording timer snapshot and serializes recording actions.
`LiveTvRecordingTask` reads and mutates Jellyfin timers using the session passed
by the guide. The grid emits the focused airing and draws its red dot from the
snapshot, independently of the schedule batch cache. An acknowledged write
updates the snapshot when the timer list is temporarily unavailable. The task
retries the read and the guide tracks snapshot confirmation separately from
the displayed timers. Recording changes require a confirmed snapshot. The
guide owns the captured program for its options menu and dispatches Watch and
channel favorites through the existing guide actions even while the timer
list is unavailable.
MainScene routes the program-actions dialog through OverlayHost using scalar
guide and request IDs. The guide captures the offered recording command and timer ID. Only explicit dialog
selection dispatches a write. The task rechecks the timer identity and the available
command before creating, canceling, or stopping a recording. See
[Live TV Guide](.docs/feature/live-tv-guide.md).

Multi-version movies retain a `MovieVersions` context separately from their
selected source metadata. Movie owns the detail-page choice; MediaOptionsContent
owns pending version drafts and correlated MovieTask loads; VideoPlayer owns the
combined restart and accepted selection. MovieTask and direct playback resolution
use JellyfinApi.Items.GetById with the appropriate metadata fields. Playback
requests/restoration retain the complete catalog, while timeline requests and
resume data use the selected version. MainScene remains a router.

Remote Play remains page-owned input handling: browsing pages emit a focused
playback selection, while detail pages reuse their existing Play/Resume builders.
MainScene owns one shared playback return context and player routing for ordinary
video, remote Play, and albums. Launch callers provide an explicit origin before
it is hidden; player closure and next-episode cancellation share restoration.
Pages retain metadata reconciliation and focus ownership. Person retains the
suspended launch's context/snapshot for its temporary detour; new launches replace
the active destination. PlaybackController exposes the owned player restoration
snapshot without owning navigation destinations.
VideoPlaybackInfoTask owns direct-launch item hydration before negotiation;
VideoPlayer retains accepted metadata through its normal recovery lifecycle.
AudioPlayer continues to own ordered album playback and pause/resume behavior.

## Collection browse preferences

VideoLibrary owns per-collection browse/sort restoration and normalization before
its initial item request. It saves non-default choices per account and collection,
and removes the saved preference when the user restores Title, ascending.
LibraryViewStateStore saves or removes one preference record and skips unchanged
writes. It enumerates stored preferences directly from registry keys rather than
maintaining a separate index. Save also deletes any obsolete index in the same
flush; Remove deletes only the requested preference and reads never perform cleanup.
Registry operations are assumed available; persistence
failure does not interrupt browsing or trigger recovery or acknowledgment messages.
MainScene retains its existing navigation role.
Other library persistence behavior and collection browse capabilities are unchanged.
See [Collection Browse Preferences](.docs/feature/collection-browse-preferences.md).

## Movie supplemental content

MovieSupplementalContent owns the movie's Extras/Cast region, correlated extras
loading, row visibility, and retained row/item focus. Its local Loading helper
coordinates MovieExtrasTask through LatestRequestLifecycle; MovieExtraItem owns
card rendering. Supplemental content also owns the count-based catalog decision,
loading hold, and catalog-resolution state. Movie supplies session context, the
SpecialFeatureCount hint/resolved metadata, and people, positions the region,
and routes its selection events. Extras use the existing player/return path with
the extra's own identity and standalone playback policy. MainScene remains a
router. See [.docs/feature/movie-extras.md](.docs/feature/movie-extras.md).

## Trailer playback

Trailer code lives under `features/trailers/`. All three builds map its
`components/`, `tasks/`, and `helpers/` directories to `pkg:/components/pages/Video/Trailers/`,
`pkg:/components/tasks/Video/Trailers/`, and `pkg:/source/trailers/` respectively.
Rooibos substitutes its TrailerPlayback XML fixture and uses the production playback script.

Movie and TVShow expose trailer availability through VideoToolbar and emit a
narrow overlay request carrying item and explicit session context. TrailerDialog
owns the catalog/selection/resolution lifecycle under the top-level OverlayHost;
TrailerContent and TrailerListItem own picker presentation. TrailerDialog has one
state transition path for frame visibility, resolution Spinner, interaction, and
focus. Each selection carries a playback identity, and completion must match both
that identity and the active player. Local attempts use fresh TrailerPlayback
nodes; teardown clears ownership before stopping players or dispatching cleanup.
The toolbar derives visibility and singular/plural text from trailerCount alone.
TrailerPlayback owns
a separate fullscreen Video node and reports completion to TrailerDialog. The
dialog keeps its frame hidden during catalog discovery and single-trailer playback;
a single trailer returns directly to details, while multiple trailers return to
the retained picker. Shared Spinner children own loading visuals during resolution
and playback buffering. Single-trailer failures travel in the overlay close result
so MainScene can display AppMessage after restoring detail focus. MainScene only routes the overlay, suppresses competing theme audio,
and restores the originating toolbar and eligible theme on normal closure.

Trailer tasks perform catalog lookup, YouTube metadata and stream resolution,
and session-scoped local-transcode cleanup. Local trailers reuse
VideoPlaybackInfoTask negotiation without entering VideoPlayer's queue, resume,
watched-state reporting, or Up Next lifecycle. Source helpers isolate trailer
normalization and YouTube's provider-specific protocol. OverlayHost invokes
explicit cleanup before removal, including cancellation during navigation.
See [.docs/feature/trailers.md](.docs/feature/trailers.md).

### YouTube trailer quality ownership

YouTubeTrailer resolves provider responses within a shared request budget;
YouTubeTrailerQuality inspects HLS and ranks compatible HLS/progressive candidates
against a 1080p target. TrailerResolveTask passes the candidate array to the
trailer dialog, which delegates YouTube playback to YouTubeTrailerPlayback.
That component alone owns bounded startup fallback and fresh child-player
lifetimes. TrailerPlayback reports failure/completion/cancellation and whether
playback ever started; it contains no provider-specific retry policy. Local
trailers continue through the existing Jellyfin negotiation and cleanup path.
See [Trailers](.docs/feature/trailers.md).

## Build and test boundaries

`bsconfig.json` builds the production channel. Component-specific pure playback
helpers for controls, playback information, segments, metadata, and stream selection
live directly in `source/video-player-helpers`, using responsibility-named
namespaces. Purity means independence from component `m` state, not necessarily
use by multiple components. Production, Rooibos, and automation builds include
them through the ordinary `source/**/*` rule; their repository and package paths match without
remapping. Their pure unit suites live in
`tests/rooibos/specs/source/video-player-helpers`. Trickplay calculations live in
`features/trickplay/helpers/`. All three builds map them to `pkg:/source/trickplay/`,
and their suite lives in `tests/rooibos/specs/source/trickplay/`.

`bsconfig-test.json` builds the Rooibos channel. It remaps test specs into the
package's `source/tests` tree and also includes component scripts so `@SGNode`
tests execute against real SceneGraph nodes. Specs for the grouped source helpers
mirror their production directories under `tests/rooibos/specs/source/`.

`bsconfig-automation.json` builds the real Starfin channel with RTA's
OnDeviceComponent included and `enableRta` enabled. The off-device tests under
`tests/automation/` deploy and control that package, reset the sideloaded
development channel registry before the suite, authenticate with its local test
account, inspect the running scene, and write HTML reports and screenshot
evidence under `out/automation-results/`.
The shared manifest disables RTA by default, and only the automation build
overrides that value. Automation components and runtime initialization are not
shipped in the production or Rooibos packages.

Available checks (choose according to the development stage and change scope):

1. `npm run validate` for the production build.
2. `npm run test:build` for test compilation and packaging.
3. `npm test -- --host <roku-host> --password "<developer-password>"` for the
   full runtime suite on a Roku development device.
4. `npm run automation:test` for the RTA device smoke suite and evidence report.

The user owns the development-cycle boundary. Follow the development-cycle
verification gate in AGENTS.md: during an open cycle, implement changes, update
tests, and review code and diffs without running builds, automated validation,
tests, UI automation, device checks, or deployments unless explicitly requested.
Finishing an implementation turn or implementing a plan containing verification
steps does not authorize those checks. Runtime uncertainty does not create an
exception; describe it and defer verification.

When the user declares the cycle complete or explicitly requests comprehensive
verification, run the full device suite for component, observer, focus, field-type,
and Roku runtime behavior changes, plus applicable UI automation. Compilation
alone cannot validate those semantics. Report completed checks and deferred
verification without treating deferred checks as a blocker during development.
Keep credentials out of version control and command examples with real values.

## Generated and local files

`build/`, `out/`, `node_modules/`, local deployment configuration,
`tests/automation/.env.automation`, and logs are not application source. Preserve
unrelated working-tree changes and follow the special handling for user-owned
files documented in `AGENTS.md`.

## Settings presentation and persistence

SettingsDialog owns its fixed dimensions, SettingsContent owns the card width,
and SettingsCard owns its content inset and native radio focus overhang. SettingsCard
derives radio geometry and owns reusable card rendering. SettingsNavigation identifies the subtitle category. AccountSubtitles names
the editor controls and pages. SettingsContent creates Libraries
initially and retains other panels on first visit. It supplies the subtitle panel
with retained account state, language choices and the local burn-in setting.
SettingsStore persists burn-in per account. SettingsMigration removes the
obsolete device-wide key during settings loading. Accounts without a saved value use
During transcoding.

Subtitle navigation uses two fixed pages (Jellyfin preferences, then local
burn-in) with a non-focusable chevron/page indicator and a short fade. SettingsSubtitlesPanel handles paging.

SettingsContent owns the media-layout radio cards, edited snapshot, and two-page
navigation independently of subtitle paging. The first page contains paired
Movie/Music and TV Series/TV Episode rows; the second contains Theme music.
SettingsCard owns rendering and radio geometry, preserving explicitly declared
card widths. SettingsStore retains independent account preferences for movies,
TV series, TV episodes, and music, with legacy compatibility on read and cleanup
through the settings migration helper. Detail pages own applying their preferences; MainScene includes
MusicArtist in its committed-settings fan-out.

SettingsContent owns paired badge-style cards in Theme and the original
single-page TV settings layout. MainScene publishes
the per-account count preference through the same preview/commit boundary as
watched style. MediaStatusBadge observes both badge preferences and owns numeric
and watched-check presentation; owning cards retain placement and eligibility.
Library, Home, Search, TVShow and TVSeason own aggregate count refreshes through
local UnwatchedEpisodeCountRefresh children with explicit session data. The
refresher only coordinates correlated Task requests; pages merge returned server
counts into canonical data and existing ContentNodes without changing focus.
See [Watched Indicators and Unwatched Episode Counts](.docs/feature/watched-indicator.md).

## Startup account selection

MainScene gates startup before authentication when the device-wide account
selection preference is enabled and multiple signed-in accounts are saved.
It owns startup route/busy state and a temporary AccountPickerPage in the
XML-declared startupAccountHost above the background and below Login/overlays; the page
hosts the same AccountPickerContent as AccountPickerDialog. Shared content
chooses horizontal avatars for one server and vertical address-bearing rows for
multiple servers. AuthController enumerates signed-in accounts without exposing
tokens and retains ownership of authorization and active-account persistence.
The existing authenticated-session path applies the selected server and account
settings before Home activation. Deep links stay deferred until authentication.
See [.docs/feature/account-selection.md](.docs/feature/account-selection.md).

## Settings registry migrations

`SettingsStore.Load()` synchronously invokes `SettingsMigration.Migrate()` before
reading account or global settings. The helper checks for obsolete keys across
all existing accounts and performs global cleanup. No version marker is used;
completed migrations perform no writes or flushes. Failures are contained and
retries depend on obsolete data remaining visible in the registry. SettingsStore
retains read-time legacy compatibility. Normal saving owns current
preferences only. Migration never calls Load or Save, avoiding recursive loading
or saving unrelated defaults. No startup task or background registry writer is
introduced. See [Settings Migrations](.docs/feature/settings-migrations.md).

## Playback preferences and interval picker

SettingsContent owns the single-page Playback editor: next-item playback, paired
intro/credits automatic-skip preferences, and the compact fallback interval button.
The former Credits category is consolidated into Playback without changing the
fallback registry key or behavior. SettingsDialog correlates interval-picker
requests/results; MainScene routes them through the existing confirmation
OverlayHost to preserve Settings underneath. NextEpisodePromptDialog owns picker
closure and NextEpisodePromptContent owns the nine choices. Selection edits the
pending Settings snapshot; cancellation preserves it; both restore editor focus.

VideoPlayer owns automatic official-segment actions and handled range identities.
Its updatePlaybackActions coordinator separates eligibility and execution from
manual presentation, running after startup pause/focus restoration. Pending pause
acknowledgment prevents stale playing events from triggering actions. Existing seek
and completion paths remain canonical. Media-segment state retains handled ranges
and an unconfirmed automatic-seek destination through same-item recovery; recovery
uses that destination until an accepted position confirms it. Explicit seeks clear
the pending destination, and normal teardown clears both. Explicit preference
booleans continue through playback requests.
The timed fallback remains manual. See [Next Item Playback](.docs/feature/next-item-playback.md).

## Home reconciliation and audio reporting

HomePage owns page-wide activation and completion sequencing, plus raw items and
refresh bookkeeping for its other shelves. HomeWatchingController owns the watching
requests and reconciliation. Each owner uses HomeRefresh to track revisions and
reconcile newer media changes into responses. MainScene routes normalized media
changes and activation events. HomeShelf owns presentation and item focus.

AudioPlayer owns track selection and player observations. The scene-lifetime
AudioPlaybackReporter owns ordered audio reporting and terminal retry independently
of page teardown. MainScene supplies its reference and routes account-matched outcome
events, without owning report queues or API calls. PlaystateTask remains the API
boundary. Audio, video, and Live TV reports share the ten-second timeout in JellyfinApi.Playback.Report.
Home defers listening snapshots while terminal writes are pending. Completion focus
is established before acknowledgment messages capture their return target.

### Account identity and picker recovery

AuthStore owns account keys in the `<hostname[:port]>/<user-id>` format used by
Starfin 2.2.1. It normalizes and lowercases the server, removes the HTTP/HTTPS
protocol and path/query/fragment, retains explicit ports, and appends the user ID
without encoding or case changes. AuthController loads its saved session directly.
Picker presentation uses `Url.ServerIdentity` to compare normalized server
addresses, retaining scheme, port and case-sensitive path distinctions; this
comparison does not determine account storage keys.

MainScene retains originating surface and selected account identity while a dialog
switch is pending. Connection failures reopen that picker and restore selection;
success and expiry clear the pending context. The shared picker owns account
focus identity and publishes its vertical/horizontal presentation decision.
Containers choose width and capacity: startup has five horizontal slots, the
dialog three. Geometry updates do not rebuild list content; forget confirmation
uses an independent preview.

### Combined Home watching row

One HomeWatchingController child owns Continue Watching, Next Up, recent episode
history, and hide preferences. It publishes finished row ContentNodes to HomePage,
which attaches them to shelves and observes the controller's loading status. Both
use HomeRowContent to build cards consistently. The controller
uses RecentPlayedEpisodesTask when the resolved layout combines the two shelves.
Both presentations reuse HomeShelf. The Home-local HomeFocus helper captures, resolves and restores
one pending return target across playback and row reconciliation; live native
shelf focus supersedes deferred state. Source-aware projection retains unaffected
shelf content in separate mode. SettingsContent owns the lazy Home panel, which
contains the combine preference and the existing episode artwork preference. See
[Combined Home Watching Row](.docs/feature/combined-home-watching.md).

### Jellyfin Home layout

HomePage owns session-scoped display preferences and the resolved Home layout.
HomePreferencesTask reads Jellyfin display preferences with explicit session data;
HomeLayout normalizes slots and derives enabled sections and effective combining.
Home-local HomeLayoutLoading coordinates loading, fallback, dependencies and order.
Initial/full refresh resolves preferences before content; playback refresh reuses
that layout. The same eligibility path gates reconciliation requests. AuthController
continues to retain library exclusions, and MainScene remains a router. See
[Home Layout](.docs/feature/home-layout.md).

### Feature authentication and Settings registration

JellyfinApi reports current-session token rejections for theme audio, deep links,
Live TV tuning and local trailer playback. AuthController owns session expiry.
MainScene pauses deep link resolution and routes to sign-in, which stops theme
audio, removes the player and closes the overlay. TrailerDialog still reports
rejections for its directly loaded catalog through AuthToken.PublishRejection.

SettingsContent owns a single ordered category definition containing presentation
metadata and user/device membership. List metadata and storage are derived from
that definition; SettingsNavigation.Category names all existing indices. Local
category handlers and lazy panel ownership remain unchanged.

DVD recovery keeps ownership at existing boundaries: DvdPlayer cleans up and emits
an account-scoped authenticationRequired event; MainScene routes it through normal
sign-in recovery. DvdSessionTask owns the 30-second unconfirmed-filter-admission
window and session cleanup on expiry. Confirmed pending commands retain their
existing acknowledgment flow. Catalog parse failures reuse the player's discovery
failure presentation rather than introducing a second validity state.
