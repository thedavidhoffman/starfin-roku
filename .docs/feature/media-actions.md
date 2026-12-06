# Title Actions

Press `*` while focused on a title card in Home, Search, the video or music
library, a series' season grid, or a season's episode list to open the shared
Title Actions dialog. A centered, rounded 512 × 288 frame sits above the title
for every menu length. On Home poster rows, Title Options uses the selected
item's Thumb, then its first Backdrop, then the displayed card artwork. The
image fits inside the header at its original proportions. The choice uses the
metadata already on the card. Home landscape rows keep their artwork and logo.
Episode stills on those landscape rows fill the 16:9 frame with the same centered
crop used on Home watching cards. When the focused Home card includes a series
logo overlay, the dialog uses that logo over the lower-left of the still. The
contrast gradient appears when the logo loads. A 4:3 still loses a little of the top and bottom
and keeps its original proportions. Other artwork fits entirely inside the frame. The title spans
the content width and can wrap to two centered lines. Available context, such
as the series name and episode number, appears centered underneath. When artwork
is missing, the title moves to the top of the dialog. When an image URL is
present, the header reserves its space and shows the panel background until
the image loads. The placeholder appears only if the image fails to load.

The panel is 720 pixels wide for every menu length, with 26-pixel insets.
It uses the shared dialog panel with the active theme's fill and subdued outline. The focused action
has a solid white fill with a dark icon and dark text. When focus moves, the
previous row returns to its dark fill with a light icon and label.
Actions appear in one vertical stack of full-width
rows, with a 27-pixel gap between the icon box and the label. Long labels can wrap onto a second
line. **Hide from Next Up & Continue Watching** uses the slashed-eye icon and
scrolls its single-line label while focused. The first action starts focused.
Up and Down move through the actions. When a message takes focus, the selected
row loses its highlight and pauses scrolling. Dismissing the message restores
focus to that row.
OK invokes one action and closes the dialog. Back closes it without taking an
action and returns focus to the originating view.

Action availability is based on the selected item and where the dialog was
opened. Season cards and watched-only callers retain a single watched action.
Home watching cards can also expose the actions described in
[Hide Media from Home Watching Shelves](home-dismissals.md).

The dialog owns action availability and emits the existing item/action payload
before closing. MediaActionsContent owns the header, cards, and remote focus.
OverlayHost and MainScene retain their existing routing and focus-return roles.
