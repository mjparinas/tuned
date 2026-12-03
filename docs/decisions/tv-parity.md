# TV parity: watched marks and new-episode badges

Melvin, 2026-12-02: port Android TV's watched marks and new-episode badges to Samsung Tizen and Vega OS so both match Android TV as closely as each OS allows.

## What Android does

- **Watched marks** ([playlist](playlist.md)): a film or episode counts as watched at **92%** of its length, or when marked by hand. Finished history rows stay in the database so posters and episode rows can show a check; Continue Watching drops a title only past **95%**. On a TV, Mark watched sits on the film page and Mark season watched on the show page (no long-press poster menu).
- **New episodes**: opening a show records its episode ids in `seen_episodes` for the profile. After a refresh adds more, the show's poster reads "12 episodes · 2 new", and those episodes say New until the show is opened again. A show never opened has nothing new. Seen rows sync with the account backup beside history and favourites ([profiles](profiles.md), [accounts](accounts.md)).

## What the TV apps do

Shared logic lives in `@tuned/shared/progress` (finished entries kept for the check; Continue Watching still filters unfinished) and `@tuned/shared/seen` (new-episode count and mark-opened), with `seenFromBackup` / a `seen` backup op in `@tuned/shared/lists`. Each app draws the check and New badge on its own posters and episode rows (not colour-only: a check mark and the word "New" / "Watched" for TalkBack).

| Behaviour                                 | Samsung (Tizen)                                                                              | Vega | Notes                                                                                            |
| ----------------------------------------- | -------------------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------ |
| Watched check on finished films           | Yes                                                                                          | Yes  | From local progress + account history merge                                                      |
| Watched check on finished episodes        | Yes                                                                                          | Yes  | Same                                                                                             |
| Mark watched / unwatched on the film page | Yes                                                                                          | Yes  | Explicit action; account sync failure is logged; local mark stays                                |
| Mark season watched on the show page      | Yes                                                                                          | Yes  | Per-episode toggle is visual only on the row (one focus target per row for the remote)           |
| New-episode count on show posters         | Yes when episode ids are already on the TV (M3U deferred list or a show opened this session) | Same | Xtream shows with no episodes loaded yet show no count until opened — same limit as lazy loading |
| New badge on episode rows after a refresh | Yes                                                                                          | Yes  | Cleared when the show is opened and those ids are recorded as seen                               |
| Per profile / per playlist                | Yes                                                                                          | Yes  | Same key pattern as Continue Watching                                                            |
| Sync through account history / seen       | Yes (history + seen ops on the backup)                                                       | Yes  | Trakt/Simkl history import still stays on the phone                                              |

## Hard gaps (closest workable subset)

- **Unwatched sync**: Android deletes the history row. The TV writes a zero-length history entry with a newer `watchedAt` so other devices drop the watched check; there is no dedicated delete-history op on the website change API.
- **Xtream poster "N new" before first open**: neither TV holds every show's episode list until a show is opened, so the poster count appears once episodes are known (M3U deferred episodes, or after the first open).
- **Trakt/Simkl import**: still out on TVs per the AGENTS parity table; badges use Tuned progress and seen only.

See also [tizen](tizen.md), [vega](vega.md), and the table in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27).
