# TV parity (Samsung Tizen and Vega OS beside Android)

Where the Samsung (`tv/tizen/`) and Vega (`tv/vega/`) apps stand beside the Android TV app. The feature table in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27) is the short view; this file holds the longer notes for features that land on both TVs in one pull request.

## MAC portals (Stalker / Ministra) (2026-12-02)

Android already signs in to a MAC portal ([onboarding](onboarding.md)). Both TV apps now do too:

- **Shared client** in `@tuned/shared/stalker` (addresses, MAC, `stalker://` links) and `/stalker-portal` (handshake, profile, channels, library, `create_link`, portal guide), plain TypeScript with the app's `fetch` and a SHA-256 digester handed in (WebCrypto on Tizen, noble on Vega).
- **Welcome / Add playlist**: each app's typed-login form has a **MAC portal** kind beside Xtream and playlist link: portal address, MAC (any punctuation), optional guide link. Progress while contacting the portal; Try again on failure. Phone handoff and the account backup accept `playlistUrl: "stalker:"` instead of skipping those rows.
- **Live TV** first, then films and shows (as on Android). Channels are stored as `stalker://…` and resolved with `create_link` just before play, still under the one-connection rule. Portal API calls are not stream connections.
- **Guide**: the portal's `get_epg_info` fills the guide when no XMLTV link was given (Tizen writes it during refresh). An optional guide link still uses the shared XMLTV path. Catch-up from a Stalker portal is not offered (Android's live rewind for portal streams stays Android-only).
- **Shows**: stand-ins (`stalker-show:…`) open seasons from the portal when the person opens the show (Tizen via `loadEpisodes`; Vega loads the library after Live TV).

**Gaps vs Android (honest):** local M3U file import and media servers stay out of scope for this change. Portal catch-up / live pause-and-rewind is not on either TV. Vega's Live-first loader keeps its own Stalker download path that calls the same shared portal client.
