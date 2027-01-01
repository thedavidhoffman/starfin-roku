# Video Playback Lifecycle

## Back Navigation

Pressing Back while the playback controls and other dismissible playback UI are
hidden exits video playback immediately. The player publishes final progress,
starts the Jellyfin playback-stop report, stops the local Roku `Video` node, and
requests navigation back to the originating detail page without waiting for the
HTTP response.

For movies, the final progress event carries the source ID and watched state of
the cut that played. For movies with multiple cuts, it also carries the catalog
movie's watched state. Completion marks the catalog and cached cuts watched and
clears their bookmarks, matching Jellyfin 12.0. Partial progress updates the
played cut. Home and library cards use the catalog watched state and the reported
position. MainScene forwards the event once.

Episodes also report their watched status with progress. A partial rewatch keeps
its watched check without changing unwatched episode counts or advancing the
series queue. The retained series page receives progress for its current Resume
target even when playback started through a season. Episode details carry the
final bookmark through playback return, including when autoplay opens a different
episode. The page uses that bookmark until a details request made after a
successful stop response returns saved state. A failed stop keeps the local
bookmark, and an acknowledged stop can clear it if Jellyfin did not save a
resume point. The page publishes any confirmed change to the surfaces that hold
the episode. Confirmed watched actions clear the episode bookmark and update the
matching entry used by Previous/Next.

Production code references Roku `Video.state` strings through
`VideoPlayerState.Value`. `VideoPlayerState.Normalize()` lowercases values at
the SceneGraph boundary and maps absent or unknown states to `None`.

Movie and episode playback negotiation uses the shared 30-second HTTP timeout per request.
Start, progress, and stop reports each have a ten-second timeout.

An episode stop report waits for the current playback's in-flight start or
progress report and any earlier stop for the same server, account, and episode.
PlaybackController keeps this queue across player replacements so a quick
replay saves its final position after the earlier stop. The page can observe
the stop after the player closes. Server response time, including the time
Jellyfin may need to terminate an HLS transcode, does not delay local close or
focus restoration.

## Exhausted Playback Recovery

When startup negotiation or runtime recovery exhausts its attempts, VideoPlayer
publishes the failure, preserves final progress where an accepted session exists,
stops playback, and requests closure. PlaybackController captures the failure
message with the restoration snapshot and removes the player without advancing
to Up Next. MainScene restores the originating surface before displaying the
failure through AppMessage, so navigation cleanup cannot dismiss the new message
or leave an empty player behind. Existing deep-link failure routing continues to
own its Home fallback and acknowledgment.

## Rapid Replay

A user may start playback again from the detail page while the prior stop report
is still completing. The new `VideoPlayer` component owns a separate
`PlaystateTask` and receives a new Jellyfin `PlaySessionId`; reports from the old
player retain the old session identity. New playback therefore starts
immediately and does not wait for the prior stop response.

An episode page releases its stop observer when another playback starts, when
navigation changes the episode, or when a watched action succeeds. A late stop or
details response cannot overwrite a newer local bookmark.

## Player Replacement

If a new playback command arrives while a player is still owned, the existing
player publishes final progress and starts its Jellyfin stopped report before
`PlaybackController` removes it. This shutdown does not emit `closeRequested`,
so replacing suspended playback does not restore the old navigation surface.
The new player can start immediately while the prior stopped report completes.

## Playback Close State

The `playRequest` field is an input command rather than shared active state.
When `VideoPlayer` closes, `PlaybackController` requests a restoration snapshot
through `getRestorePlaybackRequest()`. The accepted `ActivePlayback` request is
preferred; the pending request is used only when playback never became active.

The player close event is received by `PlaybackController`, which captures the
restoration snapshot and any pending up-next request before removing the player.
It publishes those values as one close payload. `MainScene` consumes that payload
and decides which page to restore; the controller has no page or navigation
knowledge.

## Shell Delegation

`MainScene` sends player-specific shell actions through `PlaybackController`,
including focus recovery, playback-info and stream-options overlay completion,
and temporary pause/hide/resume behavior for person navigation. These commands
delegate to the active player when one exists and otherwise have no effect.

## Startup artwork

VideoPlayer owns a startup artwork group and a shared title logo above Video and below playback
controls. It shows a fullscreen cropped backdrop and an aspect-fitted logo at
[96,64], bounded by 600x220. Missing or failed logos use white title text; missing
or failed backdrops expose black. Episodes use their own primary image as the background, with no series-backdrop
fallback. Their logo still comes from the series or inherited logo references. Other titles use their own images. Existing request
data appears immediately and accepted playback-info responses can enrich it;
image loading never blocks playback and adds no metadata requests.

The shared spinner retains its fullscreen dimming. A separate upper-left black
fade improves logo contrast, generated by scripts/generate-playback-startup-gradient.mjs.
On first playing, the startup backdrop and text hide and the backdrop URI is released.
The loaded title logo remains available and appears whenever playback controls are visible,
at the same [96,64] origin and fitted size used during startup. Hiding controls hides the logo;
titles without a usable logo do not show a text fallback during playback. Stop, failure,
and removal clear both image URIs. Startup retries may show it again, but same-title recovery and stream
restarts after playing do not. New titles reset the presentation. Later buffering
and seeking keep the normal video presentation.
