# TV parity (Android TV ↔ Samsung ↔ Vega)

Where the Samsung (`tv/tizen/`) and Vega (`tv/vega/`) apps match Android TV, and where a hard OS or platform gap forces a smaller subset. The feature table in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27) is the overview; this file records gaps for Recent channels, Favourites order, channel numbers / flip back, and episode player controls (Melvin, 2026-12-02).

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

## Channel numbers and previous channel on Vega (2026-12-02)

**Decided** (from the TV parity audit): Vega matches Android TV's channel numbers and flip back ([TV](tv.md#channel-numbers-and-flip-back-2026-11-17-from-the-app-audit)).

- **Settings › Channel numbers** (on by default): numbers show beside Live TV rows and on the guide grid's channel column; the player banner shows the number when the setting is on.
- **Digit jump**: number keys (`num_0`…`num_9` from Kepler) gather up to five digits and jump 1.5 seconds after the last digit (`@tuned/shared/channel-dial`, matching Android's `RemoteKeys` / `ChannelDial`). The jump uses the filtered live list (kids, hide adult, hide 24/7), so a hidden channel can't be opened by number. Out of range flashes "No channel N". Digits still work when the setting is off; the setting only controls display.
- **Flip back**: the model remembers the last distinct live channel; the player's **Last channel** button (when controls are up) and any remote event named `last_channel` / `previous_channel` / `channel_last` flip through the one connection.

### Remote / OS gaps on Vega sticks

- Many Fire TV / Vega stick remotes have **no number pad**. Digit jump works when Kepler delivers `num_*` (a remote with digits, or the browser preview's number keys). There is no on-screen number pad for channel entry (the PIN pad stays for profiles only).
- Many stick remotes also have **no dedicated last-channel key**. Flip back is always available as the on-screen **Last channel** control while live controls show; if the OS maps Android's `KEYCODE_LAST_CHANNEL` (229) into a Kepler event, those names above are handled too.

Samsung already had channel numbers and flip back; this change is Vega-only plus the shared dial helpers.

## Episode queue, Skip intro and playback speed

| Behaviour                                               | Android TV                       | Samsung                                      | Vega                 |
| ------------------------------------------------------- | -------------------------------- | -------------------------------------------- | -------------------- |
| Sibling episode queue; Next episode in last 10% (≤90 s) | Yes (Media3 playlist)            | Yes (`@tuned/shared/episode-queue`)          | Yes                  |
| Auto-play next episode (Settings)                       | Yes                              | Yes                                          | Yes                  |
| Skip intro (Settings length + learned per show)         | Yes (`IntroSkip` / `IntroStore`) | Yes (`@tuned/shared/intro`, KV on the TV)    | Yes                  |
| VOD playback speed 0.25×–2×; not live                   | Yes (Media3)                     | Yes (UI); AVPlay may refuse fractional rates | Yes (`playbackRate`) |
| Learned intros sync with the Tuned account              | Yes (`IntroStore` in sync copy)  | No (local on the TV)                         | No                   |

**Gap:** learned intros stay on each TV and do not sync through the account yet. Samsung's AVPlay `setSpeed` is integer-oriented; fractional Android rates may not stick on a real TV (the harness uses full `playbackRate`).
