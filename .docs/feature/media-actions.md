# Media Actions

The feature lives under `features/media-actions/`. Its components present the
action menu and deletion confirmation. MediaActionsController coordinates the
watched, favorite, and deletion tasks. Detail pages also use WatchedTask for
toolbar actions, and VideoPlayer uses it for playback completion. Shared helpers
define the action contracts and apply item changes in observing pages. The
production, Rooibos, and automation builds map these files to their existing
package paths.

Press `*` while focused on a title card in Home, Search, the video or music
library, a series' season grid, or a season's episode list to open the shared
Media Actions dialog. A centered, rounded 512 × 288 frame sits above the title
for every menu length. On Home poster rows and in all Movie and TV library layouts, Media Actions uses the selected
item's Thumb, then its first Backdrop, then the displayed card artwork. The
image fits inside the header at its original proportions. The choice uses the
metadata already on the card. Season cards on the series page carry their displayed
poster into the dialog. Fitted portrait posters are centered, with the rounded
mask sized to the loaded image's proportions. Home landscape rows keep their artwork and logo.
Episode stills on those landscape rows fill the 16:9 frame with the same centered
crop used on Home watching cards. When the focused Home card includes a series
logo overlay, the dialog uses that logo over the lower-left of the still. The
contrast gradient appears when the logo loads. A 4:3 still loses a little of the top and bottom
and keeps its original proportions. Other artwork fits entirely inside the frame. The title spans
the content width on one centered line and ends in an ellipsis when it overflows. Available context, such
as the series name and episode number, appears centered underneath. When artwork
is missing, the title moves to the top of the dialog. When an image URL is
present, the header reserves its space and shows the panel background until
the image loads. The placeholder appears only if the image fails to load.

The panel is 616 pixels wide, with 52 pixels of padding on all four sides of the artwork and action stack.
The panel grows to fit its contents up to 1056 pixels tall, leaving at least 12 pixels above and below it.
Rows are normally 12 pixels apart. The gaps can shrink to as little as 4 pixels when that lets every
action fit. If the rows still overflow, the list scrolls to reveal the focused action.
It uses the shared dialog panel with the active theme's fill and subdued outline. A focused standard action
has a solid white fill with a dark icon and dark text. When focus moves, the
previous row returns to its dark fill with a light icon and label.
Actions appear in one vertical stack of full-width
rows, with regular-weight labels, a 28-pixel left inset, and a 27-pixel gap between the icon box and the label. Long labels can wrap onto a second
line. **Remove from Favorites** and both Home hide actions use single-line labels
that truncate at rest and scroll on focus. The first action starts focused.
Up and Down move through the actions. When a message takes focus, the selected
row loses its highlight and pauses scrolling. Dismissing the message restores
focus to that row.
OK invokes the focused action. Delete opens a confirmation over Media Actions. Manage Artwork also opens above Media Actions. Other actions close the dialog. Back closes it without taking an
action and returns focus to the originating view.

For administrators, **Manage Artwork** uses a framed landscape icon and opens the [artwork overview](artwork.md) for the selected movie, series, season, or episode. The dialog publishes `Events.Media.OpenArtworkDialog` with the item ID and session generation. The controller matches them to the open dialog, checks current administrator permission, and opens the overview on the confirmation host. Back returns to the same action.

Action availability is based on the selected item and where the dialog was
opened. Season cards and watched-only callers offer the watched action and can also offer Manage Artwork and Delete.
Home watching cards can also expose the actions described in
[Hide Media from Home Watching Shelves](home-dismissals.md).

The dialog owns action availability and emits the existing item/action payload
before closing. MediaActionsContent owns the header, row order, and remote navigation.
DialogOptionButton centers the icon vertically and gives wrapped and scrolling
labels the full row height with a 3-pixel downward offset to visually align the lettering with the icon.
For text-only options, the icon is hidden and the label starts at the same 28-pixel left inset as the icon in illustrated rows.
Delete uses DialogDangerOptionButton with the same resting appearance and a
solid red highlight with a white icon and label when focused.
Each launcher publishes the selected item metadata, artwork, source page, and offered options
in `Events.Media.OpenActionsDialog`. MediaActionsController receives the event,
reads the active session from `AuthSession.Current()`, and supplies the primary OverlayHost
with the dialog fields and the permission lookup cleanup hook. It checks that session again when the user
chooses an action. OverlayHost restores the control that held focus before opening.

## Delete from server

**Settings > Device > General > Show Delete in Media Actions** defaults to Off for all accounts on the Roku. MediaActionsController reads the preference each time it opens the dialog. Off hides Delete and skips its permission lookup. After enabling it and closing Settings,
Delete appears last when Jellyfin grants the signed-in user `CanDelete` for the
selected item. Browsing requests omit the permission field. If the title already includes
`CanDelete`, Media Actions opens immediately using that value. Otherwise, with Delete
enabled, the dialog waits for the selected item's permission check to finish before opening.
A grant shows Delete on the first opening. A denial or lookup failure opens the menu with the other actions.
Back during the wait cancels opening the menu. Longer action lists scroll under the header as focus moves.

The confirmation heading is **Delete from server?** The question and warning share one regular-weight paragraph. Episode questions include the episode code and series name when available. Season and series questions identify the included episodes or seasons. The paragraph wraps naturally and the dialog grows with it. For unusually long titles, Up and Down scroll the paragraph while the buttons stay visible. Other item types use the warning “This action is permanent.”

Cancel starts focused. The confirmation's Delete button shows white text on
the standard dark background at rest and a solid red background on focus. Cancel
and Back return to Media Actions before submission. Confirming immediately disables
the buttons and sends one authenticated `DELETE /Items/{id}`. While progress is
visible, Back dismisses both dialogs. The controller keeps the request alive, so
another item can be confirmed while the first deletion is pending. Reopening
Delete for the same item on the same server and account shows the existing
operation's progress.

Only the confirmation can submit a delete. After handling navigation and Home hide
actions, the Media Actions close handler forwards only watched and favorite commands.
It logs and ignores any unexpected command, including `DeleteItem`.

MediaActionsController starts a fresh task for each watched, favorite, or delete
action and retains it in an array until it responds or reaches its 65-second
deadline. Results are matched to the originating task. A late response after a
deadline has no effect. MediaActionsController checks the session before publishing item
changes. If the viewer has returned to the same server and account, a completed
delete still refreshes their data. Artwork edits publish `Events.Media.ArtworkChanged`. For media state and deletion, pages subscribe to `Events.Media.ItemChanged` and handle changes for their server and user.
The controller handles `Events.Media.Favorite` and `Events.Media.Unfavorite` from the guide.
Each carries item metadata and the originating session generation. The controller uses
active-session credentials, rejects stale intents, and ignores a guide command while a
favorite write is pending for the same server, user, and item.
A rejected Live TV channel favorite publishes the fingerprint of the operation's
token through the auth event bus. The operation still completes and releases
the pending favorite. AuthController owns the sign-in decision.
Watched and favorite changes apply in completion order. Rapid opposite toggles can temporarily show
a different state until the page reloads.

Successful deletion closes its own confirmation if still open. A timeout or
lost response reports an uncertain result and refreshes from Jellyfin. Neither
case retries the delete. Page refreshes wait for an unrelated Media Actions
dialog to close so the refresh cannot take its focus. In Search, the refresh
uses the query that produced the visible results and preserves any keyboard draft.
A background deletion refresh preserves focus on the Home header or library controls.
When the grid owns focus, deletion restores the nearest available position. Music
reloads the current album or artist browse mode on return. TV season and series
pages use the deleted item's parent ID to refresh again if another deletion
finishes while the previous list is reloading.
A failed post-delete video library reload retries on activation before paging.
Deleting an episode invalidates the matching series page’s cached playback targets.
If deletion fails, the user sees an acknowledgment over Media Actions. An authorization failure also
removes Delete for the rest of that dialog session.
