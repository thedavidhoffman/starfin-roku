# Movie Detail Browsing

Movie detail pages opened from the video library expose previous and next title
controls in the cinematic layout. Selecting either control updates the existing
Movie page with the chosen library item and preserves the library browse index.

Movie metadata loading uses the shared `LatestRequestLifecycle` helper. The page
keeps one active `MovieTask` request and replaces a single pending request
whenever the user navigates again while that task is running. Every request gets
a monotonically increasing `requestId`, which `MovieTask` echoes on success and
failure. Only the response for the latest generation may commit page state. A
stale response advances the pending request without rendering old metadata or
ending the loading state.

Movie starts with one `MovieTask`. If a response triggers a pending request
while that task is still running, `TaskPool` creates a second task with the same
response handler. The pool then reuses both tasks, skipping whichever is busy.
If both nodes are busy, Movie completes the request as a load failure, clears
the spinner, and allows the next load to proceed.

The shared spinner remains active across stale responses and is hidden only
after the current title's metadata request succeeds or fails. This allows rapid
previous/next navigation to settle on the final title without leaving the page
partially rendered or permanently loading.

Activation and deactivation follow the shared media-detail focus contract. The
page suspends supplemental content, deactivates previous/next controls, releases
page focus, cancels detail loading, and clears the spinner when leaving. Returning restores page
focus through the saved focus area.

Movie request orchestration lives in the component-local `Helpers/Loading.bs`
file. It owns load-request changes, latest-request dispatch and completion, and
movie theme source requests while continuing to operate in the Movie component's
context. Movie metadata and page state remain local; ThemeAudioController owns
the separate theme lookup and playback lifecycle.

Movie supplemental content owns its separate correlated extras requests and
Extras/Cast row navigation. See [Movie Extras](movie-extras.md).

Movie passes the initial SpecialFeatureCount hint to supplemental content and
reconciles that hint with the accepted base-movie metadata response before
rendering its people. Metadata failure releases that wait through the same
interface. Supplemental content owns the positive-count loading hold; it never
extends Movie's global metadata spinner or blocks movie playback actions.
