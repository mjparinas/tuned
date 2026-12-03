# TV parity (Android TV ↔ Samsung ↔ Vega)

Where the Samsung (`tv/tizen/`) and Vega (`tv/vega/`) apps match Android TV, and where a hard OS or platform gap forces a smaller subset. The feature table in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27) is the overview; this file records gaps for Recent channels, Favourites order, episode player controls, and recording (Melvin, 2026-12-02).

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

## Instant and scheduled recording

| Behaviour                                   | Android TV          | Samsung                                                                            | Vega                                                                                                          |
| ------------------------------------------- | ------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Instant record of the live stream (MPEG-TS) | Yes (Media3 tee)    | Partial (`@tuned/shared/recording`); takes the one connection (picture stops)      | Same as Samsung                                                                                               |
| Scheduled recording while the app is open   | Yes                 | Yes                                                                                | Yes                                                                                                           |
| Unattended / while hidden                   | Yes (OS scheduling) | Alarm relaunch into the foreground only; no capture while the web app stays hidden | Optional short headless chunks (~5 min) when a Task Manager module is wired; continuous unattended is Partial |
| Premium gate                                | Yes                 | Yes                                                                                | Yes                                                                                                           |

**Gap:** native AVPlay and W3C Media do not expose stream bytes for a tee, so instant capture on the ports takes the one connection and stops the picture. Samsung suspends hidden consumer TV web apps; the Alarm API can relaunch Tuned for a due window but cannot record while the app stays hidden. Vega 2.0 periodic tasks can append short background chunks when wired; they are not continuous unattended capture. [Samsung Alarm API](https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/alarm-api.html), [Vega 2.0 release notes](https://developer.amazon.com/docs/vega/2.0/vega-release-notes).
