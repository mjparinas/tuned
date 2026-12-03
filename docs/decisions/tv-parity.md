# TV parity (Android TV ↔ Samsung ↔ Vega)

Where the Samsung (`tv/tizen/`) and Vega (`tv/vega/`) apps match Android TV, and where a hard OS or platform gap forces a smaller subset. The feature table in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27) is the overview; this file records gaps for Recent channels, Favourites order, episode player controls, and in-band audio / CC (Melvin, 2026-12-02).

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

## Audio and in-band CC track pickers (2026-12-02)

Android TV exposes Media3's Audio and CC buttons; they switch tracks on the same connection and grey out when there is no choice ([player](player.md)). The Samsung app does the same with AVPlay's track list ([tizen](tizen.md)).

Vega's player UI matches that shape: Audio then CC in the top row (OpenSubtitles and subtitle timing from other threads sit before Audio; playback speed after CC), cycling tracks on the open `VideoPlayer`, greying out when `audioTracks` has fewer than two entries or `textTracks` is empty, with `KeplerCaptionsView` wired for in-band cues. Selection is session-only here; remembered choices use Android's `${trackType}|${profileId}|${showKey}` key in `playback_tracks` via the hook in `tv/vega/src/platform/rememberedTracks.ts` — SavedPlaybackTrack match/save and caption styling / timing / replay land in the caption-styling thread's `@tuned/shared` helpers, not a second Settings › Captions page.

**Hard player limit:** Amazon's W3C media player in **URL mode** (what Vega uses for Xtream `.ts` live links and flat MP4/MKV; [vega](vega.md)) does not populate `audioTracks` / `textTracks` on the JS side (Amazon Developer Community, 2026-07-21). Embedded MKV text pads are not linked in that pipeline either. So on today's sticks the pickers stay greyed for URL-mode streams. MSE + Shaka would expose tracks, but stays out until someone needs HLS-only providers (same leave-out as patched hls.js). Out-of-band OpenSubtitles is a separate thread.

## Related

- [Vega OS](vega.md), [Samsung TVs](tizen.md), [TV](tv.md), [Player](player.md), [Playlist and guide](playlist.md)
