# Settings presentation

The Settings sidebar displays the installed Starbase version supplied by authenticated discovery, including when both modules are empty.

Settings uses a centered 1680px-wide, 968px-high dialog. The category lists and
vertical divider retain their positions; the right-hand panels start at x=400
within the dialog content area and contain 1160px-wide glass cards.

## Launch and category lifecycle

SettingsContent initially constructs category navigation and the Libraries panel.
SettingsDialog assigns the account key, then explicitly loads and applies the full
local settings snapshot once before opening. Content initialization does not read
settings from the registry.

Other panels are created when their category first becomes
displayed, including through category-list focus. SettingsContent owns panel creation and card layout. SettingsSubtitlesPanel owns
its option content and control observers.
Visited panels remain attached until the dialog closes; switching categories does
not recreate controls or discard edits. There is no background preloading or cache
across dialog sessions.

The full edited snapshot remains independent of panel creation, so closing without
visiting every category preserves unvisited preferences. Subtitle state and language
options received before first visiting Subtitles are retained on SettingsContent and
applied when its panel is created. SubtitlePreferencesController owns account requests, and
SettingsDialog coordinates save-on-close and failure decisions.

This removes hidden category construction and duplicate settings loading from the
launch path. The first visit to another category incurs its construction cost;
request-to-visible-and-focused timing and category responsiveness require device
measurement before claiming a measured performance improvement.

The dialog heading identifies the displayed category, such as Settings › Libraries
or Settings › Media shell. It remains visible when focus moves into settings or
between pages. SettingsContent publishes categoryTitle through its category-change
path; SettingsDialog reads its initial value and observes changes to update the
existing Dialog title. This experimental presentation adds no passive category
highlight.

## Categories and cards

Current user contains Libraries, Media shell, Theme, Playback, Subtitles,
TV, Home, Screensaver, and DVD. All nine rows are visible at the existing 50px
pitch. The Device heading is at y=518 and its three-row list starts at y=552:
General, Video, and Advanced.
Category navigation wraps across both lists: Up from Libraries moves to Advanced,
and Down from Advanced moves to Libraries, updating the displayed panel with focus.

Every category uses [SettingsCard](settings-cards.md). Card headings render in
uppercase SmallBoldSystemFont. Options, categories, table rows, and actions use
sentence case, preserving proper names and acronyms such as TV, TMDB, and API.
Descriptions use muted SmallestSystemFont. The native control highlight indicates
focus; cards have no additional focus outline or horizontal divider rules.

SettingsDialog owns its fixed dimensions. SettingsContent owns the card width;
SettingsCard owns the content inset and radio focus overhang.
SettingsContent supplies the width and initializes card layout after
content children exist. SettingsCard derives radio positions and widths while
preserving each page's vertical layout. With a 24px inset and 32px native focus
overhang, radio lists start at x=56 and use 1048px items, leaving equal margins.

Libraries uses one titleless 1160 x 640px card. The 1045px table is centered at
x=57.5 with a 24px vertical inset and eight rows at the existing 68px pitch.
The DVD row, unavailable-cell dashes, and Poster-only navigation exceptions have
been removed from this table. The dialog remains 968px tall with a 738px divider.

The user-scoped DVD category contains only Menu highlights (Original DVD /
Rectangle radio options). Left returns to categories; Up/Down stays within the
highlight choices, and Back follows the existing save/cancel flow. DVD title grids
use five poster columns without a user setting. Old `dvd-titles-layout` registry
values are ignored rather than migrated.

The account-scoped `dvd-menu-highlights` preference defaults to `original`;
`rectangle` disables sheet loading. Invalid saved values use the default. MainScene
passes the normalized choice when opening a DVD, so highlight changes apply on the
next opening. Column changes continue updating the retained DVD browser without
reloading its catalog. Folder cards remain four-column thumbnails.

Playback groups next-item
behavior, paired auto-skip controls, and a compact next-episode prompt selector on
one page. Its nine-option picker opens above Settings through the confirmation
OverlayHost; selection or Back returns focus without closing or saving Settings.
All Playback card descriptions, including both Next item playback choices, use
automatic wrapped-text height so a fixed pixel limit does not suppress their second line.
General retains the API-key text-input focus frame. Advanced keeps its
Reset, Abort and Erase all data confirmation inside one card.

## Subtitle pages and saving

Current user -> Subtitles has two fixed pages: Jellyfin mode and preferred language,
then local per-account burn-in. A bottom-right page number and chevron
indicate navigation; both chevrons appear to the right of the number. Pages use
a short fade. The language picker replaces page one temporarily and Back returns
to Edit without saving. See [account subtitle settings](account-subtitle-settings.md).

Burn-in and other local settings save when Settings closes. Mode and language
save to Jellyfin when closing Settings, before local preferences are saved.
Failures open a separate Retry/Discard/Keep editing confirmation above Settings.
Closing saves block input immediately and delay spinner visuals by two seconds.
Retry retains page-two focus while loading;
completion focuses the mode list or Retry unless the viewer has navigated away.
Mode descriptions follow the focused mode while its list owns focus, otherwise
the saved/pending selection, including pending edits.

## Local preferences and previews

SettingsStore owns normalization and the local snapshot. Account settings include
burn-in. Device-wide values include startup account selection, account badge visibility, video
streaming mode, the TMDB API key, and **Show Delete in Media Actions**. This last setting
appears below the API key in Device > General and defaults to Off. The old global burn-in value is ignored
and deleted during normal settings saving, as described in the account subtitle
document. Accounts without a saved burn-in value use During transcoding.

Device > Video lists the five [video streaming modes](video-playback-options.md).
Automatic is the default. Always attempt Direct Play is opt-in and applies
across accounts on the device. Media Options can override it for the current playback session, including queued titles.

Theme offers Blue, Black and Grey. Theme and watched-indicator changes preview
through the existing dialog events; local persistence still occurs on close.
Media shell uses two pages with standard option fonts and original card padding.
The first contains Movie Layout and Music Layout above TV Series Layout and TV
Episode Layout; the second contains Theme music. Additional settings, page
numbers, chevrons, and a short fade follow the subtitle paging presentation.
Each radio list contains only supported choices;
saved choices and deferred rendering fallbacks are described in
[Media Shell Layout Preferences](media-shell-layout.md). The Playback interval
picker uses
NextEpisodePromptSeconds.Options() for its nine labels and stored values; Off
remains the default. Relocating this fallback does not alter its playback rules.
Automatic skipping is described in [Next Item Playback](next-item-playback.md).

## Retained experiment references

The glass graphic is generated by scripts/generate-settings-card-assets.mjs.
The earlier solid graphic remains available as images/buttons/fhd/primary-focused.9.png,
with historical tints Blue 0x203957FF, Black 0x282828FF and Grey 0x505050FF.
There is no remaining TV-only theme updater; switching variants would now be a
SettingsCard rendering change.

The original wider-dialog patch is retained at
build/wider-settings-experiment/experiment.patch. It predates the shared-layout
cleanup and is a historical reference, not a patch to reverse blindly against
the current tree. Reversing the experiment now requires restoring a 1040px card
width in SettingsContent and a 1560px dialog width in SettingsDialog, the matching custom input/text widths
and subtitle indicator position, and the unframed Libraries table. Earlier
subtitle functionality and the card redesign must remain intact.

Full runtime suites and UI automation remain deferred during active iteration.

## Badge preferences and TV layout

The Theme category places **Watched indicator** and **Show unwatched episode
count** side by side beneath the full-width Theme choices. SettingsCard measures
its full heading using an unconstrained label; SettingsContent uses those widths
to share spare space equally after both headings. The cards span 1160px with
a 16px gap and remain 240px tall. Count choices are **Off** (default),
**Subtle**, and **High contrast**. Left/Right moves between badge cards; Up from
the first option returns to Theme, and Left from the watched card returns to
categories. Editor focus restoration retains the selected card.

The TV category uses a single page with paired episode-scroll and season-card
controls above **Skip series page for single-season shows**. Home episode artwork
now lives in the Home category. Neither category uses paging controls or fades.

Count selections preview through the Settings overlay and persist per account
on close. See [Watched Indicators and Unwatched Episode Counts](watched-indicator.md).

## Home preferences

Home follows TV and contains the account-specific combine option above the existing
episode artwork preference. TV retains episode scrolling, season cards and the
single-season shortcut. Panels retain lazy initialization and generic vertical
radio navigation. See [Combined Home Watching Row](combined-home-watching.md).

## Category registration

SettingsContent keeps one ordered definition for category titles, panel component
names, panel IDs and device/user membership. It derives list titles, counts,
offsets and panel/control storage from that definition. All category dispatch
uses the complete SettingsNavigation.Category constants, preserving indices
0 through 10 and the existing order. User categories precede device categories
in the definition, matching the navigation offset contract.

Category-specific references, handlers, options and value application remain
owned by SettingsContent. Panels are still created lazily and retained, edits
survive category changes, and subtitle paging, previews, focus restoration and
Advanced reset confirmation keep their existing behavior. Separate category
tests exercise list-driven initialization alongside existing navigation and
retained-state coverage.

DVD settings source/diff review only. Deferred device checks: nine-category focus
and wrap, column-button/radio navigation, save/cancel and account isolation,
fixed five-column title layout, 1080p/720p layout, both highlight modes,
rectangle mode without sheet requests, and original-artwork fallback. No tests
changed or run, builds, automated validation, deployment or device checks.
