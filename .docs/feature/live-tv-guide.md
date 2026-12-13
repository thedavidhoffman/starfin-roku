# Live TV Guide

The focused program preview shows the synopsis when Jellyfin provides one. The
guide sends `Genres,Overview` in the `Fields` property of `POST /LiveTv/Programs`
to request descriptions alongside genre metadata. When a listing has no synopsis,
the description stays empty. Startup logs report the channel count and when
the guide displays its first schedule batch.

The rounded channel cards use the channel's Jellyfin primary image as its logo
when available and fall back to its number and name. Focus stays in the listings.
At the first visible listing, Left reveals the preceding half-hour on the same
channel. When Left brings the currently airing program back into focus, the
highlight and preview resume advancing with live TV. Scrolling Left within
the same long airing keeps the earlier window in place. Future listings stay
selected while browsing. At the earliest guide window, Left keeps the current selection.
Use `*` on a program to favorite or unfavorite its channel. In Favorites,
removing the selected channel selects the next visible channel, or the
previous one at the end. Removing the only favorite leaves the guide empty.

## Session expiration

Channel discovery, program schedules, recording timers, channel favorite changes, stream negotiation,
tuned-channel airing lookups and playstate reports publish a rejected token's
fingerprint. A match with the current session returns the viewer to sign-in once,
including when multiple startup requests receive a 401. A delayed playstate
response identifies the token used for that report, even after retuning or
leaving playback. The player skips stream recovery when negotiation returns a 401.

## Program options and recordings

Press `*` on a program without a recording timer to open its icon cards.
**Watch** is focused first and tunes the channel. **Record** schedules that
airing. **Favorite channel** or **Unfavorite channel** updates the channel
heart after Jellyfin confirms the change. Viewers without recording management
permission can still open the menu and use Watch and the favorite action.
Ended airings also omit Record. While timer status is loading or unavailable,
the menu still offers Watch and the channel favorite action. Opening it after
a failed read retries in the background. Close and reopen the menu to use
any recording options that become available.

Pressing `*` opens the menu with **Watch** focused. A scheduled airing offers
**Cancel recording**. An airing already recording or about to start, including
pre-padding and the ten seconds before recording can begin, offers **Stop recording**.
Stop stays available after the listing ends while Jellyfin reports an active
recording, including post-padding. Moving focus or closing with Back leaves
the recording alone. Choosing Watch or a channel favorite only performs that action.

Selecting a recording action applies it to that airing, including a single airing
scheduled by a series rule. The guide rechecks the timer with Jellyfin before
writing. For Record, it loads the recording defaults first, then checks the timer
and that the airing is still running or upcoming before submitting the request.
If the timer was replaced, removed, or started recording while the menu
was open, the guide updates its recording indicators and asks the viewer to
reopen Options. A new recording on an airing already in progress captures the
remainder of the broadcast. If Jellyfin rejects the token on a recording request,
the guide releases the task and publishes `Events.Auth.TokenRejected` with the
SHA-256 fingerprint of the rejected token. AuthController expires the session only
when the fingerprint matches the active token. MainScene then returns the viewer
to sign-in. If either the publisher or AuthController cannot fingerprint its token,
the session stays active. The active, visible guide reports a failed recording change.
A failed timer refresh leaves recording actions unavailable until timers are confirmed.

A red dot shows that Jellyfin has a recording timer for that airing. The dot
starts at the tile's usual text inset and shifts the title and time to the
right. Narrow tiles use a smaller dot and place it above the labels if it
cannot fit beside them. The guide loads existing timers on open and resume and
refreshes them after each change. Jellyfin's acknowledgment updates the dot
even if the guide needs to retry reading the timer list. Recording changes
resume once Jellyfin confirms the timer list. The time window and selection
stay put. If the guide rolls over while `*` is held, releasing it leaves the
new selection alone. Schedule gaps have no recording action. OK continues to
tune the channel.

## Watching while browsing

After a channel started from the guide begins playing, Back shrinks it into a
window above the schedule on the right. If playback controls or a dialog are
open, Back dismisses them first. The picture and audio continue through the same
playback session. Each time the guide opens from fullscreen, it highlights the
playing channel's program at the current playback time. It keeps the active
Browse filter and retains the prior selection if that filter hides the airing.
An unloaded listing uses its channel row until the schedule arrives.
At the live edge, the guide continues to advance as time passes. When the
stream is paused or delayed, the guide opens at the playback time.
The 800×450 window has an 8-pixel top inset and shares its 8-pixel right inset
with Browse on the 1920×1080 canvas. The clock appears in the guide-only view.

Four full-height channel rows reach the bottom of the screen in both views.
The ruler and Browse stay in place when the video window opens. Browse takes
the last time label's spot and the final tick stays visible. The selected
program's artwork sits at the upper left, with its title, episode, airtime,
channel, and up to six lines of synopsis beside it. In the guide-only view, a
typical portrait poster grows to 288 × 432 pixels. When artwork is unavailable,
the text starts at the left preview margin.

Select the playing channel to restore fullscreen immediately, or select a
different channel to tune it fullscreen. In the guide, Back returns to the
first listed program on the first channel under the active Browse settings
and keeps the displayed time window. From there, Up focuses Browse, Right
focuses the video window, and OK continues playback fullscreen. Down from the
video returns to the schedule selection.

Back at the first listing returns Home when the guide is open by itself.
During windowed playback it opens a dialog with **Continue Watching
Fullscreen** and **Stop Watching and Exit**. The playing title appears above
two Media Actions-style cards, with **Continue Watching Fullscreen** focused
when the dialog opens. Canceling the dialog restores
guide focus. If the stream cannot recover, the guide restores the larger
program preview and shows the playback error. Channels launched directly from
Home still return Home.

## Live TV playback controls

Live TV uses a dedicated player for both channel launches from Home and
playback started in the guide. It owns the video window and airing controls.
The playback controller owns the active player, and both players use the
existing Jellyfin playback-info and playstate tasks. Live TV sends its playback
reports in order, and pending reports finish when the player closes or retunes.

Fullscreen playback shows the airing's program title. The read-only timeline
uses the program's scheduled start and end and Roku's rendered video timestamp
when the stream provides one in UTC. Otherwise the player estimates its position
from tune-in time and holds the playhead during pause and buffering. The
player loads schedule information for the tuned channel when the playing
position falls outside the known airing. The guide and schedule lookup preserve
whole UTC seconds from the playhead. The live-edge comparison uses the
fractional timestamp. When airtimes are unavailable, the
controls show **Live** in place of the timeline.

Live TV keeps Play/Pause and hides the Media Options button. The timeline
cannot take focus and does not seek.
