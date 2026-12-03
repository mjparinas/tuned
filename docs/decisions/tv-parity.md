# TV parity (Samsung Tizen and Vega beside Android TV)

Where the Samsung (`tv/tizen/`) and Vega (`tv/vega/`) apps match Android TV, and where a remote or OS forces a smaller subset. The living feature table stays in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27); this file holds the gaps that need a sentence, not a Yes/No cell (Melvin, 2026-12-02).

## In-player mini guide and start on the last channel (2026-12-02)

Ported from Android TV's `MiniGuide` and Settings › Start on the last channel ([player](player.md), [tv](tv.md)).

| Behaviour                           | Android TV                                       | Samsung Tizen                                                    | Vega OS                                                                                                    |
| ----------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Open mini guide while live TV plays | Guide or Menu; Channels tool                     | Guide key (`458`); Channels in the top row                       | Menu key (Fire remotes have no Guide or Info); Channels when controls show                                 |
| Overlay                             | Category queue, logos, now from Room             | Current play list, logos, now from cached XMLTV                  | Visible category list, logos, now from session guide cache                                                 |
| OK / Back                           | OK tunes (one connection); Back dismisses        | Same                                                             | Same                                                                                                       |
| Start on last channel               | Setting off by default; waits for Who's watching | Same; `@tuned/shared/last-channel` keyed by playlist and profile | Same; migrates the older global `tuned:lastChannel` once into the keyed slot                               |
| Flip back (previous channel)        | Last-channel remote key / tool                   | Samsung `previousChannel` key (session `previous` on the player) | Session `ChannelTrail` in the model (no dedicated Fire remote key; trail is ready for a later key or tool) |

**Hard gaps**

- **Fire / Vega remotes have no Guide key.** Menu opens the mini guide on live TV (same choice as Android's Fire TV build in [tv](tv.md#fire-tv)). Info still shows the controls only.
- **No picture-in-picture or mini player outside the overlay** on either TV port (ruled out or platform-limited; [scope](scope.md)).
- **Guide titles in the overlay never block on the network.** Samsung reads programmes already on the TV; Vega uses what the session has already fetched for the playing category. Empty "now" lines are fine until a later guide fill.

Persistence helpers live in `@tuned/shared/last-channel` (`LastChannels`, `ChannelTrail`, `resolveStartChannel`, `startsOnLastChannel`) so playlist and profile switches stay coherent and channel-numbers / previous-channel work does not fork a second store.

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
