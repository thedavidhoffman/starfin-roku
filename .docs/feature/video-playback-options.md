# Video Playback Options

The Video and Video bitrate categories in [Media Options](media-options.md)
set overrides for the current playback session. Previous, Next, immediate
autoplay and the Up Next prompt keep both choices across the queue. Each item
resolves its own audio and subtitles. Recovery can change the effective mode
for one stream without changing the viewer's chosen mode for the next item.

Returning to the same detail page keeps the current choices. Opening a title
independently starts with the device streaming mode (Automatic by default)
and Device default bitrate. Media Options never saves these overrides to
device or account settings.

The same dialog is available from the cog-and-summary button in the player.
Playback uses the same `PlayerToolbarButton` component for Cast, transport, and Media Info.
Cast and Media Info opt into its compact presentation: 58 pixels high, vertically
centered alongside the unchanged 75-pixel transport controls. Cast stays circular;
Media Info keeps its persistent summary with a 32-pixel cog, the MediaShell's text
font and spacing, and centered content with the focused 1-pixel optical adjustment.
The compact controls experimentally reuse DynamicButton?s blue-grey translucent
unfocused background; focus remains white with inverted icon/text
colors. Both remain single focus stops. The summary retains its 600-pixel cap and
20-pixel gap before Cast. Both sit on the left beneath the title, before the
centered transport controls. Pill assets for both sizes are generated for FHD and HD
by `scripts/generate-playback-summary-assets.mjs`.
`PlayerToolbarButton` keeps layout metrics, text/icon geometry, and appearance in
separate component-local helpers. Its `render()` normalizes disabled focus and
publishes `preferredWidth` after applying layout and appearance.
Back from the Cast view restores toolbar focus to Cast, matching Media Info dismissal.
If Cast is unavailable, focus falls back to Play/Pause.
Choices are staged until Back closes the dialog. Any required restart applies
all changed options together, at the selected chapter or captured position. The selected mode is reflected
on the title's MediaShell page when playback stops.

Subtitle burn-in is requested only when a real subtitle stream is selected.
Restarting a title with subtitles Off, including a switch to either Force
Transcode mode, preserves the Off selection and does not allow the server to
introduce or burn in a subtitle track.

## AV1 Capability Detection

Direct-play profiles probe AV1 with `CanDecodeVideo({ Codec: "av1" })`, without
a container. Some Roku devices falsely reject container-qualified AV1 probes;
the official Jellyfin Roku client uses the same codec-only workaround. A positive
result advertises AV1 in the existing MP4, HLS, MKV/WebM, and TS direct-play
profiles. A negative result does not advertise AV1. Audio support and the other
profile constraints still apply. Transcoding profiles retain their container-specific
probes; this workaround does not claim AV1 support in additional HLS output formats.

Container-specific audio, channel limits, and video profile/HDR constraints are
documented in [Playback Device Capabilities](device-capabilities.md).

## Playback Mode Matrix

Movie version selection is separate from the Video playback mode. The Versions
category uses the same staged commit and combined restart, while retaining the
chosen mode across versions. See [Movie Versions](movie-versions.md).

| Option | Direct Play | Direct Stream | Transcoding | Video stream copy | Audio stream copy |
| --- | --- | --- | --- | --- | --- |
| Automatic | Enabled | Enabled | Enabled | Allowed | Allowed |
| Automatic (Remux Disabled) | Enabled | Disabled | Enabled | Disabled | Allowed |
| Always attempt Direct Play | Override at Device default bitrate only | Enabled | Enabled | Allowed | Allowed |
| Force Transcode (Allow Remux) | Disabled | Enabled | Enabled | Allowed | Allowed |
| Force Transcode (Remux Disabled) | Disabled | Disabled | Enabled | Disabled | Allowed |

Automatic is the normal playback mode. It allows Jellyfin to choose Direct
Play, Direct Stream/remuxing, or transcoding based on the file, selected audio
and subtitle tracks, device capabilities, and network limits. It also preserves
the app's existing compatibility handling for selected streams.

## Automatic With Remux Disabled

Automatic (Remux Disabled) sends Jellyfin the following controls:

```text
EnableDirectPlay=true
EnableDirectStream=false
EnableTranscoding=true
AllowVideoStreamCopy=false
AllowAudioStreamCopy=true
```

These are the normal request controls when the selected audio is compatible
and no non-default audio stream requires explicit selection. The app disables
Direct Play when its Roku capability check determines that selected
multichannel AAC must be converted, or when a non-default audio stream is
selected. Direct Stream and video stream copying remain disabled in either
case.

Jellyfin may Direct Play the original file when the complete file and selected
tracks are compatible. If Direct Play is unavailable, Jellyfin must provide a
transcoding stream and may not copy the video stream into it. This preserves
original quality and avoids server processing when Direct Play is possible,
while avoiding the video-remux path when fallback conversion is required.

Audio stream copying remains allowed. Jellyfin may copy compatible audio or
encode incompatible audio according to the Roku device profile.

## Always attempt Direct Play

Choose **Always attempt Direct Play** under Settings > Device > Video > Video
streaming mode to set the device default. For the current session, choose **Attempt Direct Play**
under Media Options > Video on the details page or during playback.
Starfin requests playback information with the same flags as Automatic.
At Device default bitrate, Starfin tries the original on-demand file even if Jellyfin reports
that Direct Play is unsupported, whether or not a transcoding URL is available.
With an explicit bitrate limit, Starfin follows Jellyfin's Direct Play decision
so compatible files can still play directly. Clearing the limit restores the
override. Live TV still follows Jellyfin's decision. Explicit transcoding, mandatory
subtitle burn-in, incompatible multichannel AAC and non-default audio
selection still take precedence.

The original file can play without audio or the requested subtitles.
Missing tracks alone do not trigger recovery.
On a playback failure Starfin uses the Automatic recovery sequence, retrying
the same mode once, then requesting transcoding with remux allowed and
finally with remux disabled. These fallbacks require server support.

## Force Transcode With Remux Allowed

Force Transcode (Allow Remux) sends:

```text
EnableDirectPlay=false
EnableDirectStream=true
EnableTranscoding=true
AllowVideoStreamCopy=true
AllowAudioStreamCopy=true
```

Jellyfin must not Direct Play the original file. It may repackage compatible
streams into HLS without encoding them and may transcode individual
incompatible streams.

For example, Jellyfin may copy compatible HEVC video while converting
multichannel AAC audio to stereo AAC:

```text
-codec:v:0 copy
-codec:a:0 libfdk_aac -ac 2
```

This is the expected result for this mode.

## Force Transcode With Remux Disabled

Force Transcode (Remux Disabled) sends:

```text
EnableDirectPlay=false
EnableDirectStream=false
EnableTranscoding=true
AllowVideoStreamCopy=false
AllowAudioStreamCopy=true
```

Disabling Direct Stream alone is not sufficient to force video encoding.
Jellyfin can copy a compatible video stream inside an HLS transcoding job.
`AllowVideoStreamCopy=false` is therefore required on the PlaybackInfo request
to prevent `-codec:v:0 copy`.

Audio stream copying remains allowed because this option specifically requires
Jellyfin to rebuild the video stream. Jellyfin may still encode audio when the
source audio is incompatible with the Roku device profile.

## HEVC Video With Multichannel AAC

An HEVC SDR video may be compatible with Roku while its AAC 5.1 audio is not.
Automatic playback can therefore produce a partial transcode that copies the
HEVC video while converting the audio:

```text
-codec:v:0 copy
-codec:a:0 libfdk_aac -ac 2
```

Although the video codec is device-compatible, converting the audio prevents
whole-file Direct Play. Jellyfin rebuilds the output as HLS while retaining the
original video packets, timestamps, and keyframe layout. Timestamp or segment
handling on this copied-video path can cause seeking errors or repeated frames.

Automatic (Remux Disabled) still allows Direct Play when the complete file is
compatible. When fallback is necessary, `AllowVideoStreamCopy=false` makes
Jellyfin encode the video and generate a new video timeline and keyframe
structure. The incompatible AAC 5.1 audio is converted normally; compatible
audio would remain eligible for copying.

## Verifying Jellyfin Behavior

Inspect the Jellyfin transcoding URL and FFmpeg command after starting
playback.

### Allow Remux

A copied video stream confirms that remuxing was allowed:

```text
allowVideoStreamCopy=true
-codec:v:0 copy
Stream #0:0 -> #0:0 (copy)
```

Audio may be copied or encoded independently.

### Remux Disabled

For either Remux Disabled mode, a transcoding URL should contain:

```text
allowVideoStreamCopy=false
```

The FFmpeg command should use a video encoder such as:

```text
-codec:v:0 libx264
```

Hardware-accelerated Jellyfin installations may use an encoder such as
`h264_qsv`, `h264_nvenc`, or `h264_vaapi` instead. The important result is that
the command does not contain:

```text
-codec:v:0 copy
```

If the log still reports video stream copy, Remux Disabled was not applied
successfully.

## Playback-Issue Testing Order

For playback stalls, broken seeking, timing errors, repeated scenes, or
incorrect playback starts, test the options in this order:

1. **Automatic (Remux Disabled)** to retain Direct Play for wholly compatible
   files while encoding video whenever fallback is required.
2. **Force Transcode (Remux Disabled)** to require video encoding even when the
   original file could Direct Play.
3. **Force Transcode (Allow Remux)** to determine whether repackaging alone is
   sufficient.
4. **Automatic** as the normal baseline that permits every playback method.

If Remux Disabled works but Allow Remux does not, the source video stream or
its timestamp or keyframe structure is more likely to be involved than the
container alone.

Series-page Play and Resume requests include episode `People`, as does the series
playback queue. The player uses those episode details for Cast availability and
content, including queued advancement; no additional playback-time request or
series-cast fallback is required. Episodes without usable people keep Cast hidden.

The unfocused-fill experiment is isolated to compact `PlayerToolbarButton`
rendering. Removing that override restores the previous playback backgrounds.

## Playback session maximum video bitrate

Media Options provides a Video bitrate category beside Video, with a
Maximum video bitrate card offering Device default, 2 Mbps, 4 Mbps, 6 Mbps,
and 8 Mbps. The help text is "Lower this if playback buffers. Audio uses
additional bandwidth." This is a video ceiling, not a network speed measurement
or automatic adaptive quality setting.

`maxVideoBitrate` is carried in the media selection and playback request in bits
per second. Missing, zero and unsupported values mean Device default. The limit
survives track changes, movie version switches, recovery and queue transitions.
Choosing Device default clears the limit for the rest of the session. Extras
and trailers do not inherit it.

A selected limit adds a required VideoBitrate condition to the common video
codec profile. It combines with the existing codec-specific conditions, so it
can only lower the effective ceiling. This influences both direct-play
eligibility and transcoded output, including codecs without their own bitrate
constraint. Audio and combined-stream ceilings remain unchanged. Initial,
automatic-subtitle followup, and recovery negotiations use the same limit.

The dialog stages the limit with all other choices. Back applies one combined
restart when it changes, using the captured position or selected chapter and
the existing resume/focus behavior. Returning to the opening choice produces
no change. Playback mode remains independent: Automatic can still direct-play
a compatible source within the limit.

Coverage includes all offered limits, default/invalid normalization, required
source bitrate boundaries, followup negotiation, staged dialog changes, combined
restart and chapter position, recovery, movie version drafts, page restoration,
queue continuation and reset on a new session. Builds, device playback, and UI verification remain
subject to the development-cycle gate. Runtime acceptance should compare the
same source at Device default and 4 Mbps, inspect the actual FFmpeg video target,
and exercise long-pause/resume, recovery, and concurrent stream changes.
