# Starbase Discovery

StarbaseController owns plugin availability for the current authenticated
connection. MainScene calls `discover` after login, account switching or
saved-session restoration and calls `reset` on logout, app reset or routing
to login. Home loads independently. Opening a feature or returning from
playback does not trigger discovery.

## Request lifetime

StarbaseDiscoveryTask makes one authenticated GET to `/Starbase/Info` under
the configured Jellyfin base path. The HTTP timeout is three seconds. A
15-second controller watchdog releases an unresponsive task. Reset stops
the timer, detaches the task, drops session credentials and publishes empty
capabilities. The controller checks task identity and request generation
before accepting a response. It releases the task before notifying consumers.

A valid response publishes the server's capabilities. An authenticated 401
follows the existing session expiry flow. MainScene ignores expiry events from
an earlier authentication generation.

All other failures, including 403, 404, timeouts and malformed responses,
leave Starbase unavailable. The controller logs the reason and disables both
modules without showing a dialog or signing the viewer out. Discovery results
are never persisted or retried during the connection.

## Capability consumers

The controller publishes `capabilities` with an installation flag, trimmed
version and known modules. It contains no server address, user ID or token.
Missing or malformed optional values default to false or an empty string.
Unknown modules are ignored.

- [DVD](dvd-menu-demo.md) uses `modules.dvd.hasContent` for the Home card and
  library entry, `libraryImageTag` for artwork and `videoFiltersAvailable` for
  library filters. MainScene supplies Home's existing session-bound presentation.
- [Enhanced Collections](enhanced-collections.md) uses
  `modules.enhancedCollections.hasContent` on picker entry and when discovery
  finishes while the picker is open. The picker owns template requests.
- System Information displays the installed version when opening, including when neither
  module has content.

The controller and task specs live under `tests/rooibos/specs/features/starbase`.
MainScene specs cover distribution to Home, Collections and System Information.
