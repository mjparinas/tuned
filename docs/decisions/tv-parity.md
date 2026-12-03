# TV parity (Android TV ↔ Samsung ↔ Vega)

Where the Samsung (`tv/tizen/`) and Vega (`tv/vega/`) apps match Android TV, and where a hard OS or platform gap forces a smaller subset. The feature table in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27) is the overview; this file records gaps and verification notes for Recent channels, Favourites order, episode player controls, and trailers (Melvin, 2026-12-02). Update this file and the AGENTS table in the same pull request when a row changes.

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

## Trailers (YouTube) — Melvin 2026-12-02

Android opens a compatible YouTube handler (`Intent.ACTION_VIEW` on `https://www.youtube.com/watch?v=…`; [player](player.md)). Tuned never downloads YouTube AV into Media3, AVPlay or Vega's W3C player (YouTube's terms and store review).

| Platform            | Status               | How                                                                                                                                                                                                                                                                                                                                                                                | Why / Missing                                                                                                                                                           |
| ------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Android**         | Yes                  | External open (YouTube app or browser)                                                                                                                                                                                                                                                                                                                                             | Same as phone.                                                                                                                                                          |
| **Vega**            | Yes (official embed) | YouTube's embed in `@amazon-devices/webview`, Tuned site as `Referer`; Trailer stops any IPTV stream first; Back (remote or on-screen) returns to the title page ([vega](vega.md))                                                                                                                                                                                                 | Vega has no YouTube app to hand off to. A custom player that fetches YouTube's files is ruled out.                                                                      |
| **Samsung (Tizen)** | Yes (external open)  | Trailer on a movie or show page launches Samsung's YouTube app through `application.launch` / `launchAppControl` (Cobalt id `com.samsung.tv.cobalt-yt`, PAYLOAD `#watch?v=…&launch=launcher`, then a watch URL, then a plain launch). Privilege already in `config.xml`. Browser harness opens the watch URL in a new tab. Hidden when TMDB has no trailer id. ([tizen](tizen.md)) | An in-app iframe embed would need YouTube's scripts on Chromium 69 and a looser CSP; handing off to the official app matches Android and stays inside YouTube/OS rules. |

### Vega remote verification (on a real Fire TV stick)

The browser preview draws the trailer screen; D-pad behaviour inside YouTube's own player is only proven on hardware. On Melvin's stick in developer mode (`vega run-app` from the `.vpkg`):

1. Open a movie or show whose TMDB page has a trailer → Trailer is focusable with the remote.
2. OK on Trailer → IPTV (if any) stops, embed fills the screen, autoplay starts when the stick's network allows.
3. Remote **Back** or OK on Tuned's **Back** button → returns to the same title page (not Home).
4. Optional: move focus into the WebView and try OK / left / right on YouTube's chrome. If the embed swallows keys, Tuned's Back button and the stick's Back key must still close the trailer — that is enough for "D-pad usable". If even that fails on a stick, drop or redesign the row in this file and AGENTS.md.

## Related

- [Player](player.md) — Android film page, Trailer, Skip intro and episode queue.
- [Lists](lists.md) — Order favourites and Recent channels.
- [Vega OS](vega.md) — WebView embed, one-connection stop, player controls.
- [Samsung TVs](tizen.md) — YouTube app hand-off and AVPlay limits.
- [Scope](scope.md) — no second video; no offline YouTube scrape into Tuned's player.
