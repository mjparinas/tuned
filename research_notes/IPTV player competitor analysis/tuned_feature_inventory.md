# Tuned feature inventory (Android phone, tablet, Android TV, Fire TV; plus Tizen, Vega, website)

Method: read from the repository at `/Users/melvinparinas/tuned` on 2026-12-05 (branch `fix/promote-staging-ruleset`, level with `staging`). Sources are file paths relative to the repo root, with line numbers where they help. No Gradle build was run and nothing was tested on a device, so "Built" means "documented as built in `docs/decisions/` and a matching source file, setting or string was found", not "verified working".

Status words used below:

- **Built**: decision doc says built and code evidence found.
- **Partial**: built with a stated limit (the limit is given).
- **Ruled out**: the owner decided against it (reason given).
- **No evidence**: searched the Kotlin and XML under `app/src`, `data/src`, `core/src` and found nothing.

Docs read in full: `AGENTS.md`, `docs/decisions/` scope, premium, player, playlist, settings, offline, lists, profiles, events, auto-tune, channel-scan, tv, large-screens; accounts (lines 1-88), web (1-64), onboarding (1-50). Only headings or greps were read for: tv-parity (145 KB), tizen, vega, website, updates, diagnostics, accessibility, speed, trakt, simkl, people, security, languages, branding, admin, emails. Claims about those areas come from `AGENTS.md` summaries and are marked where that matters.

## Playlist sources: Xtream, M3U/XMLTV, local file, MAC portal, media servers, multiple playlists, refresh

### Takeaway

Tuned takes five source kinds (Xtream Codes login, M3U link, local M3U file, MAC/Stalker portal, Plex/Jellyfin/Emby), all built. More than one playlist is Premium, only one playlist is active at a time, and refresh is a background job with editable intervals.

### Cited Findings

- **Xtream Codes login: Built.** `get.php?type=m3u_plus&output=ts` for the playlist and `xmltv.php` for the guide; no default server in any build — [docs/decisions/playlist.md:3](docs/decisions/playlist.md)
- **Xtream JSON API fallback: Built.** When the M3U is blocked or lacks series, reads `player_api.php` (`get_live_streams`, `get_vod_streams`, `get_series`); shows are stand-in rows until opened — [docs/decisions/playlist.md:7](docs/decisions/playlist.md); code `core/.../XtreamApi.kt`
- **M3U / M3U8 link with optional XMLTV link: Built.** Guide falls back to the `#EXTM3U` header's `x-tvg-url`, `url-tvg` or `tvg-url` — [docs/decisions/onboarding.md:5,10](docs/decisions/onboarding.md)
- **Local M3U file: Built.** Copied into app storage; not synced to other devices or the account — [docs/decisions/onboarding.md:9](docs/decisions/onboarding.md)
- **MAC portal (Stalker / Ministra): Built.** Live TV, portal guide (`get_epg_info`, up to a week), films and shows; stream links requested at play time; MAC stored encrypted — [docs/decisions/onboarding.md:14-19](docs/decisions/onboarding.md); code `core/.../Stalker.kt`
- **Plex, Jellyfin, Emby: Built.** Live TV, films, shows, and the server's own guide; links stored as `plex://`, `jellyfin://`, `emby://` — [docs/decisions/playlist.md:3](docs/decisions/playlist.md), [docs/decisions/onboarding.md:21](docs/decisions/onboarding.md); code `core/.../MediaServer.kt`
- **Pasted-link detection: Built.** A `get.php` or `player_api.php` link becomes an Xtream login — [docs/decisions/onboarding.md:8](docs/decisions/onboarding.md)
- **Multiple playlists: Built, Premium.** Saved playlists with Rename, Edit, Remove, switch; one playlist's data is held at a time, so lists never mix providers — [docs/decisions/onboarding.md:25-27](docs/decisions/onboarding.md), [docs/decisions/premium.md:28](docs/decisions/premium.md)
- **Instant switch back: Built.** The newest 3 playlists' caches are kept on the device; setting `keep_playlist_copies`, on by default — [docs/decisions/onboarding.md:29-36](docs/decisions/onboarding.md); [data/.../Settings.kt:139](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Background refresh: Built.** WorkManager, playlist every 12 h and guide every 6 h by default (editable or off), optional Wi-Fi only, Refresh now; pull-to-refresh exists but is off by default — [docs/decisions/playlist.md:101](docs/decisions/playlist.md); defaults at [Settings.kt:126-127,135,156](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Unchanged-file skip and auto-compact: Built.** A refresh that downloads identical bytes skips the import; a large purge runs `VACUUM` — [docs/decisions/playlist.md:101](docs/decisions/playlist.md)
- **Resilient big downloads: Built.** Saved to disk first, long timeouts, retry with backoff, HTTP Range resume, foreground service; designed around ~400 MB playlists — [docs/decisions/playlist.md:80-87](docs/decisions/playlist.md)
- **Numbered progress steps with bytes and ETA: Built** — [docs/decisions/playlist.md:87](docs/decisions/playlist.md)
- **Stream headers from the playlist: Built.** `#EXTVLCOPT:http-user-agent` / `http-referrer` and Kodi's `|User-Agent=…&Referer=…` form are honoured per stream — [docs/decisions/playlist.md:76](docs/decisions/playlist.md)
- **Xtream account status: Built.** Subscription state, expiry and connections in use shown in Settings; the player holds off when every connection is in use elsewhere — [docs/decisions/playlist.md:123-125](docs/decisions/playlist.md)
- **Lazy M3U episodes and "Don't store what's hidden": Built**, both on by default — [docs/decisions/playlist.md:5](docs/decisions/playlist.md); [Settings.kt:144,150](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Fallback to the account's channel copy when the first download fails: Built** (not for MAC portals, media servers or files) — [docs/decisions/playlist.md:93-95](docs/decisions/playlist.md)
- **Sign in on a TV with a phone: Built.** QR code plus 8-character code, end-to-end sealed (P-256 ECDH, AES-256-GCM); works from a phone with or without Tuned — [docs/decisions/onboarding.md:40-49](docs/decisions/onboarding.md)

### Inferences

- Tuned's source coverage is at or above the usual competitor set (Xtream + M3U + Stalker), and adding Plex/Jellyfin/Emby as "playlists" is unusual for an IPTV player.
- Unlike players that merge several playlists into one channel list, Tuned keeps exactly one active playlist; a competitor's "combined playlists" feature would map to "not implemented".

### Gaps

- No evidence was looked for regarding Enigma2, HDHomeRun, or other tuner sources; none appear in the welcome-card list in onboarding.md, so treat as not present.
- `tvg-chno` is deliberately not used for channel numbers ([docs/decisions/tv.md:61](docs/decisions/tv.md)).

## Live TV

### Takeaway

Live TV is the deepest area: grid guide, catch-up, recording, local timeshift, backup copies, channel scan, live events with auto-tune and reminders are all built. The main limits come from the one-connection rule (no recording a different channel while watching, no previews).

### Cited Findings

- **Grid guide (EPG): Built.** Switchable list or grid, current-time line, "Now" jump, scrolls back for catch-up and forward for the days kept — [docs/decisions/playlist.md:109](docs/decisions/playlist.md); setting `live_grid` at [Settings.kt:203](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Guide days kept:** 3 by default (setting `guide_days`) — [Settings.kt:130](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Multiple guide sources: Built.** "Extra guide links" are XMLTV links read after the provider's guide; they only fill channels left empty. Adding them is on phones and tablets only (Android TV keeps the offset picker) — [docs/decisions/playlist.md:130](docs/decisions/playlist.md), [docs/decisions/settings.md:14](docs/decisions/settings.md)
- **Guide offsets and remaps: Built.** Whole-guide offset up to ±12 h; per-channel offset and "take programmes from another guide entry"; `tvg-shift` honoured — [docs/decisions/playlist.md:99,127-131](docs/decisions/playlist.md)
- **Guide time zone setting: Built** — [docs/decisions/events.md:28](docs/decisions/events.md); [Settings.kt:134](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Whole-guide programme search: Built.** Next 7 days, full-text index — [docs/decisions/playlist.md:119](docs/decisions/playlist.md)
- **Catch-up / archive: Built.** Xtream `tv_archive` (up to 7 days) and M3U `catchup` attributes in modes `default`, `append`, `shift`, `flussonic`, `xc` with the Kodi/TiviMate template variables — [docs/decisions/playlist.md:111](docs/decisions/playlist.md); code `core/.../CatchUp.kt`, `CatchUpTemplate.kt`
- **Instant recording: Built, Premium.** Records only the channel being watched, from the stream already open; `.ts` files; stops below 500 MB free — [docs/decisions/player.md:131-138](docs/decisions/player.md); code `player/LiveRecorder.kt`
- **Scheduled recording: Partial, Premium.** From the guide; padding 0/1/2/5/10 min each side (default 2); runs only while nothing is playing (watching always wins, and a recording in progress hangs up when the player opens); two recordings cannot overlap; max 6 h; encrypted or fMP4 HLS cannot be recorded — [docs/decisions/player.md:139-149](docs/decisions/player.md); [Settings.kt:172](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Live pause and rewind (local timeshift): Built, Premium.** Keeps 15/30/60 min on the device (default 30, max 1 GB), Go live button, works for TS and plain HLS; not for encrypted/fMP4 HLS, catch-up, or while casting — [docs/decisions/player.md:117-126](docs/decisions/player.md); [Settings.kt:170](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Auto-reconnect: Built.** Up to five retries with growing pauses, plus reconnect when the network returns — [docs/decisions/player.md:45,75](docs/decisions/player.md); code `player/ReconnectWhenOnline.kt`
- **Backup copies / failover: Built, free.** Finds other copies of the same channel by name and country and switches when one dies — [docs/decisions/player.md:98-105](docs/decisions/player.md); code `player/Backups.kt`, `core/.../ChannelCopies.kt`
- **Quality button: Built.** Switches between a channel's 4K/FHD/HD/SD copies, or HLS renditions plus Auto — [docs/decisions/player.md:17](docs/decisions/player.md); code `player/QualityCopies.kt`
- **Channel scan for dead channels: Built.** Manual scan, one channel at a time, distinguishes internet, server and channel failures; hides only after failing two scans six hours apart; sports/PPV/event channels never hidden — [docs/decisions/channel-scan.md](docs/decisions/channel-scan.md)
- **Hide channels that won't play, hide empty "no event" slots: Built**, both on by default — [docs/decisions/channel-scan.md:23-31,46-48](docs/decisions/channel-scan.md); [Settings.kt:158-160,174](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Channel numbers and number entry: Built.** Numbered in playlist order; typing digits tunes after 1.5 s — [docs/decisions/tv.md:61](docs/decisions/tv.md); code `player/ChannelDial.kt`
- **Flip back / last channel: Built** — [docs/decisions/tv.md:61](docs/decisions/tv.md)
- **Start on the last channel: Built**, off by default — [docs/decisions/tv.md:63](docs/decisions/tv.md); [Settings.kt:213](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Recent channels chip: Built** — [docs/decisions/lists.md:11](docs/decisions/lists.md)
- **Favourites: Built, free.** Channels, films and whole shows; custom order for channels — [docs/decisions/lists.md:5-10](docs/decisions/lists.md)
- **Custom lists: Built, Premium.** Channels and films (not shows) — [docs/decisions/lists.md:8,13](docs/decisions/lists.md)
- **Rename channel and change logo: Built, Premium**, on phones, tablets and the website; deliberately off on Android TV — [docs/decisions/lists.md:15-23](docs/decisions/lists.md)
- **Pinned groups (up to five per tab) and hidden groups: Built** — [docs/decisions/playlist.md:38-40](docs/decisions/playlist.md)
- **Country and language filters: Built.** Region read from eight signals (name prefix, flag emoji, category tag, `tvg-country`, `tvg-language`…); per-language switches; "No country" switch — [docs/decisions/playlist.md:13-36](docs/decisions/playlist.md)
- **Live quick filters: Built.** Type (Sports, PPV, News, Kids, Movie channels, Music, Documentaries, Adult), Quality, On now (by programme genre), Has guide, Catch-up, Recently watched, Language, Country; kept per profile — [docs/decisions/playlist.md:42-61](docs/decisions/playlist.md)
- **Hide adult: Built**, hidden by default behind a parental PIN — [docs/decisions/playlist.md:78](docs/decisions/playlist.md); [Settings.kt:286-323](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Hide 24/7 channels: Built**, off by default — [docs/decisions/playlist.md:74](docs/decisions/playlist.md); [Settings.kt:176](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Live events page: Built, free.** Today's games and fights built from the guide, or from event-slot channel names when the guide is empty — [docs/decisions/events.md](docs/decisions/events.md)
- **Auto-tune: Built, free.** Ranks candidate channels (not recently dead, English/US/CA first, recently played, sharpest) and tries them one at a time; "Next stream" button; wait 5-20 s and minimum picture height are settings — [docs/decisions/auto-tune.md](docs/decisions/auto-tune.md)
- **Follow teams/leagues and alerts: Built, Premium** — [docs/decisions/events.md:13](docs/decisions/events.md), [docs/decisions/premium.md:28](docs/decisions/premium.md)
- **Guide reminders: Built.** Bell per programme, lead time default 5 min — [docs/decisions/playlist.md:103](docs/decisions/playlist.md)
- **Mini guide in the player: Built.** Channel list with logos and now-playing; docks beside the video on landscape tablets — [docs/decisions/player.md:15](docs/decisions/player.md), [docs/decisions/large-screens.md:8](docs/decisions/large-screens.md); code `player/MiniGuide.kt`
- **Fast zapping: Built.** Instant channel card, coalesced quick flips; next/previous channel is not pre-buffered — [docs/decisions/player.md:89-96](docs/decisions/player.md)
- **Search: Built.** FTS index over names, also matches what's on now — [docs/decisions/playlist.md:117](docs/decisions/playlist.md)

### Inferences

- "Recording" should be scored as partially implemented against TiviMate-style DVR: no recording of one channel while watching another, no multiple simultaneous recordings, no series/recurring rules found in the docs.
- Channel scan, auto-tune, live events from slot names and "never wrongly hide sports channels" look like features competitors generally lack.

### Gaps

- **Scores and results** for live events: explicitly "Not done" ([docs/decisions/events.md:37-39](docs/decisions/events.md)).
- **Background channel health checks**: "Not done", because they would open extra connections ([docs/decisions/auto-tune.md:23-26](docs/decisions/auto-tune.md)).
- Where recordings are played back on Android TV is unclear: recordings are listed on the Downloads page ([docs/decisions/player.md:137](docs/decisions/player.md)) and Android TV has no Downloads page ([docs/decisions/tv.md:26](docs/decisions/tv.md)). Not resolved from the code.
- Recurring/series recording rules: not mentioned anywhere I read; not searched in code.
- Radio as a separate section: no evidence (a search for "radio" found only UI radio buttons).

## VOD: Movies and Shows

### Takeaway

Movies and Shows have TMDB-backed pages, sorting, resume, watched state, new-episode badges, skip intro, downloads, and Trakt and Simkl. Downloads are phone and tablet only.

### Cited Findings

- **Browse and sort: Built.** Sort chip: Playlist order, Recently added, Newest, Top rated (TMDB only), A to Z; per tab — [docs/decisions/playlist.md:63-70](docs/decisions/playlist.md)
- **TMDB details: Built.** Rating badge on posters, backdrop, runtime, genres, summary, cast with photos; cached on device for a month; needs the build-time `TMDB_API_KEY`, otherwise hidden — [docs/decisions/player.md:77-81](docs/decisions/player.md)
- **Real episode names and episode stills: Built** — [docs/decisions/player.md:85-87](docs/decisions/player.md)
- **Cast and filmography (actor) pages: Built** — `AGENTS.md` decision index ("People"); code `core/.../Filmography.kt`; `docs/decisions/people.md` not read in full
- **Trailers: Built.** Hands off to a YouTube handler; never played inside Tuned — [docs/decisions/player.md:77](docs/decisions/player.md)
- **Continue watching: Built.** Position saved every 10 s; resume after 30 s unless 95% watched; Edit and Clear all — [docs/decisions/player.md:49](docs/decisions/player.md), [docs/decisions/playlist.md:115](docs/decisions/playlist.md)
- **Watched marks: Built.** Auto at 92%, or by hand per film, episode or season — [docs/decisions/playlist.md:113](docs/decisions/playlist.md)
- **New-episode badges: Built** — [docs/decisions/playlist.md:107](docs/decisions/playlist.md)
- **Next episode and auto-play next: Built** — [docs/decisions/player.md:7](docs/decisions/player.md); [Settings.kt:154](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Skip intro: Built.** Fixed jump (default 85 s) that learns each show's intro from manual skips — [docs/decisions/player.md:31](docs/decisions/player.md)
- **Offline downloads: Built on phones and tablets; removed on Android TV.** Films, episodes, whole seasons; one at a time; pause/resume; paused while anything plays; more than 3 at a time is Premium — [docs/decisions/offline.md:3-7](docs/decisions/offline.md), [docs/decisions/premium.md:28](docs/decisions/premium.md)
- **Offline mode banner and cache-first artwork: Built** — [docs/decisions/offline.md:17-19](docs/decisions/offline.md)
- **Trakt: Built, Premium.** Code sign-in, scrobble, import watched history; only in builds with its key — [docs/decisions/settings.md:9](docs/decisions/settings.md); code `player/TraktScrobbler.kt`
- **Simkl: Built, Premium.** Same shape — [docs/decisions/settings.md:9](docs/decisions/settings.md); code `player/SimklScrobbler.kt`
- **Top rated fill with progress and ETA: Built** — [docs/decisions/playlist.md:68](docs/decisions/playlist.md)
- **Shared TMDB cache across accounts: Built** (summary fields only) — [docs/decisions/player.md:83](docs/decisions/player.md)

### Inferences

- IMDb ratings are absent by decision, so any competitor "IMDb rating" feature maps to "not implemented (ruled out)".

### Gaps

- Trakt and Simkl detail (what exactly is scrobbled, list sync, ratings) not read; `docs/decisions/trakt.md` and `simkl.md` would settle it.
- Watchlist sync from Trakt: not confirmed.

## Player

### Takeaway

A Media3 ExoPlayer player with most tuning options competitors expose (buffer modes, user agent, frame-rate match, tunnelling, software Dolby/DTS decoder). There is no external-player hand-off (removed by decision) and no explicit audio passthrough switch.

### Cited Findings

- **Engine: Built.** Media3 ExoPlayer 1.11.1 with HLS, OkHttp data source, session and cast modules — [gradle/libs.versions.toml:23,89-98](gradle/libs.versions.toml)
- **Codecs and audio fallback: Built.** Device decoders first, then a bundled FFmpeg decoder for AC-3, E-AC-3, TrueHD and DTS; picks another playable audio track or names the unsupported format — [docs/decisions/player.md:113-115](docs/decisions/player.md); `setEnableDecoderFallback(true)` and `EXTENSION_RENDERER_MODE_ON` at [player/AudioDelay.kt:43-47](app/src/main/kotlin/com/tunedplayer/app/player/AudioDelay.kt)
- **Audio track picker and preferred audio language: Built** — [docs/decisions/player.md:33](docs/decisions/player.md)
- **Subtitle track picker: Built**; choices remembered per profile and show — [docs/decisions/player.md:23,37](docs/decisions/player.md)
- **Caption style: Built.** Size, font, bold, colours, edge, background opacity, position, override stream styling — [Settings.kt:65-87](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Subtitle timing: Built.** ±30 s in 0.1 s and 1 s steps; not for CEA-608 in live TS — [docs/decisions/player.md:25](docs/decisions/player.md)
- **OpenSubtitles search and auto-fetch: Built**, VOD only, needs the build-time key — [docs/decisions/player.md:27](docs/decisions/player.md)
- **Replay with captions: Built**, off by default — [docs/decisions/player.md:35](docs/decisions/player.md)
- **Playback speed: Built** for VOD, catch-up and recordings (0.25× to 2×); not live — [docs/decisions/player.md:5](docs/decisions/player.md)
- **Sleep timer: Built** on Android, Tizen and Vega (15-120 min presets, end of programme/episode, +15 min) — [docs/decisions/player.md:21](docs/decisions/player.md); code `player/PlayerSleepTimer.kt`, `core/.../SleepTimer.kt`
- **Picture-in-picture: Built** — [docs/decisions/player.md:53](docs/decisions/player.md); `supportsPictureInPicture` at [AndroidManifest.xml:116](app/src/main/AndroidManifest.xml)
- **Mini player on Back: Built** (live, films, episodes) — [docs/decisions/player.md:57](docs/decisions/player.md)
- **Background play with media notification: Built** — [docs/decisions/player.md:59](docs/decisions/player.md)
- **Media buttons and Assistant control: Built** — [docs/decisions/player.md:55](docs/decisions/player.md)
- **Chromecast: Built** (default receiver; TS live sent as `.m3u8`; on-the-fly HLS remux of saved files; surround downmixed to stereo; WebVTT subtitles). Not started on Android TV; not available on the `amazon` build — [docs/decisions/player.md:51](docs/decisions/player.md), [docs/decisions/tv.md:97](docs/decisions/tv.md)
- **DLNA / UPnP sender: Built** — [docs/decisions/player.md:51](docs/decisions/player.md); code `player/DlnaControl.kt`, `core/.../Dlna.kt`
- **Phone as remote while casting: Built** (state in words, seek, volume, Stop casting) — [docs/decisions/player.md:51](docs/decisions/player.md); code `player/CastingScreen.kt`
- **Video fit: Built.** Fit, Zoom, Stretch — [Settings.kt:41](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Seek steps: Built.** Defaults 10 s back and 30 s forward — [Settings.kt:194-195](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Stream info: Partial.** The detailed panel was removed by decision; pills show resolution, frame rate, audio codec and channel layout — [docs/decisions/player.md:11,18](docs/decisions/player.md); code `player/StreamInfo.kt`
- **External player hand-off: Ruled out.** "Get rid of … open in another player" (2026-11-19) — [docs/decisions/scope.md:11](docs/decisions/scope.md). A code search for "external player", "open in another player" and `createChooser` found only log sharing in `ui/settings/DeveloperLogScreen.kt`.
- **Auto frame rate: Built.** `match_frame_rate`, on by default — [docs/decisions/player.md:112](docs/decisions/player.md); [player/FrameRateMatch.kt:31](app/src/main/kotlin/com/tunedplayer/app/player/FrameRateMatch.kt)
- **Tunnelled playback: Built**, Android TV only, off by default — [docs/decisions/tv.md:71](docs/decisions/tv.md); [player/PlayerSetup.kt:71](app/src/main/kotlin/com/tunedplayer/app/player/PlayerSetup.kt)
- **Sound delay (A/V sync): Built**, ±500 ms — [docs/decisions/player.md:114](docs/decisions/player.md)
- **Audio passthrough setting: No evidence.** A search for "passthrough" returned nothing; the doc says a device that "passes it to a soundbar, still does" — [docs/decisions/player.md:115](docs/decisions/player.md)
- **Buffer settings: Built.** Three presets: Fast start (5-20 s, 0.8 s to start), Balanced (15-50 s, 1.5 s), Smooth (30-120 s, 3 s); no free-form numbers — [Settings.kt:46-54](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **User agent: Built.** Presets (Tuned, VLC, TiviMate, IPTV Smarters, OTT Navigator, Kodi, MAG box, ExoPlayer, Chrome) plus Custom (custom not on Android TV) — [docs/decisions/settings.md:28](docs/decisions/settings.md)
- **Gestures: Built.** Brightness, volume, double-tap skip, swipe to change channel — [docs/decisions/player.md:61-73](docs/decisions/player.md)
- **Screen lock: Built** on phones and tablets — [docs/decisions/player.md:20](docs/decisions/player.md)
- **Remote keys in the player: Built** (channel up/down, digits, guide/menu key) — [docs/decisions/tv.md:52-59](docs/decisions/tv.md)

### Inferences

- Players that advertise "choose decoder: hardware / software" or "use VLC/MX engine" have no equivalent in Tuned: decoder choice is automatic (device first, FFmpeg audio fallback).

### Gaps

- **Deinterlacing, equalizer, volume boost**: no evidence in code searches.
- Whether AC-3/DTS bitstream passthrough actually happens on AVRs was not verifiable without a device.

## Platform and account

### Takeaway

One APK covers phone, tablet, Android TV and Fire OS, with a Tuned account (Google or Apple sign-in) that backs up and syncs playlists, settings, profiles and history across devices and a website.

### Cited Findings

- **Profiles: Built, Premium beyond one.** Up to six; own favourites, history, seen episodes, filters; avatars — [docs/decisions/profiles.md](docs/decisions/profiles.md)
- **Kids profiles: Built** (whitelist of kids/family categories; leaving needs a PIN) — [docs/decisions/profiles.md:14-19](docs/decisions/profiles.md)
- **PINs: Built.** Parental PIN for adult categories, per-profile PIN (4-8 digits), throttle after five wrong tries; enforced in the player too — [docs/decisions/profiles.md:21-27](docs/decisions/profiles.md)
- **Tuned account: Built.** Google or Apple sign-in via a code or website; no provider keys in the app — [docs/decisions/accounts.md:15-25](docs/decisions/accounts.md)
- **Device seats: Built.** 3 per Premium, up to 10 with extra seats; 60-day idle release — [docs/decisions/accounts.md:34-43](docs/decisions/accounts.md)
- **Backup and settings sync: Built, Premium in store builds.** Part-by-part merge rather than newest-wins; runs on open, leave, playback stop, and hourly — [docs/decisions/accounts.md:54-72](docs/decisions/accounts.md)
- **Website playlist and settings management: Built** at `/account/playlists` — [docs/decisions/accounts.md:58-69](docs/decisions/accounts.md)
- **Widgets: Built.** Favourites and Continue watching widgets, quick-settings tile for the last channel, app-icon shortcuts — files in `app/src/main/kotlin/com/tunedplayer/app/widget/`; [docs/decisions/playlist.md:40](docs/decisions/playlist.md)
- **Android TV Watch Next and favourites row: Built**; Fire OS gets one recommendation row instead (Partial, OS-limited) — [docs/decisions/tv.md:65-67](docs/decisions/tv.md)
- **Voice search: Built.** Inline `SpeechRecognizer` on TV; system search intents declared — [docs/decisions/tv.md:40-46](docs/decisions/tv.md); [AndroidManifest.xml:83-86](app/src/main/AndroidManifest.xml)
- **Settings search: Built** on phones and tablets; left out on Android TV — [docs/decisions/settings.md:26](docs/decisions/settings.md)
- **Themes: Built.** System/Light/Dark, seven accents, wallpaper (dynamic) colour, pure black; non-default themes and accents are Premium — [Settings.kt:35-38,90-93](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt), [docs/decisions/premium.md:28](docs/decisions/premium.md)
- **Lighter mode for weak boxes: Built** (auto/on/off) — [Settings.kt:62-63](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Overscan calibration: Built** on TV — [docs/decisions/tv.md:12](docs/decisions/tv.md)
- **Tablets and foldables: Built.** Navigation rail, list-detail panes, guide beside the player — [docs/decisions/large-screens.md](docs/decisions/large-screens.md)
- **Accessibility: Built.** TalkBack labels, 48 dp targets, large text; known gap: brightness and volume are drag-only gestures — [docs/decisions/accessibility.md:25](docs/decisions/accessibility.md)
- **Languages: Built.** 11 translations (ar, de, es, fr, hi, it, pl, pt, ru, tr, zh-rCN) plus English; no in-app language picker — `app/src/main/res/values-*`; `AGENTS.md` code conventions
- **Self-updater: Built in the `github` build only.** Downloads the release APK, verifies size and SHA-256 — [docs/decisions/updates.md:5-12](docs/decisions/updates.md); `GITHUB_UPDATES` at [app/build.gradle.kts:62-77](app/build.gradle.kts)
- **Diagnostics: Built.** In-app log, Report a problem, Send to Tuned, automatic crash reports, speed trace — [docs/decisions/settings.md:20](docs/decisions/settings.md); [Settings.kt:216-222](data/src/main/kotlin/com/tunedplayer/app/data/Settings.kt)
- **Minimum Android version:** 8.0 (minSdk 26); Fire OS 7 and later — [app/build.gradle.kts:18](app/build.gradle.kts), [docs/decisions/tv.md:96](docs/decisions/tv.md)
- **Android TV deliberately leaves out:** downloads, channel rename/logo, list rename, profile add/rename, custom user agent, extra guide URLs, typing an event follow, settings search — [docs/decisions/tv.md:22-26,75](docs/decisions/tv.md)

### Inferences

- On Android TV, several "admin" features are intentionally phone/web only, so a TV-only user of TiviMate would find Tuned's TV app less self-sufficient for setup and editing.

### Gaps

- Backups are stored unencrypted on the server, logins included, by the owner's choice ([docs/decisions/accounts.md:56](docs/decisions/accounts.md)); relevant if the report compares privacy.

## Explicitly ruled out, and competitor features with no evidence in the repo

### Takeaway

The hard exclusions all follow from "one stream connection, ever": no multi-view, no second-video PiP, no live preview, no prefetch. External player hand-off was removed by decision.

### Cited Findings

- **Multi-view / second video inset: Ruled out** ("i dont want to get banned") — [docs/decisions/scope.md:7-8](docs/decisions/scope.md)
- **Live preview in lists / prefetching the next channel: Ruled out** — [docs/decisions/scope.md:8](docs/decisions/scope.md), [docs/decisions/player.md:91](docs/decisions/player.md)
- **AirPlay: Ruled out** (no supported Android sender) — [docs/decisions/scope.md:9](docs/decisions/scope.md)
- **Backup to/restore from a file: Ruled out, removed** — [docs/decisions/scope.md:10](docs/decisions/scope.md)
- **Three-dot menu in the player, detailed stream info, open in another player: Ruled out** — [docs/decisions/scope.md:11](docs/decisions/scope.md)
- **IMDb ratings via OMDb: Ruled out** — [docs/decisions/scope.md:12](docs/decisions/scope.md)
- **Stream relay/proxy through Tuned's servers: Ruled out**; a local relay helper is "Paused" — [docs/decisions/scope.md:20-22](docs/decisions/scope.md), [docs/decisions/web.md:11](docs/decisions/web.md)
- **Ads: Ruled out** ("No ads, ever") — [docs/decisions/premium.md:60](docs/decisions/premium.md)
- **Google Drive sync: Removed**, replaced by the account backup — `AGENTS.md` decision index ("Sync")
- **Sleep timer:** was ruled out, reversed 2026-12-03, now Built — [docs/decisions/scope.md:7](docs/decisions/scope.md)
- **No evidence found** (searched `app/src`, `data/src`, `core/src` Kotlin and XML):
  - VPN integration: only detection of a VPN transport for diagnostics ([diagnostics/DeviceDetails.kt:207](app/src/main/kotlin/com/tunedplayer/app/diagnostics/DeviceDetails.kt))
  - Network speed test: none ("speed trace" is an app-performance recorder, not a bandwidth test)
  - Deinterlacing options, equalizer, volume boost: none
  - Audio passthrough toggle: none
  - Per-channel or per-category lock (beyond adult PIN, profile PIN, kids profiles): none
  - Settings export/import file: none
  - Screensaver / daydream: none
  - Radio section, logo packs (picons): none
  - Custom UI skins/layout themes beyond light/dark/accent/pure black: none

### Inferences

- "External player support" is the clearest competitor feature Tuned lacks by design in the app; the website's channel page does offer Open in VLC (see next section), which is a partial web-side equivalent.

### Gaps

- Searches were keyword based; a feature named differently could have been missed. `decided, being built` in scope.md is empty ("Everything else that was listed has merged"), so there is no documented backlog to report.

## Other surfaces: Samsung Tizen, Fire TV Vega OS, website, /watch, /account/channels

### Takeaway

Tizen and Vega apps exist in the repo and are documented as near feature-parity with Android TV, with OS-imposed gaps. The website has accounts, payments, playlist management, a channel guide with VLC hand-off, and a flagged Premium browser player.

### Cited Findings

- **Tizen (`tv/tizen/`, Preact on AVPlay) and Vega (`tv/vega/`, React Native): Built**, sharing `tv/shared/` — `AGENTS.md` modules section and parity table
- **Parity "Yes" on both TV apps** per the `AGENTS.md` table: Live/Movies/Shows, MAC portals, media servers, multiple playlists, backup and settings sync, search and voice search, guide grid and catch-up, favourites, lists, profiles, live events and auto-tune, Trakt/Simkl, OpenSubtitles, skip intro, sleep timer, channel scan, captions, trailers
- **Partial on both:** recording (no hidden capture), live pause/rewind (provider DVR window only), reminders (only while the app is open) — `AGENTS.md` parity table; [docs/decisions/player.md:127,150](docs/decisions/player.md)
- **Not on Tizen/Vega:** offline downloads, casting/DLNA sender, PiP and mini player, frame-rate matching, tunnelling, sound delay, self-updater; Vega has no launcher Continue Watching row — [docs/decisions/tv-parity.md:76,85-89](docs/decisions/tv-parity.md)
- **Store status:** the website config lists Google Play as live and Samsung TV, Fire TV and App Store links as empty ("Soon") — [devices/site/config.mjs:5-12](devices/site/config.mjs); home page copy says "Samsung TV, Fire TV and iOS are coming soon" — [devices/site/home.html:21](devices/site/home.html)
- **Website account (`/account`): Built.** Sign-in, Premium and seats, devices, Stripe checkout and portal, backup delete, Pair a TV, delete account — [docs/decisions/accounts.md:75-87](docs/decisions/accounts.md)
- **`/account/channels`: Built, always on for signed-in accounts.** Guide grid and now/next in a browser; favourite, rename, logo, lists; Open in VLC, one-channel `.m3u`, Copy link; the page never plays a stream — [docs/decisions/web.md:54-63](docs/decisions/web.md), [docs/decisions/accounts.md:63](docs/decisions/accounts.md)
- **`/watch` browser player: Built but behind the `web_player` admin flag, off by default.** Premium only, Live TV only, one stream and one browser lease per account, no relay, falls back to Open in VLC; does not work for providers without CORS, MAC portals, or custom user agents — [docs/decisions/web.md:11-29](docs/decisions/web.md)
- **`/check` provider check: Built, same flag** — [docs/decisions/web.md:31-52](docs/decisions/web.md)
- **`/devices` order-number page: Built** for Play buyers without an account — [docs/decisions/premium.md:48](docs/decisions/premium.md)

### Inferences

- For a report, `/watch` is best scored "partially implemented": code exists but it is flagged off in production by default and the owner's own provider failed the CORS check ([docs/decisions/web.md:7](docs/decisions/web.md)).

### Gaps

- Whether the Tizen and Vega apps are published in their stores is not established; the site config suggests not yet.
- No iOS app is listed among the repo's modules in `AGENTS.md`; the site says iOS is "coming soon". I did not search the tree for an iOS project.
- `AGENTS.md` index line calls the web player "paused (2026-11-19)" while `docs/decisions/web.md:5` says "Status: built". The doc body is newer; treat the index line as stale.
- tv-parity.md (145 KB) was only grepped, not read; per-feature Tizen/Vega detail should be taken from the `AGENTS.md` table.

## Premium, prices, builds and seats

### Takeaway

Tuned is free with no ads; Premium is US$9.99 a year or US$24.99 lifetime, with 3 device seats. Google Play sells it in-app, the website sells it through Stripe, the Amazon build sells nothing, and the GitHub build has everything unlocked.

### Cited Findings

- **Free:** one playlist with guide; Live TV, Movies, Shows, search, favourites, Continue Watching; the whole player (captions, audio, PiP, casting); grid guide, channel numbers, flip back; TMDB details; backup copies; auto-tune and Live Events; Android TV — [docs/decisions/premium.md:26](docs/decisions/premium.md)
- **Premium:** more than one playlist; custom lists; rename channels and logos; more than one profile (kids profiles, PINs, Premium avatars); live pause/rewind; recording; more than 3 downloads at a time; following events and alerts; Tuned account backup/sync; Trakt; Simkl; non-default themes and accents; the website Watch page — [docs/decisions/premium.md:28](docs/decisions/premium.md)
- **Prices:** US$9.99/year with a 7-day free trial; US$24.99 lifetime (US$14.99 for the first 30 days after launch) — [docs/decisions/premium.md:57-59](docs/decisions/premium.md)
- **Extra seats:** US$4.99 once or US$1.99/year each, up to 10 seats; lifetime and yearly cannot be mixed — [docs/decisions/accounts.md:38-40](docs/decisions/accounts.md)
- **Seats:** 3 devices; idle 60 days frees a seat; only a clear "full" answer locks a device — [docs/decisions/premium.md:44-45](docs/decisions/premium.md)
- **`github` build:** everything unlocked, self-updating, no seat limit — [docs/decisions/premium.md:7](docs/decisions/premium.md); `PREMIUM_ALWAYS true` at [app/build.gradle.kts:63](app/build.gradle.kts)
- **`play` build:** Play Billing, no self-updater — [docs/decisions/premium.md:8,36](docs/decisions/premium.md)
- **`amazon` build:** no Google services, sells nothing, Premium only via a Tuned account bought elsewhere; no Chromecast — [docs/decisions/tv.md:97-98](docs/decisions/tv.md)
- **Website sales:** Stripe Checkout for the same four products, with Stripe Tax — [docs/decisions/accounts.md:45-52](docs/decisions/accounts.md)
- **No nags:** the Premium screen opens only from a locked feature or Settings — [docs/decisions/premium.md:35](docs/decisions/premium.md)
- **Store policy:** store builds never name a provider, channel or sports brand; no server prefilled — [docs/decisions/premium.md:14-20](docs/decisions/premium.md)
- **Distribution note:** the website dropped its GitHub APK link on 2026-12-02; Google Play is the listed download — [devices/site/config.mjs:5](devices/site/config.mjs)

### Inferences

- Compared with typical competitor pricing models, Tuned gives away several commonly paywalled features (catch-up, grid guide, backup copies, casting, auto frame rate) and paywalls multi-playlist, recording, timeshift and sync.

### Gaps

- Doc/code discrepancy: premium.md says "Play Billing 7" ([docs/decisions/premium.md:36](docs/decisions/premium.md)); the version catalogue has `play-billing = "9.1.0"` ([gradle/libs.versions.toml:35](gradle/libs.versions.toml)). Trust the catalogue.
- Website feature list marks "Channels and guide on the web" and "Playlists and settings on the web" as Premium ([devices/site/features.mjs:31-35,59-63](devices/site/features.mjs)) while accounts.md says `/account/channels` is "always on for signed-in accounts". Likely reconciled by account sign-in itself being Premium in store builds ([docs/decisions/accounts.md:26](docs/decisions/accounts.md)), but I did not confirm in code.
- premium.md does not say whether the parental PIN for adult categories is free; it lists "more than one profile (with kids profiles and PINs)" as Premium. The adult PIN predates profiles ([docs/decisions/profiles.md:3](docs/decisions/profiles.md)), so it is probably free; unconfirmed.
- Actual live prices are set in Play Console and Stripe, not in the repo; the figures above are the documented intent.
- scope.md line 10 still mentions Google Drive sync as the replacement for backup files; Drive sync was itself removed. Stale text.

## What Tuned has that competitors typically lack

### Takeaway

The distinctive items are reliability and anti-ban behaviours built around one connection, plus the account/website layer.

### Cited Findings

- Strict one-connection rule across player, downloads, scans, recording, casting — `AGENTS.md` product rules; [docs/decisions/scope.md:8](docs/decisions/scope.md)
- Holds off playing when the Xtream account reports all connections in use — [docs/decisions/playlist.md:125](docs/decisions/playlist.md)
- Auto-tune for live events and events parsed from PPV slot names — [docs/decisions/auto-tune.md](docs/decisions/auto-tune.md), [docs/decisions/events.md:14-20](docs/decisions/events.md)
- Channel scan that separates internet, server and channel failures — [docs/decisions/channel-scan.md:9-17](docs/decisions/channel-scan.md)
- Backup-copy failover and a quality button built from duplicate channel names — [docs/decisions/player.md:17,98-105](docs/decisions/player.md)
- Learned skip-intro without server markers — [docs/decisions/player.md:31](docs/decisions/player.md)
- Chromecast of saved MKV/Dolby files via on-the-fly HLS remux from the phone — [docs/decisions/player.md:51](docs/decisions/player.md)
- Plex/Jellyfin/Emby as sources alongside IPTV — [docs/decisions/onboarding.md:21](docs/decisions/onboarding.md)
- Encrypted QR sign-in on a TV from a phone, with or without the app — [docs/decisions/onboarding.md:40-49](docs/decisions/onboarding.md)
- Website management of playlists, settings, favourites, lists and channel names — [docs/decisions/accounts.md:58-64](docs/decisions/accounts.md)
- Real progress with numbered steps and ETA for every long job — [docs/decisions/playlist.md:87](docs/decisions/playlist.md)
- Whole-guide search, "On now" genre filters, and per-profile sticky filters — [docs/decisions/playlist.md:56-61,119](docs/decisions/playlist.md)
- Bundled software Dolby/DTS decoder — [docs/decisions/player.md:115](docs/decisions/player.md)
- 11 UI languages and a documented accessibility pass — `AGENTS.md`; [docs/decisions/accessibility.md](docs/decisions/accessibility.md)

### Inferences

- Whether competitors truly lack each of these is for the competitor researchers to confirm; this list is only what Tuned's docs present as differentiators.

### Gaps

- No performance figures were gathered here beyond search timings in playlist.md:117; `docs/decisions/speed.md` has the budgets and was not read.
