# Media Options

Movie and episode detail pages and the video player share a Media Options dialog.
The launching button has a cog and a persistent source-media summary. Source
resolution and codecs describe the file, not negotiated transcoding output; the
audio summary follows the accepted track. Detail summaries retain their existing
640-pixel limit; playback summaries are capped at 600 pixels to leave room for
Cast and the centered transport controls.

## Navigation and pending selections

The dialog uses the Settings navigation pattern: categories on the left and a
content pane on the right. The category list leaves 24 pixels of breathing room
between its focus highlight and the vertical divider. Categories are Media Info,
Video, Video bitrate, Audio, Subtitles, and Chapters, in that order. Audio appears for multiple tracks, Subtitles when
subtitle tracks exist, and Chapters when chapters exist. Media Info, Video, and
Video bitrate always appear. Opening selects Media Info and focuses navigation. Right or OK
enters the pane; Left returns to navigation. Back closes and applies changes.
There is no Done button or hint. The dialog title follows Settings' category
breadcrumb pattern: `Media Options › Media Info` on opening, then
`Media Options › <category>` as navigation changes categories.

Video, Video bitrate, Versions, Audio, Subtitles, and Chapters reuse SettingsCard
for the glass background, category heading, and radio-list focus spacing. Cards occupy the
existing right-hand pane at width 1030. Lists use 52-pixel rows starting at Y=68,
with card height `84 + 52 * visibleRows` and at most ten visible rows. Longer
lists scroll without dropping choices. Video uses a 660-pixel card; its focused
mode description appears within the card at Y=300 with height 336. Video bitrate
uses the same card height with five rows and help text at Y=360 with height 260.
Other choice categories clear that description and fit their list. Version-loading status
remains in the footer beneath the cards. Media Info keeps its existing layout.

Movies with multiple selectable sources add Versions immediately after Video bitrate.
See [Movie Versions](movie-versions.md) for version loading, draft behavior, and
source-specific resume and playback.

Media Info preserves source and stream details in the scrollable information
control. During playback it also includes clearly labeled playback diagnostics:
transcoding, resolved streams, and session identity. Video retains the four
existing playback modes and their descriptions. An unresolved detail-page subtitle
selection displays Jellyfin Account Default; that option remains available after
manual selections. Off remains an explicit choice. During
playback the actual resolved track or Off is displayed without changing automatic
intent. Explicitly choosing that displayed track makes it a manual selection.
Before playback, Audio checks the selected media source's Jellyfin account
default when it matches an available track. If Jellyfin supplies no usable
default, Audio checks the file's marked default or the first available track.
Opening Media Options refreshes the automatic audio default for titles with
multiple tracks. A cached version selection refreshes that version's default.
While the refresh runs, the choices remain usable and the automatic checkmark
waits for the result. If the request fails, the checkmark uses the loaded title
details. A refresh updates the checkmark in place and preserves focus and edits.
During playback, Audio checks the accepted track. An explicit pending selection
takes precedence. Automatic checkmarks never stage edits.

Selections are staged locally. Moving between categories preserves them without
changing playback or the page. Closing publishes only selections that differ
from the initial snapshot; changing back to the original value produces no
change. An explicitly selected chapter is an action, including the chapter at
zero seconds. Merely focusing a chapter does not select it.

## Ownership and commit

`MediaOptionsDialog` extends Dialog and hosts MediaOptionsContent. The owner
supplies an `optionsContext` through the `mediaOptions` OverlayHost request.
It includes source data, option lists, initial selection, an opening generation,
and optional playback diagnostics. The dialog publishes `result` before the
normal close event, with optional `videoMode`, `maxVideoBitrate`, `audioStreamIndex`,
`subtitleStreamIndex`, and `chapter` fields. Missing fields mean unchanged;
`maxVideoBitrate` uses bits per second and zero explicitly restores Device default. The choices are documented in
[Video Playback Options](video-playback-options.md).
Subtitle index -1 explicitly means Off and -2 means Jellyfin Account Default.
For a version change it also publishes `mediaSourceId` and the retained
`movieVersions` context, with final source-specific stream indices. Owners
project the selected item from that context rather than receiving a duplicate
item payload. A successful load of the initially unavailable selected source
also publishes this metadata commit, even when the source ID is unchanged.
Replacing/removing an overlay does not
invoke its user-close hook and therefore does not commit pending edits.

MainScene and PlaybackController only route. Movie and TVEpisode update their
owned selections together using the shared pure stream-change calculation and
refresh the summary. An explicit chapter launches
playback at that position with all final choices. Otherwise focus returns to the
summary button. Opening generations and item identity reject stale results.

VideoPlayer pauses while the dialog is open and records prior playing/paused
state, position, and request identity. Close schedules one combined commit after
the overlay is removed. Changes requiring playback resolution are merged into
one request, with the selected chapter position or captured position. Local
subtitle changes and chapter-only seeking avoid a restart. Removing burned-in
subtitles requires resolution; toggling captions cannot remove encoded pixels.
Accepted state is updated only by a local commit or accepted playback response.
Recovery during resolution retains the full pending selection. Accepted stream
indices are owned by ActivePlayback; recovery reads those same indices. Startup
pause/focus intent remains on the request through retries and is consumed only
when video starts. Deferred external-subtitle application is consumed once its
track becomes available and is invalidated by a newer local selection. Any effective
change (video mode, version, audio, subtitles, or chapter) resumes playback after
application, including when the dialog was opened while paused. Reloads request
playing startup and return focus to the summary button; local changes resume after
application. Closing unchanged, including selecting then reverting an option,
preserves the prior playing/paused state. Teardown clears
pending commits, and request identity rejects results for another session.

The native Video node requests accurate seeking for playback starts and seeks.
This avoids rounding stream-restart positions down to an earlier sync frame or
HLS segment on supported devices. The captured position and existing whole-second
PlayStart conversion remain unchanged; no corrective seek or server segment-size
change is applied.

The standalone media-information, playback-information, video-options, and
MediaStreamOptions wrappers and routes are retired. The generic OptionPicker
remains available for other features, including media actions. Cast, transport,
Last 5s, watched actions, and detail-page navigation remain separate.

## Verification

Rooibos coverage exercises category availability, pane focus, local selection,
change/revert, Off, chapter intent, Back commit, toolbar layout, combined restart,
local subtitle/seek changes, stale events, teardown, and paused state. Run the
full configured device suite as well as production validation and test build.
The `media-options.spec.mjs` RTA scenario exercises the configured episode,
remote navigation, scrolling, deferred changes, and restart restoration for both
playing and paused video. It captures detail and playback screenshots. Visual
verification must include long summary text, long information values, scrolling,
and both detail and playback toolbars.

`media-options-position.spec.mjs` checks the first playing position after changing
from Automatic to Force Transcode (Remux Disabled), starting paused near 10 and
40 seconds in Aaahh!!! Real Monsters S1E1. Auto-skip is disabled. The test records
the captured/requested position, PlayStart, actualStart when exposed, seek mode,
and first playing position. It checks the first landing immediately rather than
waiting for playback to advance into the expected range.
