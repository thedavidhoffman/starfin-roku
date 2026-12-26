# Overlay routing

Use the shared `Overlay` enum for the `id` field of an overlay request. Its source is
`features/overlay/helpers/Overlay.bs` and its packaged import is `pkg:/source/overlay/Overlay.bs`.
Use the same member when updating a dialog, registering a handler, or dispatching a close event.
The request's `componentName` determines which SceneGraph component the host creates.

For example, selecting `MediaActions.NavigationAction.Artwork` publishes
`Events.Media.OpenArtworkDialog`. MediaActionsController opens `ArtworkDialog` with
`Overlay.ManageArtwork` on the confirmation host. The controller also registers
`Overlay.MediaDeleteConfirmation` on that host so each dialog's close event follows
its own path while the underlying Media Actions dialog retains its place.

Give each new route one enum member and keep its string value stable. Tests that
check the request contract can assert the literal string independently of the enum.
