# Hide media from Home watching shelves

Press `*` on a movie or episode in a Home watching shelf to open its [Media Actions menu](media-actions.md).

| Home layout | Card | Available hide actions |
| --- | --- | --- |
| Separate rows | Continue Watching movie or episode | **Hide from Continue Watching** |
| Separate rows | Next Up episode | **Hide from Next Up & Continue Watching** |
| Combined row | Movie or series eligible only for Continue Watching | **Hide from Continue Watching** |
| Combined row | Series eligible only for Next Up | **Hide from Next Up & Continue Watching** |
| Combined row | Series eligible for both shelves | Both actions |

Movies are hidden by item ID and episodes by series ID. A Continue Watching hide
keeps a duplicate Next Up card suppressed while Jellyfin still reports a raw
Continue Watching entry for that series. Jellyfin still owns resume progress,
watched history, and which items qualify for each shelf.

## When a hidden title returns

When you choose Hide, Home asks Jellyfin for the movie's `UserData.LastPlayedDate`
or the most recent playback of any episode in the series, including partially
played episodes. Home saves that date as the cutoff. If Jellyfin confirms that
there is no recorded playback, Home saves zero. If the lookup fails, Home keeps
the current hide preferences and reports the error.

Home shows the title again when Jellyfin reports playback strictly newer than
the saved date and the title qualifies for a shelf. Playback on another client or
playback exited with the Roku Home button can qualify once Jellyfin records it.
Home keeps the saved cutoff, so clearing playback history can make the hide apply
again.

On a shelf refresh, Home uses the playback dates already present in Continue
Watching. A fresh episode date can bring a series back while its lookup is
pending. Next Up can return an unwatched future episode, so Home checks the
latest episode activity once for each affected series across both shelves.
Each lookup uses the shared 30-second HTTP timeout.
Each successful lookup updates its series as soon as it arrives, including
when Jellyfin reports older or empty history. A failed lookup keeps the best
playback evidence Home has and can retry on the next refresh. Results from
superseded refreshes are discarded.

When a hide lookup confirms its cutoff, the controller replaces any Continue
Watching request still in flight. Only a snapshot requested after that point
can establish newer playback during the save. Series activity updates the
Options menu eligibility immediately and rebuilds only rows whose visible
cards changed.

The series selection helper uses the enabled shelves' raw items and their
saved hides. HomeWatchingController owns the attempts, lookups, and preference
writes. HomePage receives the resulting rows and routes the Options selection.

## Server storage and refresh

Starfin stores two JSON timestamp maps in the signed-in user's Jellyfin
`CustomPrefs` document, under `client=starfin-home-dismissals` and the all-zero
preference ID. The all-zero ID keeps first creation and lookup aligned on
Jellyfin 10.11.11. Times are UTC epoch milliseconds. Home reads the latest
document before writing and preserves unrelated keys. The display preferences
task has separate read and write entry points. Devices on the same
account share the preference. Simultaneous writes from two devices can overwrite
each other.

Home waits for the initial preference read before showing the watching shelves.
Other shelves can become usable first. When the watching shelves are the only
content, Home keeps the initial spinner until preferences settle, including
when all the cards are hidden. If one hide list is malformed, Home keeps
its last confirmed list and still uses the other one. A hide that affects both
shelves requires both lists to be readable. A failed save leaves the last
confirmed hides in effect and shows the error when the viewer returns to Home
in the same session. If Jellyfin rejects a save with a 401, a published token
rejection triggers sign-in recovery. If publication fails, Home reports the
failed save and continues with the next queued hide.

The menu captures the selected title and offered actions, so a refresh while it
is open still targets the intended title. After a card disappears, Home keeps
the viewer's current focus if possible or moves to a surviving card or shelf.

In the application log, `HomeWatchingController` records `Hide confirmed` with
the action, movie or series ID, target type, and saved cutoff. Search for the
same `targetId` in `Dismissal visibility` entries to follow a card being hidden
and returning after newer playback. Each entry identifies the source shelf,
whether it was combined, and the cutoff and latest playback in UTC epoch
milliseconds. The first observation in a session establishes the baseline.
Repeated refreshes with the same outcome stay quiet.

`Watching row change=added` and `Watching row change=removed` record changes
to the finished rows for titles with a saved hide. Each entry names the shelf
and includes the dismissal's `targetId` and the card's `itemId`. For an episode,
these identify the series and the individual episode. The combined row is logged
as `Continue Watching & Next Up`. Reordering or updating an existing card
produces no membership entry.
