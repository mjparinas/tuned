# TV parity

Where Samsung (Tizen) and Vega should match Android TV, and any intentional gaps. The feature table in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27) is the checklist; this file holds the decisions behind rows that need more than a Yes/No.

## Instant playlist switching (Melvin, 2026-12-02)

Melvin's rule: "Opening the app shows channels from the cache at once; nothing waits on the network." The same applies when switching to another saved playlist on a TV ([onboarding](onboarding.md#instant-switching-back), [speed](speed.md)).

**Android** (`PlaylistSession` + `PlaylistCache`): leaving a playlist copies its Room tables aside (newest 3 copies); opening one that has a copy restores it at once and refreshes in the background.

**Samsung (Tizen)**: IndexedDB already stores each playlist's items and guide under that playlist's id and generation. Switching used to clear only the in-memory maps, so the next paint could flash empty or the previous playlist until the read finished, and no refresh ran. Now `switchPlaylist` warms Live TV, Movies and Shows (and the guide) from IndexedDB for the target before bumping `libraryVersion`, then starts a background refresh with progress on Live TV and in Settings. A playlist never downloaded yet (`gen === 0`) still opens `FirstLoad`. A failed refresh leaves the on-device generation visible.

**Vega OS**: the stick previously kept only the open playlist's lineup and library, so Use always re-downloaded. Now each playlist keeps its own catalogue under its id (the first playlist's id `current` keeps the unscoped keys older sticks already had). Switching loads that catalogue at once, paints Live TV, and refreshes in the background with the existing progress UI; a miss still uses the first-download screen. The newest **3** catalogues are kept (`@tuned/shared/playlist-switch`, same count as Android's `PlaylistCache.KEEP`) because a Fire TV stick's storage is small; switching back to a pruned playlist downloads again. Removing a playlist drops its catalogue; signing out clears all.

Shared plan only: `playlistOpenPlan` / `copiesToKeep` in `@tuned/shared/playlist-switch`. Each app owns its storage.
