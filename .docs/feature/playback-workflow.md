# Playback Workflow and State Ownership

Multi-version movies carry a source catalog separately from negotiated playback
data. Source selection, metadata, resume, and recovery are described in
[Movie Versions](movie-versions.md).

Video playback uses three explicit assocarray value contracts. These contracts
cover every media type routed through `VideoPlayer`; music audio and theme audio
use separate workflows.

## Pure playback helpers

The helpers in `source/video-player-helpers/` cover controls, playback-information
formatting, media segments, metadata, and stream selection. They compute results
independently of component `m` state and expose responsibility-named namespaces
such as `VideoPlayerMetadata`. All three builds include them through `source/**/*`.
Their suites live under `tests/rooibos/specs/source/video-player-helpers/`.

Trickplay calculations live in `features/trickplay/helpers/`. Production,
Rooibos, and automation map them to `pkg:/source/trickplay/`. The corresponding
suite lives under `tests/rooibos/specs/source/trickplay/`. See [Preview Sheets](preview-sheets.md).

## Preferred audio language

Movies and episodes use the signed-in user's preferred audio language from
Jellyfin's Playback settings. For a new title without a manual selection,
Starfin omits the audio stream index from PlaybackInfo. Jellyfin applies its
account rules, including the file-default track option and any remembered
selection. If the response has no usable audio default, Starfin falls back to
the file's default or first audio track.

Audio indices belong to the selected media source. Each episode resolves its
own track, even when multiple episodes use different indices for the same
language. Media Options can override the current title. The accepted audio
track is retained for same-source restarts and recovery, separately from any
explicit choice. New queue items resolve independently.

A server-selected non-default audio track uses the existing server-side stream
selection policy, which can remux or transcode. If automatic subtitles also
need delivery negotiation, Starfin sends both selections in one follow-up.
If Jellyfin cannot deliver the automatic audio preference and the original
response permits Direct Play with compatible file-default audio, Starfin plays
the file-default track. An explicit track choice stays in effect across
negotiation. A follow-up that drops a requested track fails with a track-specific
message.

For Direct Play, Starfin gives Roku the resolved track's language before
loading the video. Roku OS 12.5 and later prioritize it over the device's
language preference. When the track has no usable language or playback uses a
server-selected stream, the player uses Roku's normal audio behavior. Native
language matching cannot distinguish tracks with the same language. See the
[Direct Play audio investigation](../known-issues/direct-play-audio-track-selection.md).

## Estimated finish time

PlaybackControls shows `Ends at 1:50 PM` above the timeline's right edge.
It estimates the current title's completion from the current local clock plus
remaining duration, using the same 12-hour AM/PM format as the playback clock.
The estimate follows the seek preview and returns to actual position on cancel.
Unknown or nonpositive durations hide the label; positions are clamped to the
known duration. It does not predict the completion of the entire queue.

A component-owned one-second timer runs only while controls are active, visible,
and have a known duration. Pausing and buffering therefore advance the estimate
without requiring position events. Hiding or deactivating controls stops the
timer; opening them recalculates immediately. Progress and seek changes also
refresh immediately, but unchanged label text is not reassigned. Existing
DateTime helpers own timestamp conversion and local time formatting.

The label is non-focusable and does not alter timeline or button navigation.
No server requests, registry settings, or localization migration are introduced.

## Fast-forward and rewind steps

The Roku remote's Fast Forward and Rewind buttons show the active seek step as
plain text centered below the timeline, between the elapsed and remaining times.
The four steps display as `FFx1` through `FFx4` or `RWx1` through `RWx4`. The
label follows the current seek step and stays visible at either end of the
timeline, with or without preview thumbnails.

An opposite transport press stops accelerated seeking and clears the label. The
next press starts the new direction at step 1. Left and Right clear the label
when they take over for ten-second scrubbing. Confirming, canceling, or resetting
the preview also clears it.

## Instant Replay

VideoPlayer handles the remote `replay` press with the existing
`skipPlayback(-10)` path. The target is clamped to zero; playing/paused state is
preserved, progress and preview fields update together, and the normal controls
presentation and hide timer are used. Subtitle selection and the accepted
playback request remain unchanged.

The same `requestPlaybackSeek` path records the destination for recovery and seek
diagnostics. Replay does not restart playback or change its return destination.
Only active, seekable, playing/paused video accepts the seek; seek preview, cast
browsing, startup/recovery, buffering, and stopped playback ignore it. The interval
is fixed at ten seconds with no registry preference.

## Workflow at a Glance

Selecting an item moves snapshots between owners; it does not turn the library
page's item or queue into player-owned state.

```text
Library page
    |
    | selected item + queue context
    v
MainScene
    |
    | playRequest command
    v
PlaybackController
    |
    | owned player lifecycle
    v
VideoPlayer
    |
    | owned PlaybackRequest snapshot
    v
VideoPlaybackInfoTask
    |
    | correlated PlaybackResponse
    v
VideoPlayer
    |
    | matching success commits ActivePlayback
    v
Roku Video node
```

The page and player may retain references to large, read-only metadata, while
the mutable boundaries needed by playback are owned separately:

```text
Library/detail state                 VideoPlayer state

item ---------------- read-only ---- item metadata
  `-- UserData (page-owned)            `-- UserData (player-owned copy)

queue array (page-owned)             queue array (player-owned copy)
  `-- read-only entries ---- shared ----^ except current entry wrapper
```

## PlaybackRequest

`PlaybackRequest` is a command snapshot describing the item, session context,
resume position, selected streams and mode, and queue context for one playback
attempt. `MainScene` submits the initial command and `VideoPlayer` creates its
owned snapshot. Queue transitions, stream changes, video-mode changes, and
recovery retries derive new snapshots with `PlaybackRequest.WithChanges()`
rather than modifying the submitted request. Snapshot creation copies the
mutable current-item progress and queue container while treating large nested
media and navigation metadata as read-only.

`PlaybackController` is the app-shell boundary for the active `VideoPlayer` node.
It creates and wires the player, forwards narrow player events, delegates shell
commands such as focus and overlay completion, captures the restoration snapshot,
and removes the player after close. It does not own `ActivePlayback`, Roku runtime
state, playback tasks, page visibility, focus-restoration decisions, or navigation.

`VideoPlayer` assigns a local incrementing `requestId` by deriving another
snapshot with `PlaybackRequest.WithRequestId()`. The correlated snapshot becomes
the player's pending request. The player dispatches it through
`m.playbackInfoTaskPool`. The pool creates one `VideoPlaybackInfoTask` during
initialization. If a retry arrives while that task is running, it creates a
second task and registers the same response handler before dispatch. Only a
matching request ID during resolution can advance playback or trigger recovery.

Once expanded, `TaskPool.Run` rotates through the two tasks and skips running
nodes. If both are busy it returns false. VideoPlayer ends the attempt through
its normal failure path, dismissing the spinner. `Stop` retains the allocated
nodes and rotation position. Pool logs record expansion and contention without
including request data.

## PlaybackResponse

`VideoPlaybackInfoTask` resolves one `PlaybackRequest` into a
`PlaybackResponse`. Success and failure responses always include the originating
`requestId`, `ok`, and `action`. Success adds the resolved stream, Jellyfin play
session, resolved stream fields, start position, and subtitle data. Failure
adds the available error details.

When a selected subtitle is burned into a resolved transcode, the response
reports `subtitleDeliveryMethod` as `encode` and omits the selected
`externalSubtitleTrack`. The list of available external tracks remains present
for later stream selection, but Roku does not attach a second copy of the
currently encoded subtitle.

The task does not own playback state. `VideoPlayer` ignores any response whose
ID does not match its pending request.

```text
pending request #12 ------------------------------+
                                                    |
response #11 (late) --> ID mismatch --> discard     |
                                                    |
response #12 ----------> ID match + success --------+
                                      |
                                      v
                              commit ActivePlayback
                                      |
                                      v
                              assign Video.content
```

A matching failure reports the failed attempt but does not replace an already
accepted `ActivePlayback`.

## ActivePlayback

Only a successful current response can establish `ActivePlayback`. `VideoPlayer`
commits it atomically before assigning content to the Roku `Video` node. It is
the canonical owner of:

- the accepted request and correlation ID;
- Jellyfin session and resolved stream, codec, and selection fields;
- current item, series, and season context;
- queue items, index, mode, and scope.

The player's helper scripts share the owning component context and may update
queue state through the existing queue workflow. Components outside
`VideoPlayer` do not read or mutate `ActivePlayback`.

Roku runtime mechanics such as position, duration, seeking, startup flags, and
playstate flags remain in the separate `m.playback` state object.

```text
PlaybackRequest     what this attempt asks for
       |
       v
PlaybackResponse    what the server resolved for that attempt
       |
       v
ActivePlayback      what VideoPlayer accepted as canonical playback state

m.playback          Roku runtime mechanics for that accepted playback
```

Movie Resume requests preserve an absent `startPositionTicks` through routing,
so playback resolution uses the selected version's UserData after metadata
loading. Explicit positions, including Restart zero and chapter/player restart
positions, remain authoritative. Movie's `applyPlaybackSelection` restoration
interface accepts the version context together with audio and subtitle state.

## Close Restoration

The `playRequest` SceneGraph field is input-only. When playback closes,
`PlaybackController` captures `getRestorePlaybackRequest()` through the player
interface and publishes the snapshot in its `closed` event to MainScene.
The function returns a copy of the accepted active request, including current
queue reconciliation. If startup never succeeded, it returns the pending
request so navigation can still restore the originating surface.

Progress crosses the ownership boundary as an explicit event rather than by
mutating a shared item:

```text
VideoPlayer owned item.UserData
              |
              | playbackProgressChanged payload
              v
MainScene routing
              |
              v
Library/detail page updates its own item.UserData

VideoPlayer -- getRestorePlaybackRequest() --> MainScene navigation restore
```

## Shared playback return context

MainScene owns one grouped playback return state for ordinary video, remote Play,
and album playback. Launch callers supply their origin before it is hidden or
deactivated. The context records the page, header visibility, and a
`PlaybackReturn.Behavior`: Page, Movie, Episode, or Playlist. A launch identity
changes for an explicit new title, while next-episode continuation preserves it.
Navigation state remains separate from the accepted playback snapshot.

Player closure and next-episode prompt cancellation use the same restoration
path. Movie restores accepted version/audio/subtitle choices. Episode detail
playback reconciles the final queued episode, restores subtitle intent, and
refreshes playback data. Playlists focus the latest queue item's index. Browsing
pages use their existing activation/focus behavior; Home retains its existing
refresh and focus handling. Before applying metadata or activating a retained
page, restoration rebinds MainScene's corresponding page reference. This keeps
page events routed to the displayed Movie or TVShow after Person navigation
replaces and closes another detail page. Removed destinations fall back to Home.
Restoration consumes the context, and dynamic-page/session teardown clears it.

Person is a temporary detour from playback. It saves the launch identity, return
context, and accepted snapshot through PlaybackController's
`getRestorePlaybackRequest` interface. Closing Person resumes the suspended player
only if its launch identity still matches. An explicit title launch from Person
replaces the playback destination with Person; closing Person after that player
has closed restores the saved original destination. An existing return context
does not block another title launch. Remote input still requires a visible,
focused origin and rejects blocking overlays/loading; hiding the origin prevents
repeat launches.

Deep links resolve their existing retained-page return precedence at launch.
Cold movie playback returns Home; cold episode playback retains episode-detail
reconciliation. Pending deep-link cancellation and failures continue through the
existing fallback lifecycle. Ordinary playback failures remain on the stopped
player until Back. Album completion also continues leaving AudioPlayer displayed.
PlaybackController rejects notifications from replaced video players; MainScene
matches audio-close notifications to its current AudioPlayer. Explicit replacement
launches deactivate and detach the previous audio player before opening new media.

## Remote Play from browsing

Pages emit `playbackSelected` for the focused playable item. MainScene routes the
selection to the existing player. Direct episode playback returns to the browsing
page without creating an episode detail page. Playback errors retain the existing
recovery and acknowledgment behavior; Back returns to the originating page.

Direct video requests set `loadItemDetails`. VideoPlaybackInfoTask loads complete
metadata, including `People` for the player's Cast option, with explicit session
context before negotiation, rejecting missing, changed, or unavailable items.
Videos resume from their loaded UserData; movies
use the first source and its version-specific resume data. Detail-page playback
retains the selected version and stream choices. Accepted metadata stays with the
playback request and the loading flag is cleared for recovery and stream changes.
Available season and playlist queue context is retained; other direct launches
play only the highlighted video without discovering a new queue. Home videos
bypass the choice dialog when launched by remote Play.
