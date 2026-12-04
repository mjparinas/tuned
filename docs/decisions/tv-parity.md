# Tuned TV feature inventory and parity

**Re-audited 2026-12-03** against `origin/staging` at `8e6eb97e` (inventory) plus this Channel health port, then checked again against the code at `628c40d0` (every Android screen, player feature and setting key searched for in `tv/`; see [Code audit at 628c40d0](#code-audit-at-628c40d0-2026-12-03)). Melvin, 2026-11-27: "can you make the vega and the tizen apps feature complete with the android app please", and "can you make a note of these differences please". Compares Android TV, the Android-based Fire OS `amazon` build, Samsung Tizen and Fire TV on Vega OS. Tuned plays sources supplied by the viewer. Detail for hard OS gaps and closest workable subsets follows the status tables (kept from the merged parity ports). The overview for agents also lives in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27).

**Reading the table** (status values):

| Status                   | Meaning                                                                                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Complete**             | Matches Android TV behaviour for that client (including “with build key” / store-appropriate variants).                                                |
| **Partial (incomplete)** | Something useful ships, but more app work can still close the gap to Android TV.                                                                       |
| **Partial (OS-limited)** | Something useful ships, and the remaining Android behaviour cannot be finished on this OS/platform (player API, lifecycle, storage, or SDK privilege). |
| **Not possible**         | Android’s behaviour cannot be offered on this OS/platform; there is no workable equivalent under Tuned’s rules.                                        |

Other labels used only where they are not the four above: **Off by design** (Tuned product choice, not an OS ban), **Play build** / **Tuned account only** (Premium purchase path). The final column names the restriction or leftover work. Hardware/codec limits that still leave the feature working when the device supports it stay **Complete**, with the limit in the notes.

## Sources and account

| Feature                                                          | Android TV | Fire OS            | Samsung Tizen      | Vega OS              | Gap or restriction                                                                                                                                                                                                         |
| ---------------------------------------------------------------- | ---------- | ------------------ | ------------------ | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Xtream Codes login                                               | Complete   | Complete           | Complete           | Complete             | Server and credentials are supplied by the viewer.                                                                                                                                                                         |
| Remote M3U and XMLTV links                                       | Complete   | Complete           | Complete           | Complete             | The guide may be supplied by URL or advertised by the playlist.                                                                                                                                                            |
| Local M3U file import                                            | Complete   | Complete           | Complete           | Partial (OS-limited) | Tizen: TV file picker / USB. Vega: no system file picker — paste M3U text only. Copies stay on-device; not in handoff/backup.                                                                                              |
| Stalker / MAC portals                                            | Complete   | Complete           | Complete           | Complete             | Shared `@tuned/shared/stalker`. Portal catch-up / Stalker live rewind are separate player gaps below.                                                                                                                      |
| Plex, Jellyfin and Emby                                          | Complete   | Complete           | Complete           | Complete             | Shared `@tuned/shared/mediaserver`. LAN / cleartext quirks per device.                                                                                                                                                     |
| Phone sign-in and playlist handoff                               | Complete   | Complete           | Complete           | Complete             | QR and code; compatible types include MAC and media servers.                                                                                                                                                               |
| Multiple playlists                                               | Complete   | Complete           | Complete           | Complete             | Premium.                                                                                                                                                                                                                   |
| Android-style instant switch to cached playlists                 | Complete   | Complete           | Complete           | Complete             | Vega keeps the newest 3 catalogues (stick storage); a pruned one downloads again — same KEEP count as Android.                                                                                                             |
| Premium entitlement and account seats                            | Complete   | Complete           | Complete           | Complete             | Fire OS, Tizen and Vega unlock Premium from the Tuned account.                                                                                                                                                             |
| In-app Premium purchase                                          | Play build | Tuned account only | Tuned account only | Tuned account only   | Product decision. Amazon IAP unused.                                                                                                                                                                                       |
| Full account backup, settings sync and shared-catalogue fallback | Complete   | Complete           | Complete           | Complete             | SharedChannels after refresh + SharedCatalog with backup; TV-meaningful settings sync; catalogue fallback. Vega guide-in-upload is memory/list-grid only (OS-limited). Phone/device-only SettingFields stay off the ports. |
| Profiles, parental PIN and kids profiles                         | Complete   | Complete           | Complete           | Complete             | Ports read profiles from the account; management stays on phone/web (same TV product choice as Android TV).                                                                                                                |

## Browse and guide

| Feature                                                                      | Android TV | Fire OS  | Samsung Tizen        | Vega OS              | Gap or restriction                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------------- | ---------- | -------- | -------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Live TV, Movies and Shows                                                    | Complete   | Complete | Complete             | Complete             | Cached open when available.                                                                                                                                                                                                                |
| Text search across the catalogue                                             | Complete   | Complete | Complete             | Complete             | Voice covered separately.                                                                                                                                                                                                                  |
| Search programme titles in the guide                                         | Complete   | Complete | Complete             | Partial (incomplete) | Vega warms Xtream guides on Search (≤500 channels, ~2 days ahead); beyond that only scrolled grid rows. Stick memory, not OS.                                                                                                              |
| Movie and show sorting                                                       | Complete   | Complete | Complete             | Complete             | Five orders; narrower background TMDB enrichment on the ports.                                                                                                                                                                             |
| Adult and 24/7 filtering                                                     | Complete   | Complete | Complete             | Complete             | Adult PIN when set on the account.                                                                                                                                                                                                         |
| Country, language, quick filters, hidden and pinned groups                   | Complete   | Complete | Complete             | Complete             | Shared `live-filters` / `pinned-groups` / `regions`; per-profile device filters; `pinned_groups` / `hidden_groups` / `hidden_regions` sync; Settings › Countries and languages on both TVs ([below](#countries-and-languages-2026-12-03)). |
| Recent channels and custom favourite order                                   | Complete   | Complete | Complete             | Complete             | Recent capped at 200 on the TVs (storage). Order favourites syncs channel positions.                                                                                                                                                       |
| Channel and movie favourites                                                 | Complete   | Complete | Complete             | Complete             | Account profile when available.                                                                                                                                                                                                            |
| Whole-show favourites                                                        | Complete   | Complete | Complete             | Complete             | `StableId.show` / `showFavouriteId` through the backup.                                                                                                                                                                                    |
| Custom lists and synced channel names/logos                                  | Complete   | Complete | Complete             | Complete             | Rename/logo edits stay on phone/web.                                                                                                                                                                                                       |
| Guide grid and provider catch-up                                             | Complete   | Complete | Complete             | Complete             | When the provider supplies recordings / a compatible link.                                                                                                                                                                                 |
| Guide fixes (channel offset or remap, whole-guide offset, extra guide links) | Complete   | Complete | Partial (incomplete) | Partial (incomplete) | `GuideFixDialog` / `GuideFixUi` / `guide_offset_minutes`; nothing on either TV, and phone-made fixes don't reach the TV guide.                                                                                                             |
| Now and Next in channel lists                                                | Complete   | Complete | Complete             | Complete             | Vega puts both lines under each row (no Android/Tizen side pane — layout only).                                                                                                                                                            |
| Guide and live-event reminders                                               | Complete   | Complete | Partial (incomplete) | Partial (OS-limited) | Tizen: live-event reminders while open; guide-grid programme reminders still unported. Vega: guide + live-event while open. Waking a closed/suspended app is not available on either port.                                                 |
| Live events, following and auto-tune                                         | Complete   | Complete | Complete             | Complete             | Android still has richer quality / recovery options.                                                                                                                                                                                       |
| Continue watching and resume                                                 | Complete   | Complete | Partial (incomplete) | Partial (incomplete) | Resume/sync ship. Android-style Edit / Clear all on Continue watching is still unported app work.                                                                                                                                          |
| Watched marks and new-episode badges                                         | Complete   | Complete | Complete             | Complete             | Synced via `progress` / `seen`. Poster “N new” before first open is narrower on deferred Xtream.                                                                                                                                           |
| TMDB details and episode names                                               | Complete   | Complete | Complete             | Complete             | When `TMDB_API_KEY` is built in.                                                                                                                                                                                                           |
| Actor filmographies and episode artwork                                      | Complete   | Complete | Complete             | Complete             | Vega often shows a plain tile until TMDB stills load (esp. M3U).                                                                                                                                                                           |
| Trakt and Simkl sign-in and scrobbling                                       | Complete   | Complete | Complete             | Complete             | When service ids are built in.                                                                                                                                                                                                             |
| Import watched history from Trakt and Simkl                                  | Complete   | Complete | Complete             | Complete             | Deferred M3U / stand-in episodes resolve with metadata-only loads; unmatched stay pending until the show opens.                                                                                                                            |

## Player

| Feature                                                                     | Android TV | Fire OS  | Samsung Tizen        | Vega OS              | Gap or restriction                                                                                                                                                                                                                              |
| --------------------------------------------------------------------------- | ---------- | -------- | -------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native playback, on-demand pause and seek                                   | Complete   | Complete | Complete             | Complete             | Media3 / AVPlay / W3C Media; codecs vary by device.                                                                                                                                                                                             |
| Adaptive HLS                                                                | Complete   | Complete | Complete             | Complete             | Tizen: AVPlay when the stream/device supports HLS. Vega: MSE + `hls.js` for `.m3u8` only (`platform/mseHls.ts`); URL-mode `.ts` / flat files stay non-adaptive.                                                                                 |
| Single stream and rapid channel switching                                   | Complete   | Complete | Complete             | Complete             | Connection guards on both ports.                                                                                                                                                                                                                |
| Channel numbers and previous channel                                        | Complete   | Complete | Complete             | Complete             | Vega: on-screen Last channel; digit keys when the stick has them.                                                                                                                                                                               |
| In-player mini guide and start on last channel                              | Complete   | Complete | Complete             | Complete             | Guide key on Tizen; Menu on Vega (Fire remotes).                                                                                                                                                                                                |
| Automatic live reconnect and backup streams                                 | Complete   | Complete | Complete             | Complete             | No ConnectivityManager “reconnect when online” on either TV (no OS network callback).                                                                                                                                                           |
| Audio and in-band subtitle track selection                                  | Complete   | Complete | Complete             | Partial (OS-limited) | Vega UI is ready; Amazon URL mode usually lists no `audioTracks` / `textTracks`. Adaptive MSE `.m3u8` may list tracks when the stick exposes them; URL-mode ceiling is the player API.                                                          |
| Caption styling, timing, replay with captions and remembered tracks         | Complete   | Complete | Complete             | Partial (OS-limited) | Ships when the player lists caption tracks; live MPEG-TS in-band captions and full style parity are blocked by URL-mode APIs.                                                                                                                   |
| OpenSubtitles search                                                        | Complete   | Complete | Complete             | Complete             | When `OPENSUBTITLES_API_KEY` is built in; SRT overlay.                                                                                                                                                                                          |
| Stream info pills (resolution, fps, sound codec)                            | Complete   | Complete | Partial (incomplete) | Partial (incomplete) | `PlayerGlance` / `StreamInfo`. Not on either TV; Vega URL mode may not report every value.                                                                                                                                                      |
| Silent-channel fallback (undecodable Dolby/DTS track)                       | Complete   | Complete | Partial (incomplete) | Partial (incomplete) | `AudioCheck`: picks a playable track or says why there's no sound. TVs decode Dolby more often than phones, so it matters less.                                                                                                                 |
| Player preferences (seek steps, controls timeout, video fit, resume prompt) | Complete   | Complete | Partial (incomplete) | Partial (incomplete) | `seek_back_ms`, `seek_forward_ms`, `controls_timeout_ms`, `video_fit`, `resume_playback`: hard-coded on both TVs.                                                                                                                               |
| Episode queue, next episode, skip intro and playback speed                  | Complete   | Complete | Complete             | Complete             | Learned intros sync via `copy.intros` in the account backup. AVPlay fractional speed may not stick on a real TV.                                                                                                                                |
| Frame-rate matching, tunnelled playback and sound delay                     | Complete   | Complete | Not possible         | Not possible         | Media3 / Android display APIs. Vega’s auto frame-rate APIs need a privilege third-party apps do not get.                                                                                                                                        |
| Live pause and rewind                                                       | Complete   | Complete | Partial (OS-limited) | Partial (OS-limited) | Pause freeze + provider DVR/seekable when offered. Android-style local LiveBuffer / segmenter is not available without a second connection or unsupported native capture.                                                                       |
| Instant and scheduled recording                                             | Complete   | Complete | Partial (OS-limited) | Partial (OS-limited) | Capture stops the picture (players do not tee bytes). Unattended while hidden is blocked by Samsung suspend / Vega media-release rules.                                                                                                         |
| YouTube trailers                                                            | Complete   | Complete | Complete             | Complete             | Tizen opens Samsung YouTube. Vega official WebView embed; Back always exits (`allowSystemKeyEvents` false); Down into YouTube chrome is third-party best-effort ([detail](#trailers-youtube--melvin-2026-12-02-vega-remote-polish-2026-12-03)). |

## System and store

| Feature                                                                          | Android TV    | Fire OS              | Samsung Tizen        | Vega OS              | Gap or restriction                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------- | ------------- | -------------------- | -------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Background refresh or playback while hidden                                      | Complete      | Complete             | Not possible         | Partial (OS-limited) | Tizen consumer web apps are suspended when hidden — refresh/playback while hidden is not possible. Vega: Task Manager refresh on OS 2.0; playback while hidden is not allowed (must release media).                                                                                                     |
| Android picture-in-picture and Back mini player                                  | Complete      | Complete             | Not possible         | Not possible         | Android system PiP / mini player do not exist on these ports; the TV is already the screen.                                                                                                                                                                                                             |
| DLNA cast sender                                                                 | Complete      | Complete             | Not possible         | Not possible         | Tizen: no SSDP/sockets. Vega: RN networking is Fetch/XHR/WebSocket only — no UDP/multicast discovery API ([tv-parity](tv-parity.md) › DLNA). Fire OS path exists, device unverified.                                                                                                                    |
| Google Cast sender from the TV                                                   | Off by design | Not possible         | Not possible         | Not possible         | Tuned skips Cast on Android TV; Fire OS / Tizen / Vega have no Google Cast SDK path.                                                                                                                                                                                                                    |
| System Watch Next and favourites rows                                            | Complete      | Partial (OS-limited) | Complete             | Not possible         | Android TvProvider Watch Next + favourites. Fire: one Tuned recommendation channel (`TvHome`); Amazon catalog CW unavailable. Tizen Smart Hub Personal Preview. Vega: Content Personalization needs catalog IDs.                                                                                        |
| Voice search                                                                     | Complete      | Complete             | Complete             | Complete             | Android/Fire when a recogniser exists (mic hidden otherwise). Tizen: `webapis.voiceinteraction` + SpeechRecognition / TV keyboard (`src/voice.ts`). Vega: no app SpeechRecognizer — mic focuses Search for IME / Alexa STT (`com.amazon.inputmethod.service`). Same catalogue matching as typed search. |
| D-pad focus and translated UI                                                    | Complete      | Complete             | Complete             | Complete             | Screen readers, real remotes and RTL still need device testing.                                                                                                                                                                                                                                         |
| Overscan calibration and appearance settings                                     | Complete      | Complete             | Complete             | Complete             | Calibrate screen, accent and pure black on both ports (`@tuned/shared/tv-calibrate`); theme/dynamic colour/lighter mode still phone-only.                                                                                                                                                               |
| Channel health scans and playback diagnostics                                    | Complete      | Complete             | Complete             | Complete             | Settings › Channel health (scan, hide dead / won't-play / empty events, report, Show again) and App log › Send to Tuned on both ports; one-connection + watching-first; shared `@tuned/shared/channel-scan`.                                                                                            |
| Settings search                                                                  | Complete      | Complete             | Partial (incomplete) | Partial (incomplete) | `SettingsSearch.kt`. Minor while the TV Settings pages stay short.                                                                                                                                                                                                                                      |
| What's new (release notes from the Version row)                                  | Complete      | Complete             | Decision needed      | Decision needed      | `WhatsNewSheet`. The stores update the TV apps; Melvin to decide whether the TVs show it or it is off by design.                                                                                                                                                                                        |
| Smaller settings: recording padding, reminder lead, guide days, refresh interval | Complete      | Complete             | Partial (incomplete) | Partial (incomplete) | `record_padding_minutes`, `reminder_lead_minutes`, `guide_days`, `playlist_refresh_hours`; Vega has the refresh interval only.                                                                                                                                                                          |
| App updates                                                                      | Complete      | Complete             | Complete             | Complete             | Play/GitHub vs Amazon vs Samsung store — each store’s path.                                                                                                                                                                                                                                             |
| Android APK installation                                                         | Complete      | Complete             | Not possible         | Not possible         | Samsung `.wgt` and Vega `.vpkg` only.                                                                                                                                                                                                                                                                   |
| Offline title downloads and phone widgets                                        | Off by design | Off by design        | Off by design        | Off by design        | TV product scope (not an OS ban on every form of local file use).                                                                                                                                                                                                                                       |
| Sleep timer, multiview and live preview                                          | Off by design | Off by design        | Off by design        | Off by design        | Product / one-connection rule. Multiview and live preview would also need a second provider stream.                                                                                                                                                                                                     |

## Outstanding after this re-audit

### Partial (incomplete) — more app work can still close the gap

1. **Full settings sync** for phone-only SettingFields keys (TV-meaningful keys, SharedChannels / SharedCatalog upload, Live filters pin/hide, and accent / pure black already ship; overscan stays device-local).
2. **Vega guide programme search** beyond the session warm ceilings (500 channels / ~2 days).
3. **Tizen guide-grid programme reminders** (live-event reminders already ship while open).
4. **Continue watching Edit / Clear all** on Tizen and Vega.
5. **Guide fixes** (per-channel offset or remap, whole-guide offset, extra guide links).
6. **Stream info pills**, the **silent-channel fallback**, and **player preferences** (seek steps, controls timeout, video fit, resume prompt).
7. **Settings search** and the smaller settings (recording padding, reminder lead, guide days, Samsung refresh interval).
8. **What's new** on the TVs: Melvin to decide.
9. Smaller leftovers: titles with no show in the playlist at all still do not match on Trakt/Simkl import (pending marks cover deferred rows).

### Partial (OS-limited) — closest subset already shipped; Android remainder blocked

1. **Vega local M3U** — paste only (no system file picker).
2. **Reminders while the app is closed** on both ports (Vega already delivers guide + live-event reminders while open).
3. **Vega Audio / in-band CC and caption pipeline** under Amazon URL mode.
4. **Live pause/rewind** beyond provider DVR (no local LiveBuffer).
5. **Recording** that keeps the picture on screen, and capture while the app is hidden.
6. **Vega background playback while hidden** (refresh via Task Manager can ship; playback cannot).
7. **Fire OS system Watch Next / shared Continue Watching** — one Tuned recommendation channel ships (`TvHome`); Amazon's catalog-gated CW row does not.

### Not possible on these ports

1. **Tizen background refresh/playback while hidden** (web app suspended).
2. **Android PiP / Back mini player** APIs on Tizen and Vega.
3. **Frame-rate matching, tunnelling, sound delay** as on Media3.
4. **Tizen DLNA** without socket/SSDP support Tuned can use.
5. **Vega DLNA** without a UDP/multicast (or Amazon discovery) API.
6. **Vega system Continue Watching / launcher rows** — Content Personalization needs Amazon catalog IDs.
7. **Google Cast sender** on Fire OS / Tizen / Vega.
8. **Installing the Android APK** on Tizen or Vega.

### Off by design (not OS)

Sleep timer, multiview, live preview, offline title downloads and phone widgets, Cast-from-TV on Android TV, account-only Premium on non-Play builds.

## Code audit at 628c40d0 (2026-12-03)

Every Android screen (`ui/`), player feature (`player/`) and the 92 keys in `SETTING_FIELDS` were searched for in `tv/shared`, `tv/tizen` and `tv/vega`, counting a feature under another name as present. The gaps above in **Outstanding** items 5 to 8 were not in this record before, nor was the most serious one, `hidden_regions`: it was not among the synced keys in `tv/shared/src/settings-sync.ts` and nothing under `tv/` read it, so countries and languages hidden on the phone still showed on a TV (closed the same day, [Countries and languages](#countries-and-languages-2026-12-03)). The rest are app work, except What's new, which is a product choice.

Being built from this audit: Continue watching Edit / Clear all on both TVs, and guide-grid programme reminders on Samsung. Hidden countries and languages on both TVs is built.

## Changes since the 2026-12-02 inventory

Closed or moved to Complete / usable Partial on both ports (unless noted): local M3U, MAC portals, media servers, instant playlist switch, account backup/settings/catalogue fallback, guide programme search (Vega session warm still Partial incomplete vs Android’s full index), voice search (Tizen VoiceInteraction + SpeechRecognition / keyboard; Vega IME / Alexa into focused Search — no app SpeechRecognizer), Recent + Order favourites, whole-show favourites, Now/Next on Vega, watched marks + new-episode badges, filmography + episode art, Trakt/Simkl history import, Vega channel numbers / flip back, mini guide + start on last channel, live reconnect + backup streams, OpenSubtitles, episode queue / Skip intro / speed, captions/timing/replay/remembered tracks, Tizen trailers, Vega trailer remote polish (Back always exits), Vega adaptive HLS (`.m3u8` MSE), Channel health scans + Send to Tuned, Live filters / pinned and hidden groups, overscan Calibrate screen + accent / pure black, Vega background Task Manager refresh, and OS-limited recording + live pause/rewind. Vega DLNA moved to Not possible (no UDP/multicast API). Skip-intro offsets and lazy history-import episode matching also closed (#512); System Watch Next / launcher favourites rows (Fire Partial OS-limited, Tizen Complete, Vega Not possible).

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

**Built on Tizen and Vega** (shared in `@tuned/shared`: `backup-sync`, `copy-merge`, `cloud-sync`, `settings-sync`, `account-channels`, `catalog-share`):

- **Full backup round-trip** for TV-supported data: pull and join the account backup, push local changes with If-Match retries. Playlists the port can open from the account (Xtream, M3U links, MAC portals and media servers) are merged; local **file** playlists stay off the backup and are **kept in place** on the remote when a phone sent them — they remain device-only, as on Android.
- **Settings sync** for TV-meaningful keys that both ports already expose: `hide_247`, `movie_sort`, `show_sort`, `live_grid` (Tizen `guideGrid` / Vega `liveGrid`), `channel_numbers` (on by default on both ports), `tune_timeout_ms`, `pinned_groups`, `hidden_groups`, `start_on_last_channel`, `auto_reconnect`, `backup_copies`, `auto_play_next`, `skip_intro_ms`, `auto_subtitles`, `accent`, `pure_black`. Overscan calibration (`tv_offset_*` / `tv_zoom`) stays on the device. Caption style (`cc_*`, `audio_language`) still joins on the captions path. Phone-only / device-only SettingFields keys stay on their devices (listed below). A setting changed during a sync run keeps the newer local choice.

- **SharedChannels upload** after every successful playlist refresh when signed in (Xtream / M3U links only, as on Android): gzip via fflate (Tizen) or pako (Vega), fingerprint gate, day → 12h → none guide degrade, progress on the refresh step and Try again on failure.
- **SharedCatalog upload** with the backup run / Back up now (movies and show cards), matching Android's CloudSyncWorker — not after every Live TV-only refresh.
- **Shared-catalogue fallback**: when the first playlist download fails (or the cold-start refresh has never succeeded), Live TV is filled from `GET /api/account/channels` when a copy exists, with feedback and a later provider retry. No second stream is opened.
- **Back up now** in Settings, with a spinner and how it ended (as Android's "Backing up…").

**Hard gaps / closest subset:**

| Android                                                          | Tizen / Vega                                                                                                                      | Why                                                                                                   |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Every `SettingFields` key                                        | TV-meaningful keys above; captions via captions sync; phone chrome and device-only keys left alone; overscan stays device-local   | Do not invent PiP, mini player, theme, phone gestures or hardware-only choices on a TV                |
| Prefer account copy **before** the first provider URL on restore | Prefer on **failure** of the first download (and still run a later refresh)                                                       | Same outcome when the provider is down; avoids blocking first paint when a local cache already exists |
| Full day of guide in every SharedChannels upload                 | Tizen uploads IndexedDB guide; Vega uploads what is already in memory (list + grid). Too-big copies still degrade as Android does | Fire sticks do not keep a full multi-day guide on disk the way Tizen IndexedDB does                   |

**Device-only / phone-only SettingFields keys** (never applied or invented on Tizen/Vega; `DEVICE_ONLY_SETTING_KEYS` in `settings-sync`): theme, dynamic colour, lighter mode, warm next screens, picture-in-picture, mini player, background play, media buttons, player gestures, landscape playback, pull to refresh, app shortcuts, always-show scrollbar, unmetered-only, check updates, usage stats, auto report, audio delay, tunnelled playback, load episodes on open, skip hidden at import, last tab, seen regions, last-sync bookkeeping, profile mirrors. TV overscan (`tv_offset_*`, `tv_zoom`) is backed up on Android TV but stays device-local on the ports; `accent` and `pure_black` sync with the account.

Profiles, lists, favourites, history, Trakt/Simkl and follows already used the backup; this change adds the CopyMerge-style join, settings, SharedChannels / SharedCatalog upload, catalogue fallback and Back up now. Instant multi-playlist switching is covered above.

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

## Live TV filters, pinned groups and hidden groups (2026-12-03)

Android TV's Live TV Filters sheet (`LiveFilters` / `LiveQuick`), pinned category chips (`PinnedGroups`) and hidden groups (`HiddenGroups`) were Partial (incomplete) on both TV ports — only Settings › Hide adult / Hide 24/7 existed. That gap is closed for app work (not OS-blocked).

| Behaviour                                                                 | Android TV                           | Samsung Tizen                                                                                      | Vega OS                                                                                                   |
| ------------------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Country / language / type / quality / on now / guide / catch-up / watched | Yes (`LiveQuick`, Room tags)         | **Complete** — Filters chip + sheet; in-memory match via `@tuned/shared/live-filters`              | **Complete** — Filters row + panel; same shared matchers; region from channel/category name (`regionTag`) |
| Filters stay until changed, per profile                                   | Yes (`BrowseFilterStore`)            | **Complete** — device-only `browse_filters[.profile]`                                              | **Complete** — same key shape on the stick                                                                |
| Pin to the front (≤5 per tab) / Hide this group                           | Yes                                  | **Complete** — chips beside the chosen group; Settings › Hidden groups                             | **Complete** — Pin / Hide under the category list; Settings can unhide                                    |
| Adult quick filter                                                        | Behind parental PIN; never persisted | Same (needs adult unlocked); never persisted                                                       | Same when adult categories are shown                                                                      |
| Shared modules                                                            | `:core`                              | `@tuned/shared/live-filters`, `/pinned-groups`; `pinned_groups` / `hidden_groups` in settings-sync | Same                                                                                                      |

**Honest leftover:** guide-backed "On now" genre offers are warmer when short EPG rows are already loaded (Vega list rows / Tizen now-and-next); without that, topic / country / language / quality / catch-up / watched / guide still apply. Hidden **countries** (`hidden_regions`) are Settings › Countries and languages on both TVs since 2026-12-03 (below), and the sheet only offers countries that aren't hidden there.

## Countries and languages (2026-12-03)

Android's Settings › Countries and languages (`hidden_regions`, [playlist](playlist.md)) was ignored by both TV ports, so a country hidden on the phone still showed on a Samsung or Vega TV. Both now read and write it like any other synced setting, and Android TV's page is on both.

| Behaviour                                                                                                             | Android TV                                               | Samsung Tizen                                                                          | Vega OS                                                                 |
| --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `hidden_regions` from and to the account backup                                                                       | Yes                                                      | **Complete** (`@tuned/shared/settings-sync`)                                           | **Complete** (same)                                                     |
| Hidden countries, languages and No country left out everywhere                                                        | Live TV, Movies, Shows, search, guide, scan, filmography | **Complete** — `visibleItems` (lists, search, guide, auto-tune, filmography)           | **Complete** — `shown()` (lists, search, guide, auto-tune, filmography) |
| EN follows the English-speaking countries                                                                             | `RegionLanguages.effectiveHidden` over `seen_regions`    | **Complete** — `@tuned/shared/regions`, seen from the TV's own catalogue               | **Complete** — same                                                     |
| Live Filters offers only countries that aren't hidden                                                                 | Yes                                                      | **Complete**                                                                           | **Complete**                                                            |
| Settings › Countries and languages (languages, countries A to Z with counts, No country, search, Show all / Hide all) | Yes                                                      | **Complete** — lazy screen and copy (`regions-copy.ts`), outside the first-paint chunk | **Complete** — `RegionsScreen`                                          |

**Honest leftovers:** `seen_regions` stays on each device, as on Android, so a TV reads it from its own catalogue (every region it has loaded this session on Samsung, the current lists on Vega). Vega reads a stream's country from the leading tag of its name or category (`regionTag`), not Android's full `Regions.detect` (no `tvg-country`, trailing brackets or written-out names), so a stream Android places by those shows under No country on Vega. Android's rule that a newly found country follows what most known ones do (`NewRegions`) runs on the phone and reaches the TVs through the backup; the TVs don't settle new countries themselves. Country names come from the TV's `Intl` when it has it, else English.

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

| Behaviour                                 | Android TV                     | Samsung (Tizen)                                           | Vega                                                              |
| ----------------------------------------- | ------------------------------ | --------------------------------------------------------- | ----------------------------------------------------------------- |
| Cast OK → person page                     | Yes                            | Yes                                                       | Yes                                                               |
| Credits oldest first; talk/news left out  | Yes (`Filmography`)            | Yes (`@tuned/shared/tmdb` `orderCredits`)                 | Same shared helpers                                               |
| Playlist titles marked and openable       | Yes (Room FTS + match)         | Yes (in-memory search + `creditMatches`)                  | Yes                                                               |
| "In your playlist" chip                   | Yes                            | Yes                                                       | Yes                                                               |
| Person cache 30 days                      | Yes (`person\|id` in metadata) | Yes (`tmdb.person.*` store)                               | Yes                                                               |
| Episode 16:9 still, season on screen only | Yes                            | Yes                                                       | Yes                                                               |
| Provider image under TMDB still           | Yes (`episode.logo`)           | Yes (`Item.logo`)                                         | Yes when Xtream sends `movie_image` / cover; otherwise plain tile |
| Hidden countries / groups on filmography  | Yes                            | Visible-playlist filter (adult / 24/7 / hidden countries) | Same as Tizen                                                     |

**Hard gaps:** Vega M3U deferred episodes rarely carry a provider still, so the plain tile is common until TMDB answers. Trailers stay as documented below (Vega WebView embed; Tizen opens the YouTube app) and do not block filmography or artwork.

## Whole-guide programme-title search (2026-12-02)

Android's Search everything has an **In the guide** section ([playlist](playlist.md) › Whole-guide search): titles on now or in the next 7 days, every typed word by its start, soonest first, up to 40, each on its best channel. A hit on now plays the channel; a later one opens that channel's guide.

**Built on both TV apps** (Melvin, 2026-11-27: feature complete with Android). Search uses `@tuned/shared/guide`'s `searchGuideProgrammes` over the guide already on the device — nothing waits on the network for the query. Matching is the same word-start rules as `@tuned/shared/search`. Results sit in an **In the guide** section under channels; on now plays through the one connection, a later hit opens Live TV as the guide grid focused on that programme (All channels), where the reminder bell and catch-up already are. Strings are in every TV language in the same pull request.

**Vega Xtream session warm (2026-12-03).** Android indexes the whole guide in Room; Tizen keeps it in IndexedDB. Vega still cannot hold a whole huge playlist's EPG on the stick, but Search no longer depends on scrolled grid rows alone: opening Search warms missing Xtream guides into the same session cache the grid uses (`get_simple_data_table`, two at once, progress on screen, Try again on failure), capped at **500** visible channels (`MAX_SEARCH_GUIDE_ROWS`), and short EPG already loaded for list rows is searched immediately while that warm runs. A link or media-server guide is still the one-session file. Each warmed channel keeps the grid's window (about two hours back, or catch-up depth, through **2 days** ahead — not Android's full 7-day index). Beyond 500 channels, or past that 2-day window, titles stay out until those rows are scrolled into the grid. Matching and navigation match Android; the hard ceilings are stick memory, not the OS.

## Voice search (2026-12-03)

Android and Fire OS fill Search from the device's speech recogniser when one exists, and hide the mic when none does ([TV](tv.md) › Search boxes and the remote). Matching is the same as typed search (and guide search where that section appears).

| Behaviour                                         | Android / Fire OS                 | Samsung (Tizen)                                                                                                                                                  | Vega                                                                                                                                                          |
| ------------------------------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mic beside Search; focus lands on it when present | Yes (`VoiceSearch`, inline on TV) | Yes (`src/voice.ts`); SpeechRecognition when the TV has it, else the TV keyboard's dictation mic                                                                 | Yes — mic focuses the search field so the stick keyboard / Alexa remote mic can dictate into it (`com.amazon.inputmethod.service` already in `manifest.toml`) |
| Remote / assistant mic while the app is open      | System recogniser                 | Yes on Tizen 6.0+ via `webapis.voiceinteraction` (`onsearch` → Search with `SEARCH_TERM_UTTERANCE`); privilege `voicecontrol`; older TVs degrade without the API | Hold the Alexa / mic button with Search focused; words go into the TextInput through the system IME                                                           |
| Hide / degrade when the OS has no recogniser      | Mic hidden                        | Mic still opens the TV keyboard where SpeechRecognition is missing; VoiceInteraction is a no-op off-TV and on 2020 sets without the plugin                       | No app-level `SpeechRecognizer` (Amazon confirmed for Vega OS); no fake listening spinner — the supported path is keyboard / Alexa STT only                   |
| Same catalogue + guide matching as text search    | Yes                               | Yes                                                                                                                                                              | Yes (guide coverage still as above for Xtream)                                                                                                                |

**Hard gap on Vega:** there is no app-controlled speech-to-text API equivalent to Android's `SpeechRecognizer`. Closing the earlier Partial (incomplete) gap means wiring the OS-supported path (focused TextInput + IME / Alexa), not inventing an in-app recogniser.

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

## Trailers (YouTube) — Melvin 2026-12-02 (Vega remote polish 2026-12-03)

Android opens a compatible YouTube handler (`Intent.ACTION_VIEW` on `https://www.youtube.com/watch?v=…`; [player](player.md)). Tuned never downloads YouTube AV into Media3, AVPlay or Vega's W3C player (YouTube's terms and store review).

| Platform            | Status   | How                                                                                                                                                                                                                                                                                                                                                                                     | Why / Missing                                                                                                                                                                                                                                   |
| ------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Android**         | Complete | External open (YouTube app or browser)                                                                                                                                                                                                                                                                                                                                                  | Same as phone.                                                                                                                                                                                                                                  |
| **Vega**            | Complete | YouTube's official embed in `@amazon-devices/webview`, Tuned site as `Referer`; Trailer stops any IPTV stream first; on-screen **Back** is filled and takes start focus; the WebView is focusable so Cartesian **Down** can enter it; stick **Back** stays with Tuned (`allowSystemKeyEvents={false}` so the WebView never swallows it) and returns to the title page ([vega](vega.md)) | Vega has no YouTube app to hand off to. A custom player that fetches YouTube's files is ruled out. YouTube's own on-page chrome D-pad is third-party best-effort once focus is in the WebView — not required for Complete (exit is guaranteed). |
| **Samsung (Tizen)** | Complete | Trailer on a movie or show page launches Samsung's YouTube app through `application.launch` / `launchAppControl` (Cobalt id `com.samsung.tv.cobalt-yt`, PAYLOAD `#watch?v=…&launch=launcher`, then a watch URL, then a plain launch). Privilege already in `config.xml`. Browser harness opens the watch URL in a new tab. Hidden when TMDB has no trailer id. ([tizen](tizen.md))      | An in-app iframe embed would need YouTube's scripts on Chromium 69 and a looser CSP; handing off to the official app matches Android and stays inside YouTube/OS rules.                                                                         |

### Vega remote path (Fire TV stick)

Tuned-controlled behaviour is Complete by design (no OS block):

1. Open a movie or show whose TMDB page has a trailer → Trailer is focusable with the remote.
2. OK on Trailer → IPTV (if any) stops, embed fills the screen, autoplay starts when the stick's network allows.
3. Remote **Back** or OK on Tuned's **Back** button (start focus) → returns to the same title page (not Home). The WebView must not take system Back (`trailerAllowSystemKeyEvents = false`); Amazon would otherwise consume Back inside the embed even when the page ignores it.
4. **Down** from Back moves focus into the WebView (focusable; Cartesian spatial nav) so OK / left / right can reach YouTube's chrome when the stick allows it. That chrome is YouTube's UI — stick-only best-effort, not a Tuned control surface. If it swallows arrows, Back (remote or on-screen) still closes the trailer.

Smoke on Melvin's stick in developer mode (`vega run-app` from the `.vpkg`) still confirms autoplay and network; it is not a parity blocker.

## Overscan calibration and Appearance (2026-12-03)

Android TV's Settings › Appearance › **Calibrate screen** shifts and scales the overscan margin (`tv_offset_x` / `tv_offset_y` / `tv_zoom` into `TvSafeArea`), and Appearance also offers accent colour and pure black ([TV](tv.md), [branding](branding.md)). Both ports previously kept a fixed safe margin and a hard-coded dark look.

| Behaviour                        | Android TV                                                    | Samsung (Tizen)                                                                                         | Vega                                                                                   |
| -------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Default safe margin              | 12 dp sides, 16 dp top/bottom                                 | Same (CSS vars from `@tuned/shared/tv-calibrate`, 2 px per dp on the 1920×1080 canvas)                  | Same (`AppearanceProvider` → `Screen` padding)                                         |
| Calibrate screen                 | L-marks + move/stretch sliders; saves as you go; Reset / Done | Yes                                                                                                     | Yes (left/right on a focused row steps; up/down leave the row)                         |
| Calibration persistence          | Backed up with the Tuned account                              | **Device-local** (each TV crops differently); not joined from the account backup                        | Same as Samsung                                                                        |
| Backdrop bleed into the margin   | `bleedIntoTvMargin`                                           | Screen background/glow fills the canvas; content keeps the calibrated padding                           | Glow/backdrop on a full-bleed layer; content inset                                     |
| Accent colour                    | Seven accents; violet free, others Premium                    | Yes; synced via `accent`                                                                                | Yes; synced via `accent`                                                               |
| Pure black                       | OLED true black                                               | Yes; synced via `pure_black`                                                                            | Yes; synced via `pure_black`                                                           |
| Theme / dynamic colour / lighter | Theme, wallpaper colours, lighter mode, warm next screens     | Dark-only (no light theme); no Material You; no lighter/warm (no matching animation/prefetch stack yet) | Same                                                                                   |
| Player                           | Full screen, not calibrated                                   | Full screen, not calibrated                                                                             | Full screen; player overlays keep the default 12/16 SAFE, not the calibrated UI margin |

Shared math and accent swatches live in `@tuned/shared/tv-calibrate`. Accent and pure black join the account backup through `settings-sync` with the other TV-meaningful keys.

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
| **Fire OS**       | Partial (OS-limited) | One Fire TV recommendation / PreviewChannel row: continue-watching as `TYPE_CLIP`, favourite live channels as `TYPE_CHANNEL` (`TvHome`; minSdk 26). In-app Continue watching unchanged.                                                                | System Watch Next TvProvider is usually absent on Fire OS. Amazon's shared Continue Watching row needs Content Personalization + catalog integration (partner / `cdf_id` only) — not available for an IPTV playlist. Nothing fake is published. |
| **Samsung Tizen** | Complete             | Smart Hub Personal Preview: Continue watching + Favourites sections via background service `TunedPlayr.Tuned.service` and `webapis.preview.setPreviewData` (`tv/tizen/src/hub-preview.ts`, `public/service/service.js`). Tile OK resumes into the app. | Samsung's internal ContinueWatchingService is not a public third-party API; Smart Hub Preview is the documented equivalent.                                                                                                                     |
| **Vega OS**       | Not possible         | In-app Continue watching only                                                                                                                                                                                                                          | Vega Content Personalization Watch Activity requires Amazon catalog content IDs. Tuned never invents catalog entries or a fake home row.                                                                                                        |

One stream connection is unchanged: launcher cards only open play intents; nothing prefetches.

## Channel health scans and playback diagnostics (2026-12-03)

Ported Android's Settings › Channel health and TV-style Logs › Send to Tuned ([channel-scan](channel-scan.md), [diagnostics](diagnostics.md)).

| Piece                                                                       | Android        | Tizen                              | Vega |
| --------------------------------------------------------------------------- | -------------- | ---------------------------------- | ---- |
| Scan every live channel, one at a time, with real progress / ETA            | Yes            | Yes (`@tuned/shared/channel-scan`) | Yes  |
| Blame rules (internet / server / other channels; two scans six hours apart) | Yes            | Yes                                | Yes  |
| Hide dead / won't-play / empty event slots; Show again; sports never hidden | Yes            | Yes                                | Yes  |
| Pauses while watching (one connection)                                      | Yes            | Yes                                | Yes  |
| App log › Send to Tuned (no typing; scrubbed log + device details)          | Yes on TV Logs | Yes                                | Yes  |

Neither TV has ConnectivityManager: internet checks use a short account or site fetch. Report a problem with a typed message stays phone-only.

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
