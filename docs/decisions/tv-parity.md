# TV parity (Samsung Tizen and Vega OS beside Android TV)

Melvin, 2026-11-27: "can you make the vega and the tizen apps feature complete with the android app please", and "can you make a note of these differences please". The overview table lives in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27). This file records gaps that are hard on a given OS, and what the closest workable subset is (MAC portals, media servers, instant playlist switching, mini guide, start-on-last-channel, channel numbers / flip back, account backup, whole-show Favourites, filmography and episode artwork, watched marks and new-episode badges, guide programme search, list now/next, Recent channels, Favourites order, episode player controls, Trakt/Simkl history import, local M3U file import, background refresh, recording, live pause/rewind, trailers, OpenSubtitles, in-band audio / CC, caption style, subtitle timing, replay with captions and remembered tracks, live reconnect / backup copies, and DLNA cast sender; Melvin, 2026-12-02 / 2026-12-03).

## MAC portals (Stalker / Ministra) (2026-12-02)

Android already signs in to a MAC portal ([onboarding](onboarding.md)). Both TV apps now do too:

- **Shared client** in `@tuned/shared/stalker` (addresses, MAC, `stalker://` links) and `/stalker-portal` (handshake, profile, channels, library, `create_link`, portal guide), plain TypeScript with the app's `fetch` and a SHA-256 digester handed in (WebCrypto on Tizen, noble on Vega).
- **Welcome / Add playlist**: each app's typed-login form has a **MAC portal** kind beside Xtream, playlist link, media server, and local playlist file: portal address, MAC (any punctuation), optional guide link. Progress while contacting the portal; Try again on failure. Phone handoff and the account backup accept `playlistUrl: "stalker:"` instead of skipping those rows.
- **Live TV** first, then films and shows (as on Android). Channels are stored as `stalker://…` and resolved with `create_link` just before play, still under the one-connection rule. Portal API calls are not stream connections.
- **Guide**: the portal's `get_epg_info` fills the guide when no XMLTV link was given (Tizen writes it during refresh). An optional guide link still uses the shared XMLTV path. Catch-up from a Stalker portal is not offered (Android's live rewind for portal streams stays Android-only).
- **Shows**: stand-ins (`stalker-show:…`) open seasons from the portal when the person opens the show (Tizen via `loadEpisodes`; Vega loads the library after Live TV).

**Gaps vs Android (honest):** portal catch-up / live pause-and-rewind is not on either TV. Vega's Live-first loader keeps its own Stalker download path that calls the same shared portal client.

## Instant playlist switching (Melvin, 2026-12-02)

Melvin's rule: "Opening the app shows channels from the cache at once; nothing waits on the network." The same applies when switching to another saved playlist on a TV ([onboarding](onboarding.md#instant-switching-back), [speed](speed.md)).

**Android** (`PlaylistSession` + `PlaylistCache`): leaving a playlist copies its Room tables aside (newest 3 copies); opening one that has a copy restores it at once and refreshes in the background.

**Samsung (Tizen)**: IndexedDB already stores each playlist's items and guide under that playlist's id and generation. Switching used to clear only the in-memory maps, so the next paint could flash empty or the previous playlist until the read finished, and no refresh ran. Now `switchPlaylist` warms Live TV, Movies and Shows (and the guide) from IndexedDB for the target before bumping `libraryVersion`, then starts a background refresh with progress on Live TV and in Settings. A playlist never downloaded yet (`gen === 0`) still opens `FirstLoad`. A failed refresh leaves the on-device generation visible.

**Vega OS**: the stick previously kept only the open playlist's lineup and library, so Use always re-downloaded. Now each playlist keeps its own catalogue under its id (the first playlist's id `current` keeps the unscoped keys older sticks already had). Switching loads that catalogue at once, paints Live TV, and refreshes in the background with the existing progress UI; a miss still uses the first-download screen. The newest **3** catalogues are kept (`@tuned/shared/playlist-switch`, same count as Android's `PlaylistCache.KEEP`) because a Fire TV stick's storage is small; switching back to a pruned playlist downloads again. Removing a playlist drops its catalogue; signing out clears all.

Shared plan only: `playlistOpenPlan` / `copiesToKeep` in `@tuned/shared/playlist-switch`. Each app owns its storage.

## Account backup, settings sync and shared-catalogue fallback (2026-12-02)

Android TV runs a full Tuned-account backup round-trip (`CloudSyncRepository` / `CopyMerge` / `SettingFields`), uploads the live channel catalogue (`SharedChannels`), and fills Live TV from that copy when a first provider download fails (`AccountChannels`).

**Built on Tizen and Vega** (shared in `@tuned/shared`: `backup-sync`, `copy-merge`, `cloud-sync`, `settings-sync`, `account-channels`):

- **Full backup round-trip** for TV-supported data: pull and join the account backup, push local changes with If-Match retries. Playlists the port can open from the account (Xtream, M3U links, MAC portals and media servers) are merged; local **file** playlists stay off the backup and are **kept in place** on the remote when a phone sent them — they remain device-only, as on Android.
- **Settings sync** for keys that exist on TV: `hide_247`, `movie_sort`, `show_sort`, `live_grid` (Tizen `guideGrid` / Vega `liveGrid`), `channel_numbers` (Tizen and Vega Settings › Channel numbers; on by default), `tune_timeout_ms`. Phone-only settings in the backup are left alone. A setting changed during a sync run keeps the newer local choice.
- **Shared-catalogue fallback**: when the first playlist download fails (or the cold-start refresh has never succeeded), Live TV is filled from `GET /api/account/channels` when a copy exists, with feedback and a later provider retry. No second stream is opened.
- **Back up now** in Settings, with a spinner and how it ended (as Android's "Backing up…").

**Hard gaps / closest subset:**

| Android                                                                  | Tizen / Vega                                                                                                                              | Why                                                                                                                      |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Upload `SharedChannels` / `SharedCatalog` after every successful refresh | Read (fallback) is in; gzipped **upload** of the channel list is available on the account client but not yet wired after every TV refresh | Needs a reliable gzip encoder on each OS in the refresh path; reading the phone's copy is enough for cold-start fallback |
| Every `SettingFields` key                                                | Only TV-meaningful keys above                                                                                                             | Phone/PiP/captions/theme and device-only fields stay on their devices                                                    |
| Prefer account copy **before** the first provider URL on restore         | Prefer on **failure** of the first download (and still run a later refresh)                                                               | Same outcome when the provider is down; avoids blocking first paint when a local cache already exists                    |

Profiles, lists, favourites, history, Trakt/Simkl and follows already used the backup; this change adds the CopyMerge-style join, settings, catalogue fallback and Back up now. Instant multi-playlist switching is covered above.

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

## In-player mini guide and start on the last channel (2026-12-02)

Ported from Android TV's `MiniGuide` and Settings › Start on the last channel ([player](player.md), [tv](tv.md)).

| Behaviour                           | Android TV                                       | Samsung Tizen                                                    | Vega OS                                                                                                    |
| ----------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Open mini guide while live TV plays | Guide or Menu; Channels tool                     | Guide key (`458`); Channels in the top row                       | Menu key (Fire remotes have no Guide or Info); Channels when controls show                                 |
| Overlay                             | Category queue, logos, now from Room             | Current play list, logos, now from cached XMLTV                  | Visible category list, logos, now from session guide cache                                                 |
| OK / Back                           | OK tunes (one connection); Back dismisses        | Same                                                             | Same                                                                                                       |
| Start on last channel               | Setting off by default; waits for Who's watching | Same; `@tuned/shared/last-channel` keyed by playlist and profile | Same; migrates the older global `tuned:lastChannel` once into the keyed slot                               |
| Flip back (previous channel)        | Last-channel remote key / tool                   | Samsung `previousChannel` key (session `previous` on the player) | On-screen **Last channel** + `ChannelTrail`; optional `last_channel` remote names when the stick maps them |

**Hard gaps**

- **Fire / Vega remotes have no Guide key.** Menu opens the mini guide on live TV (same choice as Android's Fire TV build in [tv](tv.md#fire-tv)). Info still shows the controls only.
- **No picture-in-picture or mini player outside the overlay** on either TV port (ruled out or platform-limited; [scope](scope.md)).
- **Guide titles in the overlay never block on the network.** Samsung reads programmes already on the TV; Vega uses what the session has already fetched for the playing category. Empty "now" lines are fine until a later guide fill.

Persistence helpers live in `@tuned/shared/last-channel` (`LastChannels`, `ChannelTrail`, `resolveStartChannel`, `startsOnLastChannel`) so playlist and profile switches stay coherent and channel-numbers / previous-channel work does not fork a second store.

## Whole-show Favourites (Melvin, 2026-12-02)

Android favourites a whole show under `StableId.show(showKey)` (FNV-1a 64 of `show|` + the show's normalized name), not under an episode's or stand-in's stream id ([lists](lists.md)). Samsung and Vega write and read that same id through the Tuned account backup (`@tuned/shared/favourites` `showFavouriteId` / `showFavouritesOnTv`), so a show starred on the phone or Android TV appears on Shows › Favourites on both TVs, and a star on the TV reaches the phone.

- **Xtream and M3U both sync.** The id is only the normalized show name, so an M3U show and an Xtream show with the same name share one favourite across devices. There is no separate "M3U stays local-only" path for whole-show Favourites (an older note that M3U shows had no Android row to match applied to matching stream-level stand-in ids, not to `StableId.show`).
- **Your own lists still exclude shows**, as on Android.
- **Signed out / no profiles:** Favourites stay on the TV, as before.
- **Order favourites** reorders live channels only (as on Android); whole-show and movie favourites keep their places relative to that channel order when positions sync.

## Actor filmography and episode artwork (Melvin, 2026-12-02)

Android TV: cast on title pages → person route; filmography oldest first with playlist marking; show episode rows use TMDB 16:9 stills (`tmdb_seasons`, season on screen only). See [people](people.md) and [player](player.md) / [tv](tv.md) for the show page.

| Behaviour                                 | Android TV                     | Samsung (Tizen)                                                   | Vega                                                              |
| ----------------------------------------- | ------------------------------ | ----------------------------------------------------------------- | ----------------------------------------------------------------- |
| Cast OK → person page                     | Yes                            | Yes                                                               | Yes                                                               |
| Credits oldest first; talk/news left out  | Yes (`Filmography`)            | Yes (`@tuned/shared/tmdb` `orderCredits`)                         | Same shared helpers                                               |
| Playlist titles marked and openable       | Yes (Room FTS + match)         | Yes (in-memory search + `creditMatches`)                          | Yes                                                               |
| "In your playlist" chip                   | Yes                            | Yes                                                               | Yes                                                               |
| Person cache 30 days                      | Yes (`person\|id` in metadata) | Yes (`tmdb.person.*` store)                                       | Yes                                                               |
| Episode 16:9 still, season on screen only | Yes                            | Yes                                                               | Yes                                                               |
| Provider image under TMDB still           | Yes (`episode.logo`)           | Yes (`Item.logo`)                                                 | Yes when Xtream sends `movie_image` / cover; otherwise plain tile |
| Hidden countries / groups on filmography  | Yes                            | Visible-playlist filter (adult / 24/7); no per-country hide on TV | Same as Tizen                                                     |

**Hard gaps:** neither TV app has Android's full hidden-country filters on the person page (TV Settings hide adult and 24/7 only). Vega M3U deferred episodes rarely carry a provider still, so the plain tile is common until TMDB answers. Trailers stay as documented below (Vega WebView embed; Tizen opens the YouTube app) and do not block filmography or artwork.

## Whole-guide programme-title search (2026-12-02)

Android's Search everything has an **In the guide** section ([playlist](playlist.md) › Whole-guide search): titles on now or in the next 7 days, every typed word by its start, soonest first, up to 40, each on its best channel. A hit on now plays the channel; a later one opens that channel's guide.

**Built on both TV apps** (Melvin, 2026-11-27: feature complete with Android). Search uses `@tuned/shared/guide`'s `searchGuideProgrammes` over the guide already on the device — nothing waits on the network for the query. Matching is the same word-start rules as `@tuned/shared/search`. Results sit in an **In the guide** section under channels; on now plays through the one connection, a later hit opens Live TV as the guide grid focused on that programme (All channels), where the reminder bell and catch-up already are. Strings are in every TV language in the same pull request.

**Vega Xtream session warm (2026-12-03).** Android indexes the whole guide in Room; Tizen keeps it in IndexedDB. Vega still cannot hold a whole huge playlist's EPG on the stick, but Search no longer depends on scrolled grid rows alone: opening Search warms missing Xtream guides into the same session cache the grid uses (`get_simple_data_table`, two at once, progress on screen, Try again on failure), capped at **500** visible channels (`MAX_SEARCH_GUIDE_ROWS`), and short EPG already loaded for list rows is searched immediately while that warm runs. A link or media-server guide is still the one-session file. Each warmed channel keeps the grid's window (about two hours back, or catch-up depth, through **2 days** ahead — not Android's full 7-day index). Beyond 500 channels, or past that 2-day window, titles stay out until those rows are scrolled into the grid. Matching and navigation match Android; the hard ceilings are stick memory, not the OS.

## Recent channels

| Behaviour                                           | Android TV                                    | Samsung                                                               | Vega            |
| --------------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------- | --------------- |
| Live TV chip after Favourites / lists, newest first | Yes (`history`, `rememberChannel`)            | Yes (`@tuned/shared/recent`)                                          | Yes             |
| Per playlist / profile                              | Yes                                           | Yes                                                                   | Yes             |
| Kids / adult / hidden filters                       | Yes (query filters)                           | Yes (visible items only)                                              | Yes             |
| Cap                                                 | Unbounded (paged)                             | 200 kept                                                              | 200 kept        |
| Sync each zap to the account                        | No (local; history syncs with other progress) | No (local; merges live history rows with no duration from the backup) | Same as Samsung |

**Gap:** the TVs keep a hard cap of 200 recent live channels so a huge history never fills the stick; Android pages an unbounded `history` join. Merging from the account only picks up live rows that already have `durationMs === 0` in the backup (as Android writes them); a phone that never synced live history will not seed Recent on the TV.

## Order favourites

| Behaviour                                           | Android TV        | Samsung                                          | Vega  |
| --------------------------------------------------- | ----------------- | ------------------------------------------------ | ----- |
| Settings › Order favourites, up/down for the remote | Yes               | Yes                                              | Yes   |
| Favourites chip uses that order                     | Yes               | Yes                                              | Yes   |
| Channels only in the order screen                   | Yes               | Yes                                              | Yes   |
| Sync via account `position`                         | Yes (ProfileSync) | Yes (`favourite_order` in `@tuned/shared/lists`) | Yes   |
| Drag-and-drop                                       | Phone only        | Never (remote arrows only)                       | Never |

**Gap:** none material for the remote.

## Channel numbers and previous channel on Vega (2026-12-02)

**Decided** (from the TV parity audit): Vega matches Android TV's channel numbers and flip back ([TV](tv.md#channel-numbers-and-flip-back-2026-11-17-from-the-app-audit)).

- **Settings › Channel numbers** (on by default): numbers show beside Live TV rows and on the guide grid's channel column; the player banner shows the number when the setting is on.
- **Digit jump**: number keys (`num_0`…`num_9` from Kepler) gather up to five digits and jump 1.5 seconds after the last digit (`@tuned/shared/channel-dial`, matching Android's `RemoteKeys` / `ChannelDial`). The jump uses the filtered live list (kids, hide adult, hide 24/7), so a hidden channel can't be opened by number. Out of range flashes "No channel N". Digits still work when the setting is off; the setting only controls display.
- **Flip back**: session trail is `@tuned/shared/last-channel`'s `ChannelTrail` (same store as start-on-last-channel; not a second flip-back store). The player's **Last channel** button (when controls are up) and any remote event named `last_channel` / `previous_channel` / `channel_last` flip through the one connection.

### Remote / OS gaps on Vega sticks

- Many Fire TV / Vega stick remotes have **no number pad**. Digit jump works when Kepler delivers `num_*` (a remote with digits, or the browser preview's number keys). There is no on-screen number pad for channel entry (the PIN pad stays for profiles only).
- Many stick remotes also have **no dedicated last-channel key**. Flip back is always available as the on-screen **Last channel** control while live controls show; if the OS maps Android's `KEYCODE_LAST_CHANNEL` (229) into a Kepler event, those names above are handled too.

Samsung already had channel numbers and flip back; this change is Vega-only plus the shared dial helpers.

## Watched marks and new-episode badges

Melvin, 2026-12-02: port Android TV's watched marks and new-episode badges to Samsung Tizen and Vega OS so both match Android TV as closely as each OS allows.

### What Android does

- **Watched marks** ([playlist](playlist.md)): a film or episode counts as watched at **92%** of its length, or when marked by hand. Finished history rows stay in the database so posters and episode rows can show a check; Continue Watching drops a title only past **95%**. On a TV, Mark watched sits on the film page and Mark season watched on the show page (no long-press poster menu).
- **New episodes**: opening a show records its episode ids in `seen_episodes` for the profile. After a refresh adds more, the show's poster reads "12 episodes · 2 new", and those episodes say New until the show is opened again. A show never opened has nothing new. Seen rows sync with the account backup beside history and favourites ([profiles](profiles.md), [accounts](accounts.md)).

### What the TV apps do

Shared logic lives in `@tuned/shared/progress` (finished entries kept for the check; Continue Watching still filters unfinished) and `@tuned/shared/seen` (new-episode count and mark-opened), with `seenFromBackup` / a `seen` backup op in `@tuned/shared/lists`. Each app draws the check and New badge on its own posters and episode rows (not colour-only: a check mark and the word "New" / "Watched" for TalkBack).

| Behaviour                                 | Samsung (Tizen)                                                                              | Vega | Notes                                                                                            |
| ----------------------------------------- | -------------------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------ |
| Watched check on finished films           | Yes                                                                                          | Yes  | From local progress + account history merge                                                      |
| Watched check on finished episodes        | Yes                                                                                          | Yes  | Same                                                                                             |
| Mark watched / unwatched on the film page | Yes                                                                                          | Yes  | Explicit action; account sync failure is logged; local mark stays                                |
| Mark season watched on the show page      | Yes                                                                                          | Yes  | Per-episode toggle is visual only on the row (one focus target per row for the remote)           |
| New-episode count on show posters         | Yes when episode ids are already on the TV (M3U deferred list or a show opened this session) | Same | Xtream shows with no episodes loaded yet show no count until opened — same limit as lazy loading |
| New badge on episode rows after a refresh | Yes                                                                                          | Yes  | Cleared when the show is opened and those ids are recorded as seen                               |
| Per profile / per playlist                | Yes                                                                                          | Yes  | Same key pattern as Continue Watching                                                            |
| Sync through account history / seen       | Yes (history + seen ops on the backup)                                                       | Yes  | Trakt/Simkl history import marks finished progress rows on the TV too                            |

### Hard gaps (closest workable subset)

- **Unwatched sync**: Android deletes the history row. The TV writes a zero-length history entry with a newer `watchedAt` so other devices drop the watched check; there is no dedicated delete-history op on the website change API.
- **Xtream poster "N new" before first open**: neither TV holds every show's episode list until a show is opened, so the poster count appears once episodes are known (M3U deferred episodes, or after the first open).
- **Trakt/Simkl import**: now on both TVs via `@tuned/shared/history-import` into finished progress rows; badges still use Tuned progress and seen (import marks finished entries the same way).

## Episode queue, Skip intro and playback speed

| Behaviour                                               | Android TV                       | Samsung                                      | Vega                 |
| ------------------------------------------------------- | -------------------------------- | -------------------------------------------- | -------------------- |
| Sibling episode queue; Next episode in last 10% (≤90 s) | Yes (Media3 playlist)            | Yes (`@tuned/shared/episode-queue`)          | Yes                  |
| Auto-play next episode (Settings)                       | Yes                              | Yes                                          | Yes                  |
| Skip intro (Settings length + learned per show)         | Yes (`IntroSkip` / `IntroStore`) | Yes (`@tuned/shared/intro`)                  | Yes                  |
| VOD playback speed 0.25×–2×; not live                   | Yes (Media3)                     | Yes (UI); AVPlay may refuse fractional rates | Yes (`playbackRate`) |
| Learned intros sync with the Tuned account              | Yes (`IntroStore` in sync copy)  | Yes (`copy.intros` via backup-sync)          | Yes                  |

**Gap:** Samsung's AVPlay `setSpeed` is integer-oriented; fractional Android rates may not stick on a real TV (the harness uses full `playbackRate`). Learned intros use Android's showKey map (`startMs:endMs`) in `copy.intros` on both TVs.

## Live reconnect and backup copies

| Behaviour                                                        | Android TV                         | Samsung                        | Vega                         |
| ---------------------------------------------------------------- | ---------------------------------- | ------------------------------ | ---------------------------- |
| Retry dropped live (up to 5, growing pause; 1 if never pictured) | Yes (`PlayerActivity` / Backups)   | Yes (`@tuned/shared/failover`) | Yes                          |
| Backup copies of the same channel, ranked like auto-tune         | Yes (`Failover` / `ChannelCopies`) | Yes                            | Yes (quality from name only) |
| Settings › Reconnect automatically / Switch to a backup copy     | Yes                                | Yes                            | Yes                          |
| Real note while retrying / trying a copy                         | Yes                                | Yes                            | Yes                          |
| Reconnect when the network comes back                            | Yes (`ReconnectWhenOnline`)        | No                             | No                           |
| Auto-tune takes a drop while searching                           | Yes                                | Yes                            | Yes                          |

**Gap:** neither TV has ConnectivityManager, so there is no separate reconnect-when-online beyond the retry loop. Vega still has no picture height for ranking, so copy order uses the channel's name quality, as auto-tune already does.

## Now and next on the Live TV list (2026-12-02)

Android TV shows the programme on now under each channel row (with a progress bar) and Now / Next with descriptions in the side pane for the focused channel ([TV](tv.md)). The Samsung app keeps Now / Next in that side pane from the device guide. Vega has no side pane: both Now and Next sit under the channel name on each list row, from `get_short_epg` (Xtream) or the link's XMLTV for visible rows only ([Vega](vega.md)). Selection is shared (`@tuned/shared/guide` `nowNext`).

**Gap:** no progress bar on the Vega list row, no programme description beside the list, and no full Room-backed guide join like Android's `NOW_JOIN` (Vega never holds a whole Xtream guide on the stick).

## Trakt and Simkl history import (2026-12-02)

Android TV imports watched history from Trakt and Simkl into Room's history (finished rows = watched marks). Both TV apps now do the same from Settings once connected, through `@tuned/shared/history-import` into `@tuned/shared/progress` (finished entries kept as watched marks, same 92% rule as Android's badges work). Matching uses cleaned title and year, films and episodes only; live TV is never imported; nothing is sent back to the service. Named steps, a count and ETA while marking, then how many were marked or Try again.

Episode matching includes deferred M3U rows already on the device, and resolves Xtream / portal / media stand-ins with metadata-only loads (`get_series_info` and the like — never a stream). History episodes that still have no playlist row are kept pending (`import.pending.<playlist>`) and marked when the show's episodes later appear. Films match the full Movies catalogue. Titles with no show in the playlist at all are still counted as nothing matched for that part of the history (logged).

**Watched store:** import writes finished progress entries (and pushes history into the Tuned account backup when signed in) so badges and Continue watching stay coherent with Android's model. Poster/episode badge UI may land in a parallel change; the store is shared.

## Local M3U playlist file (2026-12-02)

Android and Fire OS: Welcome / Add playlist › **Playlist file** picks an `.m3u` / `.m3u8`, copies it into `files/playlists/`, refuses text that doesn't look like M3U (`#EXTM3U` or `#EXTINF`), refreshes from that copy, and never syncs file playlists to other devices ([onboarding](onboarding.md)).

**Samsung Tizen** (Chromium 69 web app): the same option on the manual sign-in form. The OS file picker is HTML `<input type="file">` (Samsung documents this for TV apps; USB and other storages the TV exposes appear there). Tuned reads the pick, validates it, and stores the text under a stable kv id so a later refresh never needs the USB path. Shared rules live in `@tuned/shared` (`fileLogin`, `looksLikeM3u`, `loadPlaylist` with `readLocal`).

**Vega OS** (React Native for Vega): Amazon's app sandbox only exposes `/pkg`, `/data`, `/tmp` and `/proc/self` — there is **no system document picker and no USB browse API** for third-party apps (`@amazon-devices/kepler-file-system`). The closest workable import is pasting the `.m3u` contents on the **Playlist file** tab; Tuned validates and stores a copy under `tuned:playlist-file:<id>`, and refresh re-reads that copy. Prefer a playlist **link** when the provider gives one; phone handoff still omits file playlists, as on Android.

MAC portals, media servers (Plex / Jellyfin / Emby) and local M3U file import all coexist on both TV apps.

## Audio and in-band CC track pickers (2026-12-02)

Android TV exposes Media3's Audio and CC buttons; they switch tracks on the same connection and grey out when there is no choice ([player](player.md)). The Samsung app does the same with AVPlay's track list ([tizen](tizen.md)).

Vega's player UI matches that shape: Timing (when captions are on) then Audio then CC in the top row (OpenSubtitles sits before Timing; playback speed after CC), cycling tracks on the open `VideoPlayer`, greying out when `audioTracks` has fewer than two entries or `textTracks` is empty, with Tuned drawing the in-band cues itself in the caption style (`KeplerCaptionsView` stays unused; see Captions below). Picks call `model.rememberTrack` / `model.restoreTracks` (from `@tuned/shared/playbackTracks`, same Android key shape) — not a second store — so remembered audio/CC land with caption styling, timing and replay.

**Hard player limit:** Amazon's W3C media player in **URL mode** (Xtream `.ts` live links and flat MP4/MKV; [vega](vega.md)) does not populate `audioTracks` / `textTracks` on the JS side (Amazon Developer Community, 2026-07-21). Embedded MKV text pads are not linked in that pipeline either. So on today's sticks the pickers stay greyed for URL-mode streams. **Adaptive HLS** (2026-12-03): `.m3u8` plays through Amazon's MSE path + `hls.js` (`platform/mseHls.ts`), gated so URL mode stays the default; MSE may list audio/CC tracks for those streams. Out-of-band OpenSubtitles SRT is drawn as Tuned's own overlay instead.

## Live pause and rewind

| Behaviour                                                         | Android TV                           | Samsung                                                               | Vega                                                              |
| ----------------------------------------------------------------- | ------------------------------------ | --------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Local LiveBuffer (tee the playing stream into on-device segments) | Yes (`LiveBuffer` / `LiveTimeshift`) | No — AVPlay is opaque; no local segmenter server                      | No — URL-mode VideoPlayer is opaque; no local segmenter           |
| Pause freezes the live picture on the same connection             | Yes                                  | Yes (`avplay.pause()`)                                                | Yes (`VideoPlayer.pause()`)                                       |
| Rewind / Go live (Premium)                                        | Yes, from the local buffer           | Only inside provider DVR (`GET_LIVE_DURATION`) on the same connection | Only when `seekable` reports a window (rare for continuous `.ts`) |
| Catch-up from the guide for past programmes                       | Yes                                  | Yes                                                                   | Yes                                                               |

**Gap (hard OS limit):** Android copies the bytes of the stream it plays. Tizen and Vega cannot intercept those bytes, and neither port runs Tuned's local HTTP segmenter. Closest subset: pause freeze always; Premium seek/Go live only when the provider already keeps past segments on that same connection; guide catch-up for archived programmes. See [player](player.md), [tizen](tizen.md), [vega](vega.md).

## Instant and scheduled recording

| Behaviour                                   | Android TV          | Samsung                                                                            | Vega                                                                                                          |
| ------------------------------------------- | ------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Instant record of the live stream (MPEG-TS) | Yes (Media3 tee)    | Partial (`@tuned/shared/recording`); takes the one connection (picture stops)      | Same as Samsung                                                                                               |
| Scheduled recording while the app is open   | Yes                 | Yes                                                                                | Yes                                                                                                           |
| Unattended / while hidden                   | Yes (OS scheduling) | Alarm relaunch into the foreground only; no capture while the web app stays hidden | Optional short headless chunks (~5 min) when a Task Manager module is wired; continuous unattended is Partial |
| Premium gate                                | Yes                 | Yes                                                                                | Yes                                                                                                           |

**Gap:** native AVPlay and W3C Media do not expose stream bytes for a tee, so instant capture on the ports takes the one connection and stops the picture. Samsung suspends hidden consumer TV web apps; the Alarm API can relaunch Tuned for a due window but cannot record while the app stays hidden. Vega 2.0 periodic tasks can append short background chunks when wired; they are not continuous unattended capture. [Samsung Alarm API](https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/alarm-api.html), [Vega 2.0 release notes](https://developer.amazon.com/docs/vega/2.0/vega-release-notes).

## Trailers (YouTube) — Melvin 2026-12-02

Android opens a compatible YouTube handler (`Intent.ACTION_VIEW` on `https://www.youtube.com/watch?v=…`; [player](player.md)). Tuned never downloads YouTube AV into Media3, AVPlay or Vega's W3C player (YouTube's terms and store review).

| Platform            | Status               | How                                                                                                                                                                                                                                                                                                                                                                                | Why / Missing                                                                                                                                                           |
| ------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Android**         | Yes                  | External open (YouTube app or browser)                                                                                                                                                                                                                                                                                                                                             | Same as phone.                                                                                                                                                          |
| **Vega**            | Yes (official embed) | YouTube's embed in `@amazon-devices/webview`, Tuned site as `Referer`; Trailer stops any IPTV stream first; Back (remote or on-screen) returns to the title page ([vega](vega.md))                                                                                                                                                                                                 | Vega has no YouTube app to hand off to. A custom player that fetches YouTube's files is ruled out.                                                                      |
| **Samsung (Tizen)** | Yes (external open)  | Trailer on a movie or show page launches Samsung's YouTube app through `application.launch` / `launchAppControl` (Cobalt id `com.samsung.tv.cobalt-yt`, PAYLOAD `#watch?v=…&launch=launcher`, then a watch URL, then a plain launch). Privilege already in `config.xml`. Browser harness opens the watch URL in a new tab. Hidden when TMDB has no trailer id. ([tizen](tizen.md)) | An in-app iframe embed would need YouTube's scripts on Chromium 69 and a looser CSP; handing off to the official app matches Android and stays inside YouTube/OS rules. |

### Vega remote verification (on a real Fire TV stick)

The browser preview draws the trailer screen; D-pad behaviour inside YouTube's own player is only proven on hardware. On Melvin's stick in developer mode (`vega run-app` from the `.vpkg`):

1. Open a movie or show whose TMDB page has a trailer → Trailer is focusable with the remote.
2. OK on Trailer → IPTV (if any) stops, embed fills the screen, autoplay starts when the stick's network allows.
3. Remote **Back** or OK on Tuned's **Back** button → returns to the same title page (not Home).
4. Optional: move focus into the WebView and try OK / left / right on YouTube's chrome. If the embed swallows keys, Tuned's Back button and the stick's Back key must still close the trailer — that is enough for "D-pad usable". If even that fails on a stick, drop or redesign the row in this file and AGENTS.md.

## DLNA cast sender (2026-12-03)

Android casts from the player to Chromecast (where Play services exist) and to DLNA / UPnP media renderers found with SSDP on the LAN ([player](player.md) › Cast). **On Android TV the Chromecast sender is never started** (boxes are receivers; Play Services often has no sender module); the cast picker still lists DLNA TVs. Fire OS (`amazon` build) has the same DLNA path and no Chromecast ([TV](tv.md#fire-tv)); that path is unverified on a real Fire TV stick. Casting stops the local stream before the renderer is told to play, so the provider still sees one connection.

| Platform            | Status                          | How / evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Android TV**      | Complete                        | `DlnaRouteProvider` + `core/Dlna`: `DatagramSocket` M-SEARCH to `239.255.255.250:1900`, Wi-Fi multicast lock, HTTP device description, SOAP `AVTransport` (`SetAVTransportURI` / `Play` / `Stop`); local player hangs up first (`CastControl` / `DlnaControl`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **Fire OS**         | Path exists (device unverified) | Same Android DLNA code; Chromecast skipped without Play services.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Samsung (Tizen)** | Not possible                    | Consumer TV web apps have no raw UDP / multicast sockets for SSDP (and no Tuned segmenter sockets). Documented with casting / DLNA under left-out in [tizen](tizen.md).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Vega OS**         | Not possible                    | Was Partial pending API evaluation. React Native for Vega networking documents only Fetch, XMLHttpRequest and WebSocket ([Networking](https://developer.amazon.com/docs/react-native-vega/0.72/network.html)). Amazon's supported-library list has no UDP / `dgram` / SSDP port (`react-native-udp` and similar stay Android/iOS-native and need a Vega port Amazon has not shipped; [Supported libraries](https://developer.amazon.com/docs/vega-api/0.24/supported-libraries), [Porting libraries](https://developer.amazon.com/docs/vega-api/0.23/porting-libraries.html)). `keplerscript-netmgr-lib` is connection status (SSID, IP), not sockets. SOAP over HTTP could drive a known renderer, but without SSDP (or an Amazon discovery API) Tuned cannot find MediaRenderers — subnet HTTP scanning is not DLNA and would fake the feature. Never a Cast-from-TV Google / Chromecast path on Vega. |

**Gap (hard OS limit):** SSDP discovery needs UDP multicast. Tizen and Vega do not expose it to Tuned's app model. Closest subset: watch on the stick/TV itself; cast from the phone or Android TV / Fire OS app to another room's DLNA TV. Revisit only if Amazon ships a Vega UDP / multicast (or UPnP discovery) API.

## Captions, subtitle timing, replay with captions and remembered tracks

Android's rules are in [player](player.md) (captions 2026-11-17; subtitle timing beside CC, replay with captions and remembered tracks 2026-12-01). Both TV apps take them from `tv/shared/`, so the rules are written once:

- `@tuned/shared/captions`: the caption style and the audio language under Android's keys (`cc_*`, `audio_language`), reading and writing them, Reset caption style, and the CSS for an overlay the app draws.
- `@tuned/shared/subtitleOffset`: Android's `SubtitleOffset` (0.1 s and 1 s steps, 30 s either way, the "1.5 s later" words), for one video at a time.
- `@tuned/shared/playbackTracks`: Android's `PlaybackTrackMemory`, matching a remembered track by language, role, label and format, per profile and show, episodes only, on the device only.
- `@tuned/shared/replayCaptions`: Android's `ReplayCaptions` as plain state; each app turns the track on and off itself.

| Feature                    | Android                                                            | Samsung (Tizen)                                                                                                                                 | Vega                                                                                              |
| -------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Caption settings + preview | Settings › Captions, every option                                  | Yes ([Samsung TVs](tizen.md)): Settings › Captions with preview; Android `cc_*` keys                                                            | Yes, without edge/background/window colours or "ignore the stream's styling" (Tuned always draws) |
| Captions drawn in style    | Media3's renderer                                                  | AVPlay's `onsubtitlechange` → app overlay (platform silent while Off)                                                                           | Tuned draws the line from cues Amazon lists; nothing when it lists none (most live MPEG-TS)       |
| Subtitle timing            | Beside CC while captions are on; cues shifted as Media3 reads them | Timing button before Audio while captions on; positive delay on overlay; earlier may call AVPlay `setSubtitlePosition` (often no-op on in-band) | Down on the controls while captions on; line picked for position − offset (no reload)             |
| Replay with captions       | Skip back with captions off, until back at the spot                | Yes on rewind; cancelled by a manual Captions press                                                                                             | Yes (left or rewind); no-op when the player lists no caption track                                |
| Remembered tracks          | Per profile and show, episodes only                                | Yes, per profile (or `tv`) and show, episodes only; cleared on sign-out                                                                         | Yes via `model.rememberTrack` / `restoreTracks`; the Audio/CC buttons call them                   |
| Subtitle search            | OpenSubtitles, with the app's key                                  | Yes when `OPENSUBTITLES_API_KEY` is built in; SRT drawn by the same overlay                                                                     | Yes when the key is built in; SRT drawn as Tuned's overlay (no `addTextTrack`)                    |

**Why Vega can do less** (details in [Vega OS](vega.md#captions)): Amazon's `VideoPlayer` in URL mode marks `textTracks`, `audioTracks` and `addTextTrack` as `@hidden` (not promised), exposes no captions carried inside a live MPEG-TS stream, documents its own caption renderer only for MSE mode and only with the system's captions setting on, and has no hook to change cues as they're read. Adaptive `.m3u8` through MSE may list tracks; URL-mode `.ts` / flat VOD usually do not. Everything on the stick treats "no tracks" as normal, so the settings are kept and nothing breaks when a stream offers none.

## System Watch Next and launcher favourites rows (2026-12-03)

Android TV publishes Watch Next + a Tuned favourites PreviewChannel (`work/TvHome.kt`). Closing the Partial (incomplete) gap means using each vendor's real launcher API — or documenting **Not possible** when there is none.

| Platform          | Status               | What ships                                                                                                                                                                                                                                             | Why anything is left out                                                                                                                                                                                                                        |
| ----------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Android TV**    | Complete             | System Watch Next (continue) + Tuned favourites PreviewChannel                                                                                                                                                                                         | —                                                                                                                                                                                                                                               |
| **Fire OS**       | Partial (OS-limited) | One Fire TV recommendation / PreviewChannel row: continue-watching as `TYPE_CLIP`, favourite live channels as `TYPE_CHANNEL` (`TvHome`, feature check `com.amazon.feature.fos7_tv_provider` on pre-O). In-app Continue watching unchanged.             | System Watch Next TvProvider is usually absent on Fire OS. Amazon's shared Continue Watching row needs Content Personalization + catalog integration (partner / `cdf_id` only) — not available for an IPTV playlist. Nothing fake is published. |
| **Samsung Tizen** | Complete             | Smart Hub Personal Preview: Continue watching + Favourites sections via background service `TunedPlayr.Tuned.service` and `webapis.preview.setPreviewData` (`tv/tizen/src/hub-preview.ts`, `public/service/service.js`). Tile OK resumes into the app. | Samsung's internal ContinueWatchingService is not a public third-party API; Smart Hub Preview is the documented equivalent.                                                                                                                     |
| **Vega OS**       | Not possible         | In-app Continue watching only                                                                                                                                                                                                                          | Vega Content Personalization Watch Activity requires Amazon catalog content IDs. Tuned never invents catalog entries or a fake home row.                                                                                                        |

One stream connection is unchanged: launcher cards only open play intents; nothing prefetches.

## Related

- [playlist](playlist.md) › Whole-guide search, Grid guide, Live TV list now/next
- [player](player.md) › Captions, subtitle timing, replay with captions, remembered tracks, Trailer, Skip intro, Next episode, playback speed, Audio and CC, Recording, live pause/rewind, live reconnect and backup copies, OpenSubtitles, Cast / DLNA; mini guide, start on the last channel, channel numbers and flip back
- [vega](vega.md) › Adaptive HLS via MSE (`.m3u8` gated; URL mode for `.ts` / flat files)
- [people](people.md) › Actor filmography and episode artwork
- [onboarding](onboarding.md) › Playlist file; Instant switching back
- [trakt](trakt.md), [simkl](simkl.md) › Import watched history
- [offline](offline.md) › Instant and scheduled recording (when documented there)
- [lists](lists.md) — Order favourites and Recent channels
- [tizen](tizen.md), [vega](vega.md), [TV](tv.md) › Home screen / Fire TV launcher recommendation row
- [scope](scope.md) — no second video; no offline YouTube scrape into Tuned's player
- [AGENTS.md](../../AGENTS.md) › The TV apps beside Android
