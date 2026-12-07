# Live TV Guide

The focused program preview shows the synopsis when Jellyfin provides one. The
guide sends `Genres,Overview` in the `Fields` property of `POST /LiveTv/Programs`
to request descriptions alongside genre metadata. When a listing has no synopsis,
the description stays empty.

The channel column uses the channel's Jellyfin primary image as its logo when
available. Roku's TimeGrid falls back to the channel number and name when the
logo is missing or fails to load. The same image is available as a fallback for
the program preview.
