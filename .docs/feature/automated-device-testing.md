# Automated Device Testing

Starfin uses Roku Test Automation (RTA) for off-device end-to-end smoke tests.
Rooibos remains responsible for unit and SceneGraph component coverage; RTA
validates the deployed application through real Roku launch, ECP, and scene
inspection behavior.

## Release 2.2.1 audiobook coverage exception

The user approved deferring the two pending Home audiobook lifecycle cases on
October 31, 2026: interrupted-position persistence/resume and completed-item
removal from Continue Listening. They remain explicitly skipped until a seekable
AudioBook fixture is available. Rooibos coverage remains enabled.

Release archive validation permits only these exact pending titles in the
resolution-qualified Home lifecycle suite for version 2.2.1. It reconciles
individual test records with aggregate counts, requires passing executed tests,
and rejects other pending, skipped/unexecuted, failed, or unexpected results.
Original report totals remain unchanged; verification.json lists acceptedPending
titles separately. The exception does not apply to later versions. See the
[readiness procedure](../release-readiness-review.md) for the approved scope.

## Public report credential redaction

Public release HTML and JSON redact whole-token configured password matches as
`[credential_redacted]` before the final credential scan. This includes accidental
matches in embedded test-source prose. Report schema keys and longer unrelated
words retain their existing scanner exemptions. Private reports and test results
remain unchanged; public archives still fail if the final sensitive-data scan fails.
Login, discovery, and TMDB-key screenshots also mask the upper-right mobile-keyboard
QR-code area, including faded banners, because Roku's link can carry an identifier.
The searching-state dialog and empty server field remain visible.

## Rooibos HTTP fixture

`npm test -- --host <roku-host> --password "<developer-password>"` starts a local
HTTP fixture for the trickplay download test. The Roku must be able to reach the
runner computer on the assigned port. The test checks the request received by
the server, using a generated dummy token and a unique tile URL.

Fixture configuration is packaged only in test builds. The runner closes the
server on exit and writes captured test requests under `build/rooibos-fixtures/`.

Rooibos discovers test files from the filesystem, including Git-ignored files.
Keep parked feature tests outside `tests/rooibos/specs/` when their production
dependencies are absent. The `Logs` component suites are explicitly unignored
so the normal test command and a fresh checkout include the same coverage.

## Build boundary

`bsconfig-automation.json` packages the production application together with
RTA's OnDeviceComponent and enables `enableRta`. The production and Rooibos
builds disable that constant and do not package the RTA device files. Automation
builds are written to `build/automation/` and
`out/starfin-roku-automation.zip` without changing the release build number.

## Local configuration

Copy `tests/automation/.env.automation.example` to
`tests/automation/.env.automation` and
enter the host and developer password for one Roku development device, plus the
Jellyfin server, test-account credentials, and Search expectations used by the
authenticated smoke tests. All values are required. Search expectations are a
JSON array of cases containing a query and optional `moviesAndSeries`, `episodes`,
and `people` title arrays. Every case must configure at least one expected title.
The local environment file is ignored by Git and its values must not be printed,
committed, or included in reports.

Direct test-side Jellyfin requests use the MediaBrowser `Authorization` header
through `support/jellyfin-auth.mjs`. The configured server rejects the legacy
`X-Emby-Token` header even for a valid session; a 401 from that test-only request
does not establish an application authentication defect.

Run the harness with:

```sh
npm run automation:test
```

During development, a focused test can be selected by title without running the
complete suite, for example `npm run automation:test -- --grep "TV series library"`.
For staged evidence collection, `--bail` stops execution after the first failure.
Retain each attempt's report and screenshots, then use `--grep` to select the
failed and remaining cases after repairing a test defect. `--grep-file <path>`
accepts the same title pattern
from a file when the remaining-case list is too long for a convenient command.
Use either `--grep` or `--grep-file`, not both. A staged result must identify its
selection, the attempts it combines, and any unexecuted or pending cases; it is not
a single uninterrupted full-suite pass.
Release-report mode rejects focused runs and always executes every test.

Playback-stop checks inspect the episode page's incoming `playbackProgressChange`
handoff. Its outgoing `playbackProgressChanged` event can legitimately be cleared
when refreshed metadata marks the episode watched, so that event is not durable
evidence that progress was delivered to the page.

Remote-key tests locate configured items using batches of up to 100 ID reads.
They rescan current content on each attempt, including same-count replacements,
and request another page from the loaded end when the item is not yet present.
This keeps large-library setup within the existing timeout without changing the
navigation or playback assertions.

This normal command produces the complete private report and does not redact or
package it. For release-readiness evidence, run:

```sh
npm run automation:test:release
```

Release mode runs the same complete suite, requires every registered test to
pass with no pending, skipped, or unexpected results, and then creates a
credential-safe ZIP. It preserves the private report while masking the server
field in copied Login screenshots. Discovery screenshots use explicit layouts:
the selected server field, the complete moving results viewport (including the
Login field visible behind it), or the native manual-entry keyboard field.
The initial `discovery-searching` checkpoint has an empty server field and no
results, so it remains unmasked; verify that state when reviewing the archive.
Masks scale to 1080p and 720p and round outward to cover edge pixels. An unknown
discovery checkpoint or failure screenshot stops archive generation until its
layout is classified; it cannot silently bypass redaction. Private originals
remain unchanged. Public HTML and JSON (including nested discovery metadata)
replace every non-exempt IPv4 address with `[ip_redacted]`, regardless of whether
it matches a configured host. Only the exact `127.0.0.1` is exempt. The public
copy excludes logs and is scanned
for the configured Jellyfin server, Roku host, Roku developer password, and
Jellyfin password. Fixed loopback and synthetic test values are not secrets.

The runner builds and sideloads the automation package before executing Mocha.
Before any test runs, the suite launches channel `dev`, connects to the
automation-only RTA component, deletes every registry section, verifies no
Starfin-owned section remains, and relaunches the channel. RTA may recreate its
own `rokuTestAutomation` runtime section during this verification. The reset intentionally removes
saved Starfin servers, accounts, tokens, preferences, and navigation state from
the sideloaded development channel so every automation run starts deterministically.
If the running channel rewrites account or global sections during deletion, the
harness retries those specific Starfin sections with a bounded three-attempt
delete-and-verify loop before failing startup.

The authenticated smoke test waits for the empty Login screen and captures
evidence. In one ordered flow, it submits the empty form, attempts authentication
against the intentionally unreachable loopback endpoint `127.0.0.1:1`, then checks the
missing-username validation against the configured server. It submits an empty
password and a deliberately incorrect password for the password-protected test
account to verify the reachable server's rejected-credentials response. Each failed attempt verifies the rendered Login status,
confirms Login remains visible and Home remains hidden, and captures screenshot
evidence. The unreachable-server assertion includes the submitted IP and port while
allowing the reported connection duration to vary.

The test then populates the public server, username, and password fields from
`.env.automation`, captures the populated form with the password masked, selects
Sign In, waits with bounded polling for Home, and captures final Home evidence.
Home readiness uses the page's `ready` signal, which covers enabled core requests
and library-dependent Latest Media requests; completed task nodes are detached.
It also requires the loading spinner to clear, at least one shelf to render,
no shared status error to remain,
and the rendered shelf/item fingerprint to stay unchanged for a two-second quiet
window. A short rendering-settle delay follows those
conditions before capture. Secrets are not added to report metadata, though screenshots can show
the configured server and username.

Playback cleanup returns through the TV detail stack one page at a time. After
each Back press, automation waits for the dynamic page count to decrease or for
Home to become visible before sending another key, preventing delayed close
transitions from turning an extra Back press into an application exit.

The Search automation spec opens the production Search page and runs every case
from `SEARCH_CASES`. It waits for the real Jellyfin requests and rendered
rows to stabilize, then checks that each configured title appears exactly in its
expected Movies & TV Shows, Episodes, or People section. Additional results and
their ordering are intentionally ignored so unrelated library changes do not
make the assertions brittle. Tests, screenshots, and metadata use case numbers
instead of configured queries or titles.

The movie-library automation specs select the configured library from Home's
My Media row. Letter-grid cases verify every paged result for each configured
letter. Sorting cases use the production Browse dialog and sort-order control,
load the complete grid, and verify ascending and descending Title and Release
Date order. Release Date assertions fall back from `PremiereDate` to
`ProductionYear` and use `SortName` in the requested direction to resolve equal
dates.

The TV-series smoke test selects the `TV_LIBRARY` library from Home's My
Media row, finds the first series whose title starts with the configured
`TVSERIES_SMOKE_TEST.seriesName`, and opens its series page. It verifies that
every configured season is represented by a rendered season card with the
expected season number, production year, and episode count. The same JSON object
provides a `season1` episode array with `number`, `title`, and ISO `date`
values. After validating the series page, the test opens Season 1 and verifies
every configured episode against the rendered episode list.

The TV episode playback spec independently navigates to the configured
`testEpisode`. Its smoke case verifies state, duration, and advancing position at
5, 10, 15, and 20 seconds before confirming clean stop and restoration. Separate
cases verify pause holds position before resume advances it, and that Next then
Previous move from the configured episode to its adjacent successor and back.
Playback screenshots are not captured because Roku's hardware video plane is
not reliably available to the screenshot API. State checkpoints remain attached
to the report as structured metadata, and every playback case uses failure-safe
cleanup.

The external subtitle playback test uses the Jellyfin library copy of
`The Super Mario Galaxy Movie` with embedded English and Canadian French tracks.
It sets Prefer external subtitles, launches the movie by deep link, and uses the
playback toolbar to switch English → Canadian French → Off. It checks the native
Video node's selected track URL and caption mode, then restores the account's
burn-in preference and the movie's watch history. Run this workflow with
`npm run automation:test -- --grep "Starfin external subtitle playback"`.

Release Date browsing preserves normal server-backed pagination by requesting
`PremiereDate,ProductionYear,SortName` from Jellyfin. The additional fields give
the API a production-year fallback and deterministic title tie-breaker without
loading and sorting the complete library on the Roku.

The library-settings automation spec opens the production Settings overlay and
checks all eight valid presentation-and-column layouts against all eight library
rows. Each layout is selected through the real matrix controls, captured as
screenshot evidence, and saved by closing the dialog. The test then performs a
targeted registry read of only the eight account-scoped library layout keys and
verifies their compound values. Registry sections, tokens, and unrelated account
values are not added to the report. A separate display spec changes each movie
and TV presentation-and-column combination, closes Settings, verifies the live
grid and card layout, and captures both the setting and rendered library. Both
specs restore movie and TV layouts to `poster;6` before later suites run.

Separate automation specs cover every selectable value in Media Shell, Playback,
TV, Screensaver, General, Video, and Subtitles. They operate the production
controls and dialog save lifecycle, then read only the affected account-scoped or
global registry key. The Jellyfin account-subtitle spec uses the real System-menu
route and verifies mode/language updates against `/Users/Me`, preservation of
unrelated configuration, saving pending choices only on Settings close, picker cancellation,
and Back closing without confirmation. Burn-in persistence is account-scoped.
Its teardown restores and verifies the account's original subtitle preferences;
tokens and account configuration are not included in screenshot reports.
A separate account-badge display spec verifies that closing
Settings updates the authenticated header for both On and Off. General includes
the real TMDB API-key keyboard flow using a
synthetic value. Opening Roku's keyboard can display an OS-owned mobile-keyboard
QR banner that outlives the dialog, so keyboard tests exit and relaunch Starfin in
a `finally` block before later screenshots are captured. Advanced verifies that
Reset Starfin can be opened and aborted without changing stored settings or
authentication; automation does not confirm the destructive erase action.

After any settings spec runs, suite teardown restores all eighteen settings to
their canonical defaults and verifies the account and global registry values.
This cleanup preserves authentication, saved accounts, and unrelated registry
data. Teardown first relaunches Starfin to an authenticated Home surface so a
final playback or deep-link case cannot block restoration. It then exits the
development channel through Roku Home even when restoration fails, preventing
automated playback from remaining active after the suite.

## Evidence reports

For release evidence at both supported UI sizes, run:

```sh
npm run automation:test:release:resolutions
```

The coordinator prompts the operator to select the Roku's actual 1080p mode,
verifies it through device info, runs and packages the complete suite, and then
repeats for actual 720p mode. It prompts for and verifies restoration to 1080p
even after a failure. It never navigates Roku OS Settings automatically. Each report suite
heading includes the verified resolution, such as `(1080p)`; individual test
titles are unchanged. A mismatch between requested and device-reported
resolution stops the run before tests execute.

Each run creates a timestamped directory under `out/automation-results/` with a
Mochawesome `report.html`, report JSON, and a `screenshots/` directory. Report
entries contain relative links to checkpoint images. The report header includes
an Expand All/Collapse All control before the test summary so every suite and
test can be opened for a continuous evidence review without changing screenshot
presentation. A failed test writes its error immediately to the private log and
attempts an additional screenshot, so stopping a run preserves the original
failure. Screenshot failure does not replace the original test error.
Screenshot evidence comes from the ECP client's capture API and is converted to
PNG with Sharp. If capture or conversion fails, the device automation client's
screenshot is used as a fallback.

A successful release-mode run also creates a `public-report/` copy and a
versioned ZIP in the same timestamped directory. Resolution-specific runs append
`(1080p)` or `(720p)` to that directory name, and their archives add `1080p` or
`720p` before the run ID. The ZIP contains the HTML and JSON reports, the complete
`assets/` directory (scripts, styles, fonts, and licenses), screenshots, and a
non-sensitive `verification.json` with the
Starfin version, completion time, aggregate passing counts, verified resolution,
screenshot dimensions, Roku model, and Roku OS version. Only this ZIP is
suitable for attachment to a public release; the original report and logs remain
private. Extract the ZIP before opening `report.html`; the report's local assets
must remain alongside it.

Screenshots are supporting evidence rather than pixel-diff assertions. They may
not faithfully capture DRM video planes, animation smoothness, overscan, or HDMI
output. Treat result directories as private test artifacts because they may show
server names, account names, Quick Connect codes, configured Search terms, or
personal media titles and artwork.

## Playback settings, official segments, and series watched actions

New RTA coverage lives in settings-playback-navigation.spec.mjs,
playback-segments.spec.mjs, and tv-series-watched.spec.mjs. The settings cases
navigate paired cards and the interval picker with remote keys, verify both
selection and cancellation focus, and inspect description bounds and ellipses
with screenshots for both next-item descriptions.

The media fixture is the exact series **Aaahh!!! Real Monsters**, S1E1
**The Switching Hour**, with S1E2 available for continuation. Tests resolve IDs
and marker times from the authenticated Jellyfin server; IDs are not hard-coded.
Observed on 2026-10-17: Intro 0?43.777 seconds, Outro 1371.704?1414.336 seconds,
runtime 1414.336 seconds. Missing/ambiguous media, missing markers, an incomplete
episode snapshot, or an Outro no longer ending at runtime fails fixture setup
rather than silently skipping coverage. This episode has no post-credits content;
that scenario remains unit-covered pending another suitable media fixture.

The final-episode credits case uses **Aaahh!!! Real Monsters S4E26**, requiring an
official Outro with a measurable window ending at runtime and no later regular
series episode. It waits for the production queue's series-end response and
asserts that no successor is queued before testing Skip Credits. Fixture navigation
uses the selected episode's season and episode numbers. The existing full-series
snapshot and cleanup also restore S4E26's user data.

Manual credits RTA coverage includes S1E1 Skip Credits opening Up Next, S1E1
Play Next starting S1E2 without Up Next, and S4E26 Skip Credits closing playback
without Up Next under the immediate preference. The latter two cases are newly
added and await authorized execution; no device pass is claimed for them.

Playback cases exercise manual Intro/Outro actions, automatic Intro seeking,
automatic endpoint Outro completion under both next-item policies, and paused
Media Options changes inside each segment that resume and automatically skip. Remote selection performs the action
under test; direct Video seeks shorten setup. Paused-opening cases use the existing
PlaybackController request boundary to establish an unhandled segment and paused
startup, then use the real Media Options dialog to change video mode. They require
server transcoding. Up Next countdowns are stopped only after the page appears,
to prevent screenshots and assertions racing the countdown.

Manual credits cases wait for the playback clock to advance past the seek target
and sample the action across two seconds of active video playback. The Roku can
publish the seek position before buffering, when the player hides the action.

Whole-series cases test both watched directions with badges enabled and disabled,
including server episode state, season-card updates, focus, and reopening.
Two background-reconciliation cases preserve the watched-action or random-button
focus when a real aggregate task response changes the series state.
Each case establishes the opposite initial state independently. The shared fixture
snapshots the test account's episode, season, and series user data before mutation.
Cleanup stops playback, relaunches to prevent late progress writes, restores leaf
data before aggregate data through Jellyfin's per-item UserData API, and verifies
episode watched flags, resume ticks, and play counts. Settings selections are also
restored. Use the configured automation account; do not run concurrently with
manual playback or watched-state edits on that account. Forced termination can
prevent cleanup, so allow afterEach hooks to finish.

The full RTA suite passed 206 cases on 2026-10-17 before the accurate-seeking
change below. After that change, the 17 affected Media Options, movie-version,
segment-skipping, and episode-playback regression cases passed.

Stream-restart accuracy is covered by `media-options-position.spec.mjs`, with
auto-skip disabled and normal playback establishing paused positions near 10 and
40 seconds. The test selects Force Transcode (Remux Disabled) through Media
Options and checks the first playing sample from the new playback response;
it never waits for an incorrect early landing to play forward into tolerance.
Evidence records the request, PlayStart, seek mode, first position, and Roku's
actualStart when available. The landing window allows at most one second early
and three seconds late for whole-second positioning and observation delay.

On 2026-10-17 the new test reproduced PlayStart=10 landing at 6.04 with default
seeking. After enabling accurate seeking, the same case landed at 10.161 seconds;
the 40-second case landed at 40.045. This verifies the fix on the configured
development device and fixture, not an exact-seek guarantee for every Roku codec
and device combination.

## Startup account selection

The account-selection automation suite uses a local HTTP fixture with two server
base paths, synthetic credentials and controllable delayed/error responses. It
requires the Roku to reach the runner's selected LAN address, like the existing
Home-refresh fixture. It snapshots/restores Starfin registry sections per case,
including the active account and global startup preference. No real Jellyfin
users are created or modified. See [account selection](account-selection.md#automated-regression-workflows)
for scenarios and the test-only registry fault-injection design.

`waitForStartup` recognizes Login, ready Home, or the full-screen account picker.
`ensureAuthenticated` waits for one of those surfaces and uses additional-account
Login when the picker is present, so ordinary automation never selects an
arbitrary saved account from another server.
