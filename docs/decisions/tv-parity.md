# TV feature parity (Samsung and Vega beside Android)

**What.** The Samsung app (`tv/tizen/`) and the Vega app (`tv/vega/`) are meant to match the Android TV app. The table in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27) is the living checklist; this file holds Missing reasons and verification notes that would crowd that table. Update both in the same pull request when a row changes.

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

- [Player](player.md) — Android film page and Trailer.
- [Vega OS](vega.md) — WebView embed spike and one-connection stop.
- [Samsung TVs](tizen.md) — YouTube app hand-off.
- [Scope](scope.md) — no second video; no offline YouTube scrape into Tuned's player.
