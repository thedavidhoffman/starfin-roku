# Automatic subtitles

Starfin follows Jellyfin's DefaultSubtitleStreamIndex when the viewer has not
chosen a track. Jellyfin owns language/mode rules and remembered selections.
Current user → Subtitles can edit Jellyfin's account mode and language through
saving pending choices when Settings closes; see [account subtitle settings](account-subtitle-settings.md).
The local per-account subtitle burn-in preference is independent. Starfin does not
report subtitle indices for per-title persistence.

## Code ownership

The playback rules live in `features/subtitles/helpers/`. SubtitleSelection owns intent, stream choices,
and source-index validation. SubtitleBurnIn supplies burn-in policy, SubtitleProfiles
supplies Roku device capabilities, and SubtitlePlayback builds external track descriptors.
The task negotiates audio, subtitles, and the media source together.

On-demand and Live TV each bind a SubtitlePlaybackController to their own Video
node. It prepares content and applies a pending selection when Roku publishes
available tracks or playback enters Playing. A restart can reuse an already
published track list. Once applied, the selection is consumed so later state
changes leave the viewer's choice intact. Teardown restores the prior caption
mode. VideoPlayer checks local switching
eligibility alongside other pending media options before committing any change.
A restart commits the newly negotiated selection when its response is accepted.

## Selection and delivery

External subtitle tracks require a nonnegative Jellyfin stream index. An unindexed
stream is omitted from the Roku track list, so explicit Off stays off even when
that stream has a delivery URL. Both players select a Roku track by its complete
delivery URL, including the query and fragment, and retain any Roku prefix when
assigning the track name.

Playback requests retain subtitleStreamIndex as user intent: absent or -2 is
automatic, -1 is explicit Off, and a nonnegative index is a manual track.
resolvedSubtitleStreamIndex records the accepted track for same-title restarts
and recovery, independently of intent. VideoPlayer owns this accepted state.
Audio changes clear the resolved value; automatic intent asks Jellyfin again.
New-title queue requests carry neither index, so each title gets its own default.
Movie and episode detail pages retain manual intent when playback closes.

VideoPlaybackInfoTask omits SubtitleStreamIndex for unresolved automatic requests.
It validates the selected source's DefaultSubtitleStreamIndex against subtitle
streams; missing, negative, or unavailable indices mean Off. A selected subtitle
triggers a follow-up PlaybackInfo request with the resolved index and existing
delivery policy. The task reuses the returned media source and opened
LiveStreamId, disabling AutoOpenLiveStream when a live stream is already open.
The follow-up preserves explicit or previously resolved audio. For new automatic
audio, it uses the returned DefaultAudioStreamIndex when it identifies an audio
track, falling back to the file default otherwise. When audio and subtitles both
need delivery negotiation, they share one follow-up request.
Only the accepted result is published, including its URL, session and stream
metadata. Each follow-up verifies the requested tracks, including a manually
chosen subtitle carried through an audio follow-up. If the preferred automatic
audio is unplayable and file-default audio can Direct Play, Starfin negotiates
any newly discovered subtitle with the fallback audio. A source change or
missing requested track fails resolution.
On negotiation failure, the task attempts to close a live stream acquired during
discovery before publishing the error. Caller-owned streams remain open. Cleanup
has a five-second timeout; cleanup failure is logged and preserves the original
playback error. This does not add cancellation cleanup for a forcibly stopped task.
Audio transcode and explicit-selection logging falls back to a general message
when stream metadata is absent, without changing playback negotiation.
Request identity prevents obsolete responses from being accepted by VideoPlayer.
No local language/mode rules or playback-time user-configuration refresh are needed.

## Media options

Detail pages always offer Jellyfin Account Default when subtitle tracks exist,
including after manual Off or track choices, so viewers can return to automatic.
Media-options context receives subtitle intent and optional resolved selection
separately. The active player shows
the actual track or Off, but opening/closing options without edits keeps automatic
intent. Choosing the currently displayed automatic track explicitly makes it
manual. Pauses, seeks, video-mode changes, and recovery preserve the accepted
track; each new title resolves independently through either queue advancement or
MainScene's normal launch/Up Next/deep-link route.

## Verification

External subtitle startup decides whether to disable captions from the resolved
playback response before assigning Video content. Track availability may notify
synchronously during assignment or later; a successful selection consumes the
pending URL without startup turning captions off again. An unmatched notification
retains the pending URL until the requested track becomes available.

Task tests cover both requests, burn-in modes, live identity reuse, invalid
server defaults, explicit selections, and failed or inconsistent follow-ups.
Player/detail/menu tests cover intent, audio changes, recovery, stale responses,
new-title resets, and unchanged versus explicit menu selections. Real-device
verification includes Rooibos and focused media-options/playback automation.
