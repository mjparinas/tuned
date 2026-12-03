# TV parity (Samsung Tizen and Vega OS beside Android)

The living checklist of which Android features each TV app has is the table in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27). This file records **platform limits** and how Tuned still ships the closest workable path when a TV OS cannot match Android one-for-one.

## Local M3U playlist file (2026-12-02)

Android and Fire OS: Welcome / Add playlist › **Playlist file** picks an `.m3u` / `.m3u8`, copies it into `files/playlists/`, refuses text that doesn't look like M3U (`#EXTM3U` or `#EXTINF`), refreshes from that copy, and never syncs file playlists to other devices ([onboarding](onboarding.md)).

**Samsung Tizen** (Chromium 69 web app): the same option on the manual sign-in form. The OS file picker is HTML `<input type="file">` (Samsung documents this for TV apps; USB and other storages the TV exposes appear there). Tuned reads the pick, validates it, and stores the text under a stable kv id so a later refresh never needs the USB path. Shared rules live in `@tuned/shared` (`fileLogin`, `looksLikeM3u`, `loadPlaylist` with `readLocal`).

**Vega OS** (React Native for Vega): Amazon's app sandbox only exposes `/pkg`, `/data`, `/tmp` and `/proc/self` — there is **no system document picker and no USB browse API** for third-party apps (`@amazon-devices/kepler-file-system`). The closest workable import is pasting the `.m3u` contents on the **Playlist file** tab; Tuned validates and stores a copy under `tuned:playlist-file:<id>`, and refresh re-reads that copy. Prefer a playlist **link** when the provider gives one; phone handoff still omits file playlists, as on Android.

MAC portal and media-server (Plex / Jellyfin / Emby) remain out of scope on both TV apps until separately decided.
