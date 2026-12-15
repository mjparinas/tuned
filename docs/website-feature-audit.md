# Website feature coverage

Audit snapshot: 2026-12-14. Compared `origin/main` (`c8438545`), `origin/staging` (`b64179a3`), and the eight open feature PRs below, including their decision-file diffs. This is a coverage checklist, not a product decision or release promise. “Main” means merged to production's branch; it does not assert a particular store rollout. Staging and open-PR features were first marked **Coming soon:**; on 2026-12-14 Melvin asked to remove those labels, so every entry below now reads as shipped.

The source of the landing page's Everything in Tuned and `/features.json` is [features.mjs](../devices/site/features.mjs). Entries below identify its group and title; decision paths are relative to `docs/decisions/`. Checked means covered in that list, not released.

## Main coverage

| Covered | PRs                                | Website group / entries                                                                                                                                                | Decision files                                     |
| ------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| [x]     | #615, #623, #631, #663             | `home`: For you; Recommendations from what you watch (More with is Android-first)                                                                                      | `home.md`                                          |
| [x]     | #613, #619, #621, #668             | `home`: Make room for your favourites; Build your own carousels (TMDB, Trakt, Collections, Live events)                                                                | `home.md`, `playlist.md`                           |
| [x]     | #635, #667                         | `home`: New episodes, quietly (Android notices; TV shelf)                                                                                                              | `home.md`                                          |
| [x]     | #638                               | `home`: Choose where to start, including Favourites and empty tabs                                                                                                     | `home.md`                                          |
| [x]     | #620, #614, #622                   | `playlists`: Search all your playlists; Merge duplicate Live TV groups; Order your groups                                                                              | `playlist.md`, `premium.md`                        |
| [x]     | #644                               | `playlists`: Kept fresh in the background, Updating and Last refreshed                                                                                                 | `playlist.md`, `settings.md`                       |
| [x]     | #610, #653, #654                   | `live`: Swipe through now and next, colours and favourites                                                                                                             | `playlist.md`                                      |
| [x]     | #670                               | `live`: existing Live events; sport glyphs are presentation of that feature                                                                                            | `events.md`                                        |
| [x]     | #628, #629, #647                   | `library`: Posters, ratings and details, including cover and age ratings                                                                                               | `player.md`, `home.md`                             |
| [x]     | #627, #630, #636, #637, #640, #642 | `library`: watched, Genres and languages, Posters your way, Continue watching, One title, your choice of source                                                        | `playlist.md`                                      |
| [x]     | #634, #633                         | `home`: For you ready to play; existing `trust`: Tuned account sync                                                                                                    | `home.md`, `accounts.md`                           |
| [x]     | #643, #666                         | `player`: Channel changes your way; Image-based captions                                                                                                               | `player.md`                                        |
| [x]     | #639, #641                         | Existing casting and TV entries cover the behaviour; focus and recovery polish do not need duplicate claims                                                            | `player.md`, `tv.md`                               |
| [x]     | #664                               | `trust`: Help where you need it                                                                                                                                        | `settings.md`                                      |
| [x]     | Earlier main                       | `playlists`: Export your playlist; `live`: Catch-up TV; existing recordings, guide fixes, media servers, account, VPN, accessibility and one-connection rules retained | `playlist.md`, `player.md`, `premium.md`, `web.md` |

## Staging (Coming soon removed 2026-12-14)

| Covered | PR         | Website group / entry                                                                                                | Decision files                 |
| ------- | ---------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| [x]     | #697       | `home`: Favourite genres                                                                                             | `home.md`, `profiles.md`       |
| [x]     | #680       | `home`: More detail on Featured                                                                                      | `home.md`                      |
| [x]     | #679       | `home`: A quieter Home                                                                                               | `home.md`                      |
| [x]     | #678       | `home`: A starting screen for each device                                                                            | `home.md`, `settings.md`       |
| [x]     | #686       | `family`: Profile shortcuts and Incognito                                                                            | `profiles.md`                  |
| [x]     | #689, #691 | `playlists`: Cancel a refresh; A clearer playlist switcher                                                           | `playlist.md`, `onboarding.md` |
| [x]     | #688, #681 | `live`: When the guide runs out; Catch-up TV's channel strip                                                         | `playlist.md`                  |
| [x]     | #682       | `live`: Radio with a face                                                                                            | `player.md`, `channel-scan.md` |
| [x]     | #675       | `live`: Find a match, choose a channel; Keep the channel Tune found (overlaps #677)                                  | `events.md`, `auto-tune.md`    |
| [x]     | #690       | `live`: Hide individual channels (free)                                                                              | `playlist.md`                  |
| [x]     | #693, #676 | `player`: Caption presets; Remember subtitle picks                                                                   | `player.md`                    |
| [x]     | #696       | `library`: Download speed at a glance                                                                                | `offline.md`                   |
| [x]     | #701, #702 | `player`: Preview while seeking; Clearer playback failures                                                           | `player.md`                    |
| [x]     | #703       | `library`: Skip intro and credits' remote focus addition                                                             | `player.md`                    |
| [x]     | #695       | `screens`: Cinematic title pages' full-page addition                                                                 | `home.md`, `large-screens.md`  |
| [x]     | #694, #698 | Search focus and hero clipping fixes are covered by existing Search/Featured entries, without extra feature promises | `tv.md`, `home.md`             |

## Open feature PRs (Coming soon removed 2026-12-14)

All eight were open when checked through the PR service. A green check or auto-merge setting is not a release. Branches below are `origin/t3/<name>`.

| Covered | PR / branch                                                                                      | Website group / entry                                                                                       | Decision files                           |
| ------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| [x]     | [#684](https://github.com/mjparinas/tuned/pull/684) / `skip-recap`                               | `library`: Skip recap                                                                                       | `player.md`                              |
| [x]     | [#677](https://github.com/mjparinas/tuned/pull/677) / `gridstreamr-usability-ui-polish`          | `live`: Keep the channel Tune found; `family`: Tidy channel names (Premium), Save several channels together | `auto-tune.md`, `lists.md`, `website.md` |
| [x]     | [#692](https://github.com/mjparinas/tuned/pull/692) / `live-buffer-wait-slow-down`               | `player`: Choose how live TV starts                                                                         | `player.md`, `settings.md`               |
| [x]     | [#683](https://github.com/mjparinas/tuned/pull/683) / `for-you-time-of-day-channels`             | `home`: Channels for this time of day                                                                       | `home.md`                                |
| [x]     | [#699](https://github.com/mjparinas/tuned/pull/699) / `audio-subtitle-language-priority-lists-1` | `player`: Languages in your order                                                                           | `player.md`                              |
| [x]     | [#700](https://github.com/mjparinas/tuned/pull/700) / `favourites-list-picker-last-used`         | `family`: A quicker list picker (free favourites; Premium own lists)                                        | `lists.md`, `playlist.md`                |
| [x]     | [#687](https://github.com/mjparinas/tuned/pull/687) / `movie-info-similar-titles`                | `library`: Similar titles (Android-first)                                                                   | `player.md`                              |
| [x]     | [#685](https://github.com/mjparinas/tuned/pull/685) / `tv-remote-key-remapping`                  | `screens`: Your remote, your shortcuts (Android TV / Fire OS)                                               | `tv.md`, `settings.md`                   |

#677's channel quality/type chips are covered in `live`: Quick filters that stick. Its website product film, tidy demo and walkthrough are marketing presentation, not extra app features. Blog posts and comparisons are maintained separately; this audit owns neither. Refactors, infrastructure and screenshot-only branches do not create feature claims.

## Availability and promotion checklist

- Keep `premium: true` for wholly Premium entries: multiple playlists/search across them, own lists, group merge, rename/tidy, profiles, account sync, event follows, recording and live rewind. Favourites, genre filtering, recommendations and hiding channels stay free. Mixed entries say which part needs Premium. Downloads allow three at a time free; more need Premium. GitHub builds unlock Premium features.
- Browser playback is implemented but `web_player` is **off by default**. The Watch entry explicitly limits availability; do not present `/watch` or `/check` as generally enabled. Channels and guide at `/account/channels` is separately available to signed-in accounts; it is not gated by `web_player` (`web.md`).
- Recheck `git log origin/main..origin/staging` and the open PR heads before publishing. Remove **Coming soon:** only for the behaviour actually merged into main and intended for release. A merge into staging alone is not enough. For mixed bodies, preserve the shipped sentence and promote only the new sentence.
- For #675/#677, keep one post-Tune save claim. Promotion of one PR does not imply the other's tidy names or multi-select work shipped. Track those entries independently.
- Read the final decision and implementation diff before promoting copy. Preserve Android/phone/TV limits, provider-dependent catch-up, metadata availability, Premium boundaries and the one-stream rule. Shared TV helpers alone do not establish TV UI parity (`tv-parity.md`).
- Update this table's status and source commit at each promotion. New feature PRs should add their website entry and coverage row together, then update related guides/comparisons without duplicating claims.
- Format the two source files and run the website's normal build/tests in the integrating change. Generated HTML and `/features.json` come from the site build; never hand-edit them to repair this list.
