# TV parity (Android TV ↔ Samsung ↔ Vega)

Where the Samsung (`tv/tizen/`) and Vega (`tv/vega/`) apps match Android TV, and where a hard OS or platform gap forces a smaller subset. The feature table in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27) is the overview; this file records gaps for Recent channels, Favourites order, episode player controls, and local M3U file import (Melvin, 2026-12-02).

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

**Gap:** none material for the remote. Whole-show favourites still stay on the TV until Android's whole-show sync is fully mirrored; order for those ids stays local, as before.

## Episode queue, Skip intro and playback speed

| Behaviour                                               | Android TV                       | Samsung                                      | Vega                 |
| ------------------------------------------------------- | -------------------------------- | -------------------------------------------- | -------------------- |
| Sibling episode queue; Next episode in last 10% (≤90 s) | Yes (Media3 playlist)            | Yes (`@tuned/shared/episode-queue`)          | Yes                  |
| Auto-play next episode (Settings)                       | Yes                              | Yes                                          | Yes                  |
| Skip intro (Settings length + learned per show)         | Yes (`IntroSkip` / `IntroStore`) | Yes (`@tuned/shared/intro`, KV on the TV)    | Yes                  |
| VOD playback speed 0.25×–2×; not live                   | Yes (Media3)                     | Yes (UI); AVPlay may refuse fractional rates | Yes (`playbackRate`) |
| Learned intros sync with the Tuned account              | Yes (`IntroStore` in sync copy)  | No (local on the TV)                         | No                   |

**Gap:** learned intros stay on each TV and do not sync through the account yet. Samsung's AVPlay `setSpeed` is integer-oriented; fractional Android rates may not stick on a real TV (the harness uses full `playbackRate`).

## Local M3U playlist file (2026-12-02)

Android and Fire OS: Welcome / Add playlist › **Playlist file** picks an `.m3u` / `.m3u8`, copies it into `files/playlists/`, refuses text that doesn't look like M3U (`#EXTM3U` or `#EXTINF`), refreshes from that copy, and never syncs file playlists to other devices ([onboarding](onboarding.md)).

**Samsung Tizen** (Chromium 69 web app): the same option on the manual sign-in form. The OS file picker is HTML `<input type="file">` (Samsung documents this for TV apps; USB and other storages the TV exposes appear there). Tuned reads the pick, validates it, and stores the text under a stable kv id so a later refresh never needs the USB path. Shared rules live in `@tuned/shared` (`fileLogin`, `looksLikeM3u`, `loadPlaylist` with `readLocal`).

**Vega OS** (React Native for Vega): Amazon's app sandbox only exposes `/pkg`, `/data`, `/tmp` and `/proc/self` — there is **no system document picker and no USB browse API** for third-party apps (`@amazon-devices/kepler-file-system`). The closest workable import is pasting the `.m3u` contents on the **Playlist file** tab; Tuned validates and stores a copy under `tuned:playlist-file:<id>`, and refresh re-reads that copy. Prefer a playlist **link** when the provider gives one; phone handoff still omits file playlists, as on Android.

MAC portal and media-server (Plex / Jellyfin / Emby) remain out of scope on both TV apps until separately decided.
