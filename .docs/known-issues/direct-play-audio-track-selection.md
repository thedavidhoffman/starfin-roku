# Direct Play audio-track selection

## Status

Reproduced on Roku and addressed for tagged audio languages on Roku OS 12.5 and
later. Same-language tracks and streams missing language metadata can still
depend on Roku's native track selection.

This investigation is separate from the stream-change backward-position jump
addressed by enabling `seekMode="accurate"`. There is no evidence that audio-track
selection caused that jump.

## Potential user-visible behavior

For a directly played file containing multiple audio tracks, Starfin can display
the negotiated audio selection while Roku independently selects a different
track. A possible example is Starfin showing the file-default language while
Roku plays another language according to the device's audio preferences.

The most useful paths to investigate are initial Direct Play and switching back
to the file-default audio track after selecting another track.

## Original behavior

1. Media Options records the selected Jellyfin audio-stream index. Changing audio
   during playback requests a stream restart.
2. Playback negotiation sends `AudioStreamIndex` to Jellyfin.
3. `shouldForceStreamSelection()` compares an explicitly requested audio index
   against the file-default audio index. Selecting a non-default track disables
   Direct Play and requests server-side stream selection through remuxing or
   transcoding, according to the video mode.
4. Selecting the file-default track can still allow Direct Play. The static
   playback URL includes `AudioStreamIndex`, but the static response serves the
   original file rather than removing its other audio tracks. HTTP direct
   sources can use their original URL.
5. VideoPlayer does not assign Roku's native `audioTrack` or observe
   `availableAudioTracks` / `currentAudioTrack`. Its accepted audio index and
   descriptive metadata come from the playback-resolution response, not
   confirmation of the track Roku is playing.

The server-side selection safeguard still handles non-default tracks. The
mismatch occurs when Roku receives the original multi-track file and chooses
audio independently of Starfin's resolved selection.

Relevant Starfin source:

- [Stream selection](../../components/tasks/Video/VideoPlaybackInfoTask/Helpers/StreamSelection.bs):
  `buildStreamInfo`, `shouldForceStreamSelection`, `getDefaultAudioStreamIndex`,
  and `getResolvedAudioStreamIndex`.
- [Playback negotiation](../../components/tasks/Video/VideoPlaybackInfoTask/Helpers/PlaybackRequest.bs):
  `negotiatePlaybackInfo`.
- [Playback resolution](../../components/tasks/Video/VideoPlaybackInfoTask/Helpers/PlaybackResolution.bs):
  `getPlaybackFlags` and `buildPlaybackResolution`.
- [Media Options application](../../components/pages/Video/VideoPlayer/Helpers/StreamOptions.bs):
  `onMediaOptionsApplyTimerFire`.
- [Native player setup](../../components/pages/Video/VideoPlayer/Helpers/PlaybackSession.bs):
  `buildVideoContent` and `startVideoContent`.

## Comparison with Jellyfin Roku and Moonfin

The comparison is based on the local checkouts at `C:\dev\jellyfin-roku` and
`C:\dev\Moonfin\Roku`, not a claim about every released version.

| Responsibility | Starfin | Local Jellyfin Roku and Moonfin |
| --- | --- | --- |
| Request an audio stream from Jellyfin | Sends the selected audio-stream index during negotiation | Also send an audio-stream selection during negotiation |
| Select native Roku audio | Does not set `audioTrack` | Both assign `m.top.audioTrack = m.top.audioIndex.toStr()` when an index is present, with a `"2"` fallback |
| Observe available native tracks | Does not observe `availableAudioTracks` | Both register `onAvailableAudioTracksChanged` |
| Reconcile a preferred native track | No native track reconciliation | Match a stored preferred track name against Roku's available tracks, take its `Track` identifier, and reload playback |
| Verify what Roku actually plays | No `currentAudioTrack` confirmation | Jellyfin's available-track handler checks `currentAudioTrack` to avoid a redundant reload; Moonfin's inspected handler does not have that same guard |

Reference locations in the local checkouts:

- Jellyfin: `components/video/VideoPlayerView.bs`, initialization,
  `onAvailableAudioTracksChanged`, and `onVideoContentLoaded`.
- Moonfin: `Roku/components/video/VideoPlayerView.bs`, the corresponding
  initialization and handlers.
- Jellyfin: `components/ItemGrid/LoadVideoContentTask.bs`,
  `addAudioStreamsToVideo`, constructs preferred track names using
  `#uniq:<title>(<audio ordinal>)`.

These implementations inform the investigation; they are not proof that a
Jellyfin stream index always equals a Roku track identifier. Do not copy the
numeric assignment, fallback, or title-based mapping without checking the
actual tracks exposed by the relevant container and playback method.

## Platform and server evidence

[Roku's Video documentation](https://developer.roku.com/dev/docs/video) describes:

- `audioTrack`: the selected native audio-track identifier.
- `currentAudioTrack`: the track actually playing, which can differ from the
  selected track when the selected format cannot be played.
- `availableAudioTracks`: available tracks with `Track`, `Name`, and `Language`.
- Automatic selection based on device preferences and audio characteristics when
  an application has not explicitly selected a track.

The local Jellyfin server checkout provides additional evidence:
`C:\dev\jellyfin\Jellyfin.Api\Controllers\VideosController.cs`, in the static-stream
branch, returns the original file through
`FileStreamResponseHelpers.GetStaticFileResult`. Consequently, adding an
`AudioStreamIndex` query parameter to that static URL is not equivalent to
selecting the native track in Roku.

## Reproduction and verification needed

Choose a title that actually reports **Direct Play on the test Roku** and has at
least two distinguishable audio tracks, ideally different languages or main
audio versus commentary. Record the exact movie version or episode. A file with
multiple tracks that always transcodes is not sufficient to test this gap.

To identify a candidate in Starfin:

1. Check Media Options > Audio for multiple tracks.
2. Select Automatic video mode and turn subtitles Off to avoid subtitle burn-in
   forcing transcoding.
3. Start playback and confirm Media Options > Information reports Direct Play.

For that fixture, capture the following without recording authentication tokens
or unmasked stream URLs:

- File audio streams: index, title, language, codec, and default flag.
- Requested and resolved Jellyfin audio indices and actual playback method.
- Roku `availableAudioTracks`, `audioTrack`, and `currentAudioTrack` after startup
  and after each stream change.
- The audio selection shown by Starfin and the audibly identifiable track.
- Device audio preferences and Jellyfin account audio preferences.

Exercise initial Direct Play, selection of a non-default track, and selection of
the file-default track again. Confirm the playback method at every step rather
than assuming it remains Direct Play. Compare with remuxed/transcoded playback,
where the output track identifiers may differ from the original file's indices.

A confirmed defect requires evidence that the intended/displayed selection and
actual played track disagree. Numeric differences between Jellyfin and Roku
identifiers alone are not proof of a mismatch.

## Device reproduction and fix

The re-encoded Blacklist MKV was indexed in the test library as *The Middle*
S01E01. It uses H.264 video with French and English AAC-LC tracks. Jellyfin
resolved French (stream index 1), the file default, while Roku selected English
(native track ID 3). Setting the Roku Video node's audio language preference
before assigning content changed the active track to French (native track ID 2).
Both runs used Direct Play.

Starfin supplies this preference at each Direct Play content assignment using
the selected source's resolved audio track. ISO 639-2 language aliases are
normalized to their ISO 639-1 equivalents where available. A regional match
takes precedence over the base language. The player clears the override for
server-selected streams or when the track's language is unavailable. Older Roku
OS versions that lack the Video field continue with native audio selection.

On the test Roku, the file default played French and checked French in Media
Options. Choosing English in Jellyfin selected the non-default track through
transcoding. Manually switching back to French returned playback to Direct Play
and restored both the French checkmark and the active French track.

The preference selects a language. Files with multiple tracks in that language
or missing audio language tags can still produce a different native selection.
The Jellyfin track index and Roku native track ID are separate identifiers.
