# TV parity (Samsung Tizen and Vega beside Android)

**What.** Where the Samsung (`tv/tizen/`) and Vega (`tv/vega/`) apps stand beside the Android TV app, and any hard OS or data gaps. The feature-by-feature table lives in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27); this file records decisions and gaps that don't fit a Yes/No cell (filmography and episode artwork, Recent channels, Favourites order, episode player controls, and whole-guide programme search; Melvin, 2026-12-02). Update both in the same pull request.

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

## Whole-guide programme-title search (2026-12-02)

Android's Search everything has an **In the guide** section ([playlist](playlist.md) › Whole-guide search): titles on now or in the next 7 days, every typed word by its start, soonest first, up to 40, each on its best channel. A hit on now plays the channel; a later one opens that channel's guide.

**Built on both TV apps** (Melvin, 2026-11-27: feature complete with Android). Search uses `@tuned/shared/guide`'s `searchGuideProgrammes` over the guide already on the device — nothing waits on the network for the query. Matching is the same word-start rules as `@tuned/shared/search`. Results sit in an **In the guide** section under channels; on now plays through the one connection, a later hit opens Live TV as the guide grid focused on that programme (All channels), where the reminder bell and catch-up already are. Strings are in every TV language in the same pull request.

**Gap on Vega with an Xtream login.** Android indexes the whole guide in Room. Vega's Xtream guide is read a channel at a time for rows on screen ([vega](vega.md)), so Search only finds programmes already loaded into the grid (and a link's full guide file once it has been read). That is the closest workable subset: same matching and navigation, over whatever guide the stick already holds. Tizen keeps the full guide in IndexedDB, so its search window matches Android's.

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

## Related

- [people](people.md) › filmography pages
- [playlist](playlist.md) › Whole-guide search, Grid guide
- [player](player.md) › Skip intro, Next episode, playback speed
- [tizen](tizen.md), [vega](vega.md)
- [AGENTS.md](../../AGENTS.md) › The TV apps beside Android
