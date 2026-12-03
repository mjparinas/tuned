# TV parity (Samsung Tizen and Vega beside Android)

**What.** Where the Samsung (`tv/tizen/`) and Vega (`tv/vega/`) apps stand beside the Android TV app, and any hard OS or data gaps (Melvin, 2026-11-27: "can you make the vega and the tizen apps feature complete with the android app please"). The feature-by-feature table lives in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27); this file records decisions and gaps that don't fit a Yes/No cell (Recent channels, Favourites order, episode player controls, and whole-guide programme search; Melvin, 2026-12-02), and the player's finer features where the two TV players differ enough that one row can't say it (captions, subtitle timing, replay with captions and remembered tracks). Update both in the same pull request.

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

## Captions, subtitle timing, replay with captions and remembered tracks

Android's rules are in [player](player.md) (captions 2026-11-17; subtitle timing beside CC, replay with captions and remembered tracks 2026-12-01). Both TV apps take them from `tv/shared/`, so the rules are written once:

- `@tuned/shared/captions`: the caption style and the audio language under Android's keys (`cc_*`, `audio_language`), reading and writing them, Reset caption style, and the CSS for an overlay the app draws.
- `@tuned/shared/subtitleOffset`: Android's `SubtitleOffset` (0.1 s and 1 s steps, 30 s either way, the "1.5 s later" words), for one video at a time.
- `@tuned/shared/playbackTracks`: Android's `PlaybackTrackMemory`, matching a remembered track by language, role, label and format, per profile and show, episodes only, on the device only.
- `@tuned/shared/replayCaptions`: Android's `ReplayCaptions` as plain state; each app turns the track on and off itself.

| Feature                    | Android                                                            | Samsung (Tizen)                                                                                                                                 | Vega                                                                                                  |
| -------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Caption settings + preview | Settings › Captions, every option                                  | Yes ([Samsung TVs](tizen.md)): Settings › Captions with preview; Android `cc_*` keys                                                            | Yes, without edge/background/window colours or "ignore the stream's styling" (Tuned always draws)     |
| Captions drawn in style    | Media3's renderer                                                  | AVPlay's `onsubtitlechange` → app overlay (platform silent while Off)                                                                           | Tuned draws the line from cues Amazon lists; nothing when it lists none (most live MPEG-TS)           |
| Subtitle timing            | Beside CC while captions are on; cues shifted as Media3 reads them | Timing button before Audio while captions on; positive delay on overlay; earlier may call AVPlay `setSubtitlePosition` (often no-op on in-band) | Down on the controls while captions on; line picked for position − offset (no reload)                 |
| Replay with captions       | Skip back with captions off, until back at the spot                | Yes on rewind; cancelled by a manual Captions press                                                                                             | Yes (left or rewind); no-op when the player lists no caption track                                    |
| Remembered tracks          | Per profile and show, episodes only                                | Yes, per profile (or `tv`) and show, episodes only; cleared on sign-out                                                                         | Yes via `model.rememberTrack` / `restoreTracks`; Audio/CC buttons that call them are another thread's |
| Subtitle search            | OpenSubtitles, with the app's key                                  | No                                                                                                                                              | No: side-loaded files need Amazon's undocumented `addTextTrack` extension                             |

**Why Vega can do less** (details in [Vega OS](vega.md#captions)): Amazon's `VideoPlayer` in URL mode marks `textTracks`, `audioTracks` and `addTextTrack` as `@hidden` (not promised), exposes no captions carried inside a live MPEG-TS stream, documents its own caption renderer only for MSE mode and only with the system's captions setting on, and has no hook to change cues as they're read. Everything on the stick treats "no tracks" as normal, so the settings are kept and nothing breaks when a stream offers none.

## Related

- [playlist](playlist.md) › Whole-guide search, Grid guide
- [player](player.md) › Skip intro, Next episode, playback speed, Captions, Subtitle timing, Replay with captions, Remembered tracks
- [tizen](tizen.md), [vega](vega.md)
- [AGENTS.md](../../AGENTS.md) › The TV apps beside Android
