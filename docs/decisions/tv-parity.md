# TV parity (Samsung Tizen and Vega OS beside Android)

Melvin, 2026-11-27: "can you make the vega and the tizen apps feature complete with the android app please", and "can you make a note of these differences please". The summary table lives in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27). This file holds the longer notes for playlist kinds and platform quirks that don't fit a table cell.

## Media servers (Plex, Jellyfin, Emby) — Melvin 2026-12-02

Android TV already treats a home media server as a playlist ([onboarding](onboarding.md) › Media servers). Samsung and Vega now do the same:

- **Welcome / Add playlist**: a **Media server** chip beside Xtream and Playlist link opens Plex, Jellyfin or Emby; fields match Android (server address; Jellyfin/Emby username + password via `AuthenticateByName`; Plex X-Plex-Token). Sign-in is checked before the playlist is saved. Phone handoff and the Tuned account backup accept `plex:` / `jellyfin:` / `emby:` markers instead of skipping them.
- **Shared client**: `@tuned/shared/mediaserver` holds markers, deferred `plex://` / `jellyfin://` / `emby://` links, auth, Live TV / library listing, episodes, the server's guide, and stream resolution. Each app's screens stay their own.
- **Live TV first**, then films and show stand-ins (`plex-show:` / `jellyfin-show:` / `emby-show:`), resolved when a show opens. Streams are resolved at play time so the token stays in sealed login storage. One connection still holds.
- **Guide**: when no separate XMLTV link is given, the server's Live TV guide API fills the grid (same idea as Android). An optional guide link on the form still works on Tizen (XMLTV download); Vega uses the server API for media servers (a typed XMLTV link on a media login is kept for later — the stick's link-guide path is still M3U-login shaped).

### LAN reachability and platform quirks

A home server is usually at a private address (`http://192.168.x.x`). The TV must be on the same network, as Android TV must.

| Platform          | Cleartext HTTP                                                                                                                                                                                               | TLS / certificates                             | CORS / other                                                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Android TV**    | Allowed for user-typed servers (`usesCleartextTraffic`)                                                                                                                                                      | System trust store                             | No CORS (OkHttp)                                                                                                                                                                                                   |
| **Samsung Tizen** | Privilege `http://tizen.org/privilege/internet`; cleartext to LAN hosts works on Tizen 5.5+ for a signed app with network access. Self-signed HTTPS often fails unless the person installs the CA on the TV. | TV's trust store                               | Browser `fetch` from the app origin; same-origin rules don't block LAN IPs the way a public website would, but a server that answers only with CORS headers for browsers is fine — Tuned isn't a third-party site. |
| **Vega OS**       | XHR from the React Native app reaches LAN HTTP the same way Android does.                                                                                                                                    | Stick trust store; self-signed HTTPS may fail. | No browser CORS.                                                                                                                                                                                                   |

Documented honestly: neither TV app can invent a tunnel to a server that isn't reachable on the TV's network. Signing in with a phone that can see the server does **not** relay streams (no relaying, [web](web.md)); the TV still talks to the server itself.

## Other playlist kinds still apart from Android

- **Local M3U file import**: Android copies a picked file into the app. Tizen/Vega have no file picker path yet (separate work).
- **MAC / Stalker portals**: Android signs in as a MAG box. Still out on both TVs (separate work); phone handoff continues to skip `stalker:` markers.
