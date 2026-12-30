# Enhanced Collections

An optional pinned banner fills a fixed 8:1 strip above the scrolling viewport, center-cropped. Opening top spacing can be removed. Top-level edge-to-edge images scroll with the layout and use the full canvas width and source aspect ratio. Column images stay within their cell.

## Entry and access

The Collections picker receives its availability from
[Starbase discovery](starbase-discovery.md) through MainScene on entry and
when capabilities change. Only `modules.enhancedCollections.hasContent` enables a template lookup.
The flag can arrive after the picker opens. Each picker load or refresh gets
one index from `/Starbase/EnhancedCollections/Templates`. Returning from a
detail screen keeps the existing index. The picker still renders only the
active viewer's Jellyfin results, including the existing top-tag filter.

Starfin treats collections tagged `TOP` (case-insensitive) as parents.
Selecting one starts standard child collection drilldown immediately, even
when a matching template exists or the template index is still loading.

For other cards, the picker matches by GUID, ignoring case and hyphens.
Selection waits for a pending index. Back cancels the selection. Replacing the
request or closing the picker detaches its task so a late response cannot
open a page. Unmatched cards retain the existing child collection drilldown.
Grouped collections opened within VideoLibrary keep their existing routing.

EnhancedCollectionTask fetches the current design on each matched open and
pages through the viewer's direct Jellyfin members. Each grid resolves its
saved IDs in order against those results. Current library data supplies names,
images and navigation. Provider IDs and saved title metadata never grant
access. The client has no editing or upload workflow.

All reads preserve the server base path and use the active token. Expired
authentication goes to the existing token rejection handler. A denied or
missing design, failed member read or entirely unusable page falls back to
VideoLibrary. Failed image loads trigger a small authenticated range request
to distinguish a rejected session from a missing asset.

## Presentation and navigation

EnhancedCollection fills the TV canvas with one scroll position and safe
margins. Sections stack in saved order. A card surrounds the whole section.
Only authored headings and paragraphs supply visible document text. A pair of
cells shares a gutter and uses the saved width ratio. Each grid lays out its
own four, five or six columns or sizes automatically within the available width.
Images use a bounded proportional fit and optional independent card frame.
The image description supplies the poster's audio guide text. Unknown blocks,
invalid image paths and empty grids leave other content available.

Poster grids prefer Primary, Thumb and Backdrop. Thumbnail grids prefer Thumb,
Backdrop and Primary. Missing artwork uses a placeholder. Picker layout
preferences do not affect the design. Remote images load near the viewport.

Left and Right move within a row. Up and Down move between rows and scroll
through long sections without titles. OK opens the current library title using
the standard movie, series, season, episode or music video route. MainScene
retains the page while details are open. Back restores its scroll position and
focus ring. Back on the design returns to the same picker card.

## Regression coverage

Rooibos specs under `tests/rooibos/specs/features/collections` cover the
request contract, filtering, layout and remote handling. MainScene specs cover
picker return and standard fallback. For device verification, open a non-first
matched picker card, scroll to a later grid, open a non-first title, then press
Back twice. Compare the title ID, scroll offset and original picker ID at the
two return points. Also exercise a missing design and a text-only design.
