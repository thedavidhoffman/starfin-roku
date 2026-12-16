# Artwork overview

Administrators open **Manage Artwork** from Media Actions on a movie, series, season, or episode. Starfin reads the administrator permission from the authenticated user profile on sign-in, session restoration, and account switches. Missing permission hides the action.

The dialog header shows the movie or series title. Season and episode views use the selected item's name when the series title is unavailable. The overview loads the selected item's own image inventory. The primary image appears first, followed by a column for the title logo, thumbnail, and other artwork, and a column of individually focusable backdrops in server order. Empty columns collapse. Images fill equal-width columns and their heights follow their proportions. The three 488-pixel frames have 36-pixel gutters. Stacked tiles have a 36-pixel gap before the next white label. Title logos have 30 pixels of padding on each side. On focus, a white ring follows the rounded image corners with the regular library stroke weight (9 layout pixels at FHD, 11 at HD). The masks and border textures use partial alpha coverage along their curves for smooth edges.

Arrows move focus between images and scroll the active column as needed. OK on a movie or series poster opens the poster picker inside the dialog. When a movie or series has no primary image, its Poster tile shows the standard placeholder. OK on that tile opens the same picker. Back closes the overview and returns to Manage Artwork. A loading message, empty inventory message, or request error occupies the content area when appropriate. Changing accounts dismisses the overview. The controller builds the private artwork request after receiving the Media Actions open event. Removing or replacing the dialog invokes its teardown function to stop inventory and picker tasks.

Options on an installed poster, title logo, thumbnail, or backdrop opens the shared ArtworkOptionsDialog over the gallery. The standard Dialog component supplies the centered panel, title, and dimmed backdrop. Move rows use the up and down chevron icons. The destructive option row uses the trash icon. The title identifies the selected tile. The menu content starts 24 pixels below the title divider. The panel fits its available actions, and removal confirmation stays in the same overlay.

The removal confirmation splits its button row evenly between **Cancel** and **Remove**, with a 16-pixel gap. The confirmation uses a text-only danger button for **Remove**.

## Season posters and episode stills

Manage Artwork opens a compact overview with one focused tile, **Season poster** or **Episode still**. The panel fits the image and caption. A missing primary image uses the portrait or landscape placeholder. OK opens the full-size provider picker with five columns for season posters and four for episode stills. Choosing a replacement updates the tile and returns focus to it. Back returns to the tile without saving.

Options (`*`) on the installed tile opens its artwork menu. Choosing **Remove** opens a confirmation with **Cancel** focused. Successful removal returns focus to the placeholder. Options has no action on a placeholder or in the provider picker.

## Removing a poster

With an installed Poster focused, press Options (`*`) and choose **Remove poster**. The confirmation names the selected item and focuses **Cancel**. Back or Cancel restores poster focus. Confirming sends one authenticated DELETE for that item's primary image. After success the overview focuses the placeholder, preserves other artwork, and publishes the artwork change with `removed: true` so underlying views retire the old poster. A failed removal retains the image and shows an error.

## Managing backdrops

With three or more installed backdrops, the column advances in whole-card steps. The first two landscape cards share the initial view, with a peek at the next card down to the one-pixel dialog inset. As focus advances, the preceding backdrop moves to the top and the focused card appears beneath it. Up retraces those positions. Focusing Add Backdrop places the button below the final backdrop. If a pair is too tall to fit, the focused card or button takes the top position.

Movies and series have a full-column-width **Add Backdrop** button at the bottom of the backdrop column, including when it is empty. The button opens the four-column landscape picker. OK adds the selected image and returns to the overview. Back returns to the button.

Press Options (`*`) on an installed backdrop to open its menu. **Move up** and **Move down** are available when there is an adjacent image in that direction. Moving keeps focus on the moved image. **Remove backdrop** asks for confirmation with Cancel focused. Removing focuses the next image, the previous image at the end, or Add Backdrop when none remain. The app checks the selected indices against the current inventory before an indexed edit and reloads the server order afterward. A successful backdrop edit publishes an artwork change even if the inventory read fails. In that case the cards retain their known tags while MediaActionsController retries the read for the current account. The retry can update the cards after the gallery closes. If both reads fail, the next ordinary item load supplies the server order.

## Title logo editing

Movies and series have a **Title logo** tile above Thumbnail. OK opens the four-column picker, including from the landscape placeholder when the item has no logo. Select a logo to apply it, or press Back to keep the current artwork. On an installed logo, press Options (`*`) and choose **Remove title logo** to open the confirmation. Successful removal focuses the placeholder. Both replacement and removal publish the artwork change for Jellyfin’s `Logo` image type.

## Thumbnail editing

Movies and series have a focusable Thumbnail tile below the title logo, including when the item has no thumbnail. The empty tile uses the landscape placeholder. Eligibility follows the item across the library, Home, and Search.

OK opens the shared artwork picker. Thumbnails use four 366-pixel landscape columns with 24-pixel gutters. Each preview fits within 366 by 206 pixels and keeps its proportions. The picker displays provider dimensions when both are supplied. Paging, Retry, Back, OK to apply, and Options to remove an installed image follow the poster workflow. Saving, canceling, or removing returns focus to Thumbnail. An empty catalog or failed save keeps the current artwork.

Thumbnail requests target Jellyfin's `Thumb` image. Successful changes publish `Events.Media.ArtworkChanged` for that type. Landscape views that prefer the item's thumbnail can switch from their existing fallback after an addition and restore it after removal.

## Poster picker

The grid begins 24 pixels below the dialog title divider and presents provider posters in five 288-pixel columns with 24-pixel gutters. Each framed poster fits within 288 by 432 pixels, preserves its proportions, and shows its original dimensions underneath when available. The image, idle border, focus ring, and panel-colored corners share the same frame bounds. The idle border is three pixels wide. Their arcs share a center in the HD and FHD assets. The focused poster or thumbnail uses the same library-weight ring as the overview. The ring draws inside the frame so focus preserves the grid spacing. The first poster receives focus. Left and Right stay within a row. Up and Down keep the column when possible and land on the last poster of a shorter row. The focused row is fully visible. The next row ends one pixel above the inside edge of the dialog’s bottom border while browsing. A transient status or retry action occupies that space when needed.

The picker requests 20 primary images at a time and starts the next request when focus reaches the 16th poster of a full batch. Appending results preserves the focused poster and scroll position. A failed request offers Retry and an empty catalog shows an inline message.

Back returns to the focused poster without saving. OK on an alternative immediately applies its full provider image to the selected item. While the save is pending, the picker holds selection and prevents duplicate submissions. A successful save returns to the overview and reloads the image inventory, including its new cache tag. A failed save shows an acknowledgement and retains the selection for retry.

After Jellyfin accepts a poster, the picker publishes `Events.Media.ArtworkChanged` with the primary image owner, the account context, and the updated image tag. If reading the tag fails, a fresh cache key still forces a download. Retained TV pages, browse cards, and the Media Actions header refresh matching primary image URLs in place, including a parent image displayed by a child item. Pages update their item data or reload it so recycled cards receive the current artwork. The season card and its Media Actions header use the series poster when the season has no poster. Installing a season poster replaces that fallback in both places, and removing it restores the fallback. Back and failed saves emit no change.

## Refreshing open views

The season page updates its retained episode data when a still is added, replaced, or removed. Its cards use that data when they are recreated. Detail pages rebuild matching image URLs, including the series logo shown on a season or episode. Removing a logo restores the text title.

Home updates the affected shelves and retains the user's position. The Media Actions dialog updates its header while the artwork overview is open.
