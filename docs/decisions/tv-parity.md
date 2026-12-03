# TV parity (Android TV ↔ Samsung ↔ Vega)

Where the Samsung (`tv/tizen/`) and Vega (`tv/vega/`) apps match Android TV, and where a hard OS or platform gap forces a smaller subset. The feature table in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27) is the overview; this file records gaps for Recent channels, Favourites order, episode player controls, and MAC portals (Melvin, 2026-12-02).

## MAC portals (Stalker / Ministra) (2026-12-02)

Android already signs in to a MAC portal ([onboarding](onboarding.md)). Both TV apps now do too:

- **Shared client** in `@tuned/shared/stalker` (addresses, MAC, `stalker://` links) and `/stalker-portal` (handshake, profile, channels, library, `create_link`, portal guide), plain TypeScript with the app's `fetch` and a SHA-256 digester handed in (WebCrypto on Tizen, noble on Vega).
- **Welcome / Add playlist**: each app's typed-login form has a **MAC portal** kind beside Xtream and playlist link: portal address, MAC (any punctuation), optional guide link. Progress while contacting the portal; Try again on failure. Phone handoff and the account backup accept `playlistUrl: "stalker:"` instead of skipping those rows.
- **Live TV** first, then films and shows (as on Android). Channels are stored as `stalker://…` and resolved with `create_link` just before play, still under the one-connection rule. Portal API calls are not stream connections.
- **Guide**: the portal's `get_epg_info` fills the guide when no XMLTV link was given (Tizen writes it during refresh). An optional guide link still uses the shared XMLTV path. Catch-up from a Stalker portal is not offered (Android's live rewind for portal streams stays Android-only).
- **Shows**: stand-ins (`stalker-show:…`) open seasons from the portal when the person opens the show (Tizen via `loadEpisodes`; Vega loads the library after Live TV).

**Gaps vs Android (honest):** local M3U file import and media servers stay out of scope for this change. Portal catch-up / live pause-and-rewind is not on either TV. Vega's Live-first loader keeps its own Stalker download path that calls the same shared portal client.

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
