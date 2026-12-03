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
