# TV parity (Android TV ↔ Samsung ↔ Vega)

Where the Samsung (`tv/tizen/`) and Vega (`tv/vega/`) apps match Android TV, and where a hard OS or platform gap forces a smaller subset. The feature table in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27) is the overview; this file records gaps and shared rules that need more than a Yes/No (instant playlist switching, Recent channels, Favourites order, and episode player controls; Melvin, 2026-12-02).

## Instant playlist switching (Melvin, 2026-12-02)

Melvin's rule: "Opening the app shows channels from the cache at once; nothing waits on the network." The same applies when switching to another saved playlist on a TV ([onboarding](onboarding.md#instant-switching-back), [speed](speed.md)).

**Android** (`PlaylistSession` + `PlaylistCache`): leaving a playlist copies its Room tables aside (newest 3 copies); opening one that has a copy restores it at once and refreshes in the background.

**Samsung (Tizen)**: IndexedDB already stores each playlist's items and guide under that playlist's id and generation. Switching used to clear only the in-memory maps, so the next paint could flash empty or the previous playlist until the read finished, and no refresh ran. Now `switchPlaylist` warms Live TV, Movies and Shows (and the guide) from IndexedDB for the target before bumping `libraryVersion`, then starts a background refresh with progress on Live TV and in Settings. A playlist never downloaded yet (`gen === 0`) still opens `FirstLoad`. A failed refresh leaves the on-device generation visible.

**Vega OS**: the stick previously kept only the open playlist's lineup and library, so Use always re-downloaded. Now each playlist keeps its own catalogue under its id (the first playlist's id `current` keeps the unscoped keys older sticks already had). Switching loads that catalogue at once, paints Live TV, and refreshes in the background with the existing progress UI; a miss still uses the first-download screen. The newest **3** catalogues are kept (`@tuned/shared/playlist-switch`, same count as Android's `PlaylistCache.KEEP`) because a Fire TV stick's storage is small; switching back to a pruned playlist downloads again. Removing a playlist drops its catalogue; signing out clears all.

Shared plan only: `playlistOpenPlan` / `copiesToKeep` in `@tuned/shared/playlist-switch`. Each app owns its storage.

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
