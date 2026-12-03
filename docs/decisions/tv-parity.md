# TV parity (Android TV ↔ Samsung ↔ Vega)

Where the Samsung (`tv/tizen/`) and Vega (`tv/vega/`) apps match Android TV, and where a hard OS or platform gap forces a smaller subset. The feature table in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27) is the overview; this file records gaps for Recent channels, Favourites order (Melvin, 2026-12-02), and live reconnect / backup copies (2026-12-02).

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
