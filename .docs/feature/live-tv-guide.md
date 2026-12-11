# Live TV Guide

The focused program preview shows the synopsis when Jellyfin provides one. The
guide sends `Genres,Overview` in the `Fields` property of `POST /LiveTv/Programs`
to request descriptions alongside genre metadata. When a listing has no synopsis,
the description stays empty.

The rounded channel cards use the channel's Jellyfin primary image as its logo
when available and fall back to its number and name. From the first visible
listing in a row, Left moves to the channel card and Right returns to the
listings. A white border marks the focused card, and Up and Down move between
channel cards. OK toggles that channel's favorite status. The heart updates
after Jellyfin confirms the change. In Favorites, removing the focused channel
moves focus to the next visible channel, or the previous one at the end.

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

With Jellyfin's recording management permission, `*` on a scheduled airing
cancels its recording directly. If the recording is underway or about to
start, including its pre-padding, the same program menu shows **Watch**,
**Stop recording**, and **Favorite channel** or **Unfavorite channel**, in
that order. Watch gets initial focus. **Stop recording** stops only that
airing, including when a series rule scheduled it. Back returns focus to the
guide and leaves the recording running. Both favorite actions use an outline
heart. A new recording on an airing already in progress captures the remainder
of the broadcast.

When `*` is checking whether a recording can be stopped, repeated presses on
the same airing wait for that check. The result updates the timer state even if
focus has moved, and the confirmation opens only while the same airing is
focused. Watch and the favorite action remain available during ordinary timer
refreshes. An expired Jellyfin session returns the viewer to sign-in.

A red dot shows that Jellyfin has a recording timer for that airing. The dot
starts at the tile's usual text inset and shifts the title and time to the
right. Narrow tiles use a smaller dot and place it above the labels if it
cannot fit beside them. The guide loads existing timers on open and resume and
refreshes them after each change. Jellyfin's acknowledgment updates the dot
even if the guide needs to retry reading the timer list. Recording changes
resume once Jellyfin confirms the timer list. The time window and selection
stay put. If the guide rolls over while `*` is held, releasing it leaves the
new selection alone. Channel cards, schedule gaps, and ended programs have no
recording action. OK continues to tune the channel.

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
