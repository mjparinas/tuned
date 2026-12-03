# TV parity

Where Samsung Tizen and Vega stand beside Android TV for features that ship on all three. The full matrix lives in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27); this file records gaps and the closest workable subset when a port can't match Android exactly.

## Actor filmography and episode artwork (Melvin, 2026-12-02)

Android TV: cast on title pages → person route; filmography oldest first with playlist marking; show episode rows use TMDB 16:9 stills (`tmdb_seasons`, season on screen only). See [people](people.md) and [player](player.md) / [tv](tv.md) for the show page.

| Behaviour                                 | Android TV                     | Samsung (Tizen)                                                   | Vega                                                              |
| ----------------------------------------- | ------------------------------ | ----------------------------------------------------------------- | ----------------------------------------------------------------- |
| Cast OK → person page                     | Yes                            | Yes                                                               | Yes                                                               |
| Credits oldest first; talk/news left out  | Yes (`Filmography`)            | Yes (`@tuned/shared/tmdb` `orderCredits`)                         | Same shared helpers                                               |
| Playlist titles marked and openable       | Yes (Room FTS + match)         | Yes (in-memory search + `creditMatches`)                          | Yes                                                               |
| "In your playlist" chip                   | Yes                            | Yes                                                               | Yes                                                               |
| Person cache 30 days                      | Yes (`person\|id` in metadata) | Yes (`tmdb.person.*` store)                                       | Yes                                                               |
| Episode 16:9 still, season on screen only | Yes                            | Yes                                                               | Yes                                                               |
| Provider image under TMDB still           | Yes (`episode.logo`)           | Yes (`Item.logo`)                                                 | Yes when Xtream sends `movie_image` / cover; otherwise plain tile |
| Hidden countries / groups on filmography  | Yes                            | Visible-playlist filter (adult / 24/7); no per-country hide on TV | Same as Tizen                                                     |

**Hard gaps:** neither TV app has Android's full hidden-country filters on the person page (TV Settings hide adult and 24/7 only). Vega M3U deferred episodes rarely carry a provider still, so the plain tile is common until TMDB answers. Trailers stay as before (Vega WebView; Tizen none) and do not block filmography or artwork.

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
