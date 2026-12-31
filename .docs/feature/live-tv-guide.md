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
Use OK on a program to favorite or unfavorite its channel. The guide publishes
`Events.Media.Favorite` or `Events.Media.Unfavorite` with the channel and originating
session generation. It applies the confirmed `Events.Media.ItemChanged` to the heart and channel list. In Favorites,
removing the selected channel selects the next visible channel, or the
previous one at the end. Removing the only favorite leaves the guide empty.

## Session expiration

Channel discovery, program schedules, recording timers, channel favorite changes, stream negotiation,
tuned-channel airing lookups and playstate reports publish a rejected token's
fingerprint. For channel and schedule requests, JellyfinApi publishes that fingerprint
and the task response carries only the publication flag to indicate it was reported. A match with the current session returns the viewer to sign-in once,
including when multiple startup requests receive a 401. A delayed playstate
response identifies the token used for that report, even after retuning or
leaving playback. JellyfinApi reports a negotiation 401. The player skips stream
recovery and the login route removes it.

## Program options and recordings

A successful edit in Scheduled invalidates the guide timer snapshot for that session.
If an older read is still running, its snapshot is discarded and the guide coalesces
pending changes into a fresh read. Creating and editing series use the same episode
choices and Jellyfin rule flags.

Press OK on a listing to open its program summary and action pills. The 1440 px dialog fits artwork within the same 576 × 432 px bounds as the full guide, beside the title, episode, and airing details. The overview starts a separate paragraph and wraps to six lines. With no loaded artwork, the summary uses the full width. The actions use the video toolbar’s DynamicButton in one right-aligned row. Only the focused action expands to show its label and icon. Cancel and Stop use a red focus fill with white text and icon. Left and Right move between available actions. Cancel recording uses an X and Stop recording uses a square. Watch tunes the live channel. For a future listing it reads **Watch channel now**, and Record receives initial focus when available unless series cancellation is also offered. For series listings the single-airing action reads **Record episode**. For current and future series listings, viewers with recording management permission can choose **Record series**, then all episodes, episodes missing from the library, or new episodes only. Each choice retains Jellyfin’s other recording defaults. **Favorite channel** or **Unfavorite channel** updates the channel
heart after Jellyfin confirms the change. Viewers without recording management
permission can still open the menu and use Watch and the favorite action.
Ended airings also omit Record. While timer status is loading or unavailable,
the menu still offers Watch and the channel favorite action. Opening it after
a failed read retries in the background. Close and reopen the menu to use
any recording options that become available.

Choosing **Record series** opens a centered, 720 px wide picker. A small, muted
“Record series:” caption sits above the larger show title. Long titles truncate
with an ellipsis on one line. The three text-only choices stay visible in
equal-width dialog option rows, with a 28 px text inset and 12 px between rows. Focus starts on **All episodes**. Up and Down move the highlight between rows and stop at the first and last choices,
OK records the selected rule, and Back returns to the guide.

Current and previously scheduled airings open with **Watch** focused. A scheduled airing offers
**Cancel recording**. An airing already recording or about to start, including
pre-padding and the ten seconds before recording can begin, offers **Stop recording**.
Stop stays available after the listing ends while Jellyfin reports an active
recording, including post-padding. Moving focus or closing with Back leaves
the recording alone. Choosing Watch or a channel favorite only performs that action.

**Cancel episode recording** and **Stop recording** act on the selected airing. **Cancel series recording** removes the entire rule and its associated timers, including when opened from a skipped episode. Selecting a cancellation or stop action submits it immediately. Back from the menu or episode chooser returns to the guide without writing. Starfin checks the program’s current series timer ID before a series write, then refreshes guide listings and recording timers.

Selecting an episode recording action applies it to that airing, including a single airing
scheduled by a series rule. The guide rechecks the timer with Jellyfin before
writing. For Record, it loads the recording defaults first, then checks the timer
and that the airing is still running or upcoming before submitting the request.
If the timer was replaced, removed, or started recording while the menu
was open, the guide updates its recording indicators and asks the viewer to
reopen Options. A new recording on an airing already in progress captures the
remainder of the broadcast. If Jellyfin rejects the token on a recording request,
the guide releases the task. JellyfinApi publishes `Events.Auth.TokenRejected` with the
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
stay put. If the guide rolls over while OK is held, releasing it leaves the
new selection alone. Schedule gaps have no recording action. OK in a schedule gap continues to tune the channel.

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
The 800 by 450 video window sits 8 pixels from the top, aligned with the right
edge of the toolbar. In both layouts, the poster sits 64 pixels from the left and 30 pixels from the top.
Both views fit the artwork proportionally within the same 576 by 432 pixel bounds. The text column narrows to leave 32 pixels before the player.
Without artwork, the text uses that same margin. The windowed overview allows six lines, or five
when the title wraps. The full guide keeps the summary on the left, the clock
at the upper right, and up to six lines of overview.

Browse, Scheduled, and Recordings form a right-aligned toolbar above the time
ruler in both layouts. All three labels stay visible, and Browse includes the active
filter (for example, `Browse: Movies`). Moving focus highlights a pill in place.
Long overviews that reach the toolbar leave a 24-pixel gap before its left edge.
Browse opens the filter dialog. Scheduled opens a dialog over the guide and keeps
the preview playing. The 1120-pixel dialog uses the guide's rounded focus cards.
Schedule and Series share a compact switch at the right of the dialog title. Slate fill and bold text mark the active view. White fill follows remote focus. Left and Right switch views immediately. Focus stays on the switch as the list loads. Down or OK enters the visible list.
Schedule shows one local start date at a time in a heading inset 15 pixels from the list edge. Each 96-pixel card has
28-pixel side padding and uses a smaller, regular-weight recording status label.
Down on the last airing moves to the next date; Up on the first airing returns
to the previous date. The left column shows airtime and recording or conflict
status. The right column places the channel and episode below the title with
a bullet between them when both are available. Single-line titles are centered
vertically. Series lists recording rules by title. Select a series to change which
episodes to record. The editor uses the guide's compact 720 px picker, with a muted
**Series recording:** caption above the single-line series title. Up and Down
move through **All episodes**, **Episodes missing from library**, **New episodes only**,
and **Cancel series recording**. A check marks the saved rule and focus starts
there. OK applies the focused rule. The fourth row removes the series rule immediately. Back from the editor returns to
the series list. Viewers with read-only access see the title and saved rule.
Recording controls follow the
signed-in user's DVR permissions. Back returns from details to the list and
from the list to Scheduled on the guide. When an episode title is available,
the airing heading displays **Show title: Episode title**. Airing details show **Back** on the left and the available recording action
on the right. Back receives initial focus. Right focuses the red cancellation or stop action,
and OK submits it immediately.
The schedule list stays at a fixed height as viewers browse dates. Its date
heading and rows sit together below the header divider. Airing details use a 1120 px width and center vertically at
their fitted height, with about 32 px between the divider and the program title
and 48 px below the buttons.
Loading, updating, empty-list, and retry messages use the same 32 px inset
below the title divider as the airing heading.

Home starts recording-folder discovery in parallel with its shelves. The folder resolver
shares one `GET /LiveTv/Recordings/Folders` request and caches successful results for the
signed-in session, including an empty list. The resolver observes changes to `AuthSession` and drops the previous session's cache and pending lookup when the generation changes. Home can display its cards immediately.
Opening an eligible Home video library uses its ID to identify a DVR destination.
A discovery failure leaves that library usable and the next open can retry. The guide
uses the same resolver. Leaving Recordings for another action discards the pending
navigation, and an expired token follows the normal sign-in flow. If Jellyfin returns one library, the guide
opens the same library ID, browsing controls, and saved view as its Home tile.
With multiple folders, the guide opens a combined grid using the cards and
total count from `GET /LiveTv/Recordings` in server order. An empty folder list
also uses this endpoint. Opening the grid closes the guide and stops its live
stream. Both entry points group shows with multiple recordings and open a lone
episode directly. A single recording library saves its browse preferences under its
actual library ID. The root count includes every recording, and opening a show counts
only its recorded episodes. Removing the last visible episode returns to the parent
grid. Grouped filters commit after the final page and renew their timeout on each
successful page. A failed filter restores the previous view. Exiting Recordings returns to Home. The final time label remains visible, and
both layouts display four full channel rows. Opening the video preview moves
the toolbar and ruler down together by 32 pixels and reduces the row pitch
from 130 to 122 pixels. Closing the preview restores the full guide layout.
In both layouts, a full-width slate-blue band separates the date and half-hour
labels from the program details. The date and times share a 2 px downward
offset for optical centering in the 62 px band. A 2 px muted blue-gray divider starts at each half-hour boundary
and spans the full height. Each time label starts 16 px from the boundary,
leaving a 14 px gap after the divider. The yellow current-time marker points to the listings at the bottom
edge of the band.

Select the playing channel to restore fullscreen immediately, or select a
different channel to tune it fullscreen. In the guide, Back returns to the
first listed program on the first channel under the active Browse settings
and keeps the displayed time window. From there, Up focuses Browse. Right moves through Scheduled and Recordings.
During windowed playback, Up from any toolbar button focuses the video and shows
the fullscreen hint inside the frame. OK resumes fullscreen. Down from the video
returns to Browse and clears the video frame and hint on that same press. Down
from the toolbar returns to the selected airing.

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
The reporter keeps the oldest report queued until its `TaskPool` accepts it.
The pool creates one PlaystateTask initially and a second only when the first is busy.
If both tasks are running, dispatch resumes when a task finishes.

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
