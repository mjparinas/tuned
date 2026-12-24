# Apple platforms (iPhone, iPad, Apple TV)

**Started 2026-12-05.** Melvin asked for a thread on Tuned's biggest gap from the competitor analysis: there is no Tuned for iPhone, iPad or Apple TV. Tuned already ships on Android (phone, tablet, Android TV, Fire OS) and has Samsung (`tv/tizen/`) and Vega (`tv/vega/`) apps; the Apple players (UHF, IPTVX, Snappier, Lume, Opus) own those devices, and the website already says iOS is coming. Nothing in the record decided Apple platforms before this file. Code lives under `apple/` in this repository. Parity with Android is tracked in [TV feature parity](tv-parity.md) as Apple columns land; this file holds the platform decisions.

**Melvin agreed (2026-12-05)** to the nine recommendations below: stack, player, AirPlay, Premium, Sign in with Apple, Apple OS limits, first milestone, CI shape, and bundle id `com.tunedplayer.app`. The same day he rejected KSPlayer's paid LGPL path and chose **Tuned's own LGPL FFmpeg wrapper** as the automatic fallback.

## Stack (decided)

**Native Swift and SwiftUI, with a hand-ported Swift `TunedCore` for the rules that sit in `:core` today.** Not React Native for iOS/tvOS, and not Kotlin Multiplatform as the first cut.

Why this, against the realistic options:

| Option                                            | Speed / player                                                                                                                          | Reuse                                                                                                                                                                           | tvOS                                                        | Cost to keep at parity                                                                                                                                                                      |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Native SwiftUI + Swift `TunedCore` (chosen)**   | Matches Melvin's Android rule: native UI and a native player path; SwiftUI focus and overscan on Apple TV are first-class               | Reuses product rules and API shapes, not TypeScript screens; the playlist/account/one-connection rules are rewritten once in Swift and tested against the same cases as `:core` | First-class                                                 | One more UI surface forever, but no RN/tvOS tax and no KMP bridge tax on every player change                                                                                                |
| SwiftUI + `:core` through Kotlin Multiplatform    | Same UI; shared parsers stay one codebase                                                                                               | Highest code reuse for `:core`                                                                                                                                                  | Works, with KMP/Apple tooling                               | KMP + Xcode + Gradle on every `:core` change; Animal Sniffer / JS TV constraints already make `:core` careful; a third backend (Native) adds release friction before the first screen is up |
| React Native reusing `tv/shared` and Vega screens | Player still needs a native module (AVPlayer / FFmpeg); RN on tvOS is weaker than SwiftUI for focus, Top Shelf and system player chrome | Reuses playlist/account/guide TypeScript                                                                                                                                        | Possible, but Vega's RN is Amazon's fork, not stock RN tvOS | Permanent bridge around the player; fights Apple's review bar for "meaningfully different" apps with a shared look                                                                          |

Android is fully native because a WebView player cannot match Media3 on start time, codecs, captions or picture-in-picture ([architecture](architecture.md)). The same speed-first rule, and "use all modern libraries as much as possible", points at SwiftUI and Apple's own stack for everything that is not the stream engine. `tv/shared` stays the TypeScript layer for Samsung and Vega; Apple does not import it. Where a rule already lives in `:core` (M3U lines, Xtream URLs, classifiers, stream-link headers), Swift ports it under `apple/TunedCore/` with tests that mirror the Kotlin ones, so a playlist sorts the same on every platform.

## Player (decided: one engine path, automatic fallback, no picker)

Apple's AVPlayer plays HLS and MP4 well and is the right default for AirPlay, Picture-in-Picture, HDR/Dolby Vision hand-off and system transport controls. It does **not** play the raw MPEG-TS HTTP links most Xtream `m3u_plus` playlists serve, nor many MKV codecs. Competitors ship more than one engine and often a picker (Lume: KSPlayer, VLCKit, AVPlayer, own FFmpeg; Snappier: KSPlayer + AetherEngine; IPTVX: "various players, including VLCKit"). Tuned ruled out a choice of engines on Android ("one Media3 engine with an automatic fallback"); the Apple equivalent is:

1. **Default: AVPlayer** for HLS (`.m3u8`), MP4 and anything AVFoundation reports as playable.
2. **Automatic fallback: Tuned's own FFmpeg-based engine** for MPEG-TS, MKV and codecs AVPlayer rejects. The previous connection closes before the fallback opens, so the one-connection rule still holds.
3. **No engine picker** in Settings or the player. The person never chooses; Tuned retries once on the fallback when the default fails to start or errors as "unsupported".

**FFmpeg wrapper, not KSPlayer (Melvin, 2026-12-05):** Melvin rejected KSPlayer's paid LGPL authorisation ("i dont agree with KSPlayer LGPL, build our own wrapper"). Tuned builds and ships its own thin player around an **LGPL FFmpeg** (no GPL components), the same licence approach Android already uses for the Media3 FFmpeg audio decoder ([player](player.md)). VLCKit stays out as the default fallback: LGPL-distributable, but weaker AirPlay/PiP and start time than AVPlayer for the HLS path, and Melvin wants Tuned's own stack. Simulator and early TestFlight can stub the fallback until the wrapper is ready; the store build must use the Tuned wrapper, never KSPlayer.

## Rules that bite differently on Apple (decided)

- **One stream connection, ever; watching comes first.** Same as Android ([scope](scope.md), [offline](offline.md)). AirPlay must not open a second connection: when AirPlay starts, the local player hands the same playback session to the external screen (AVPlayer's route) or stops local rendering; it never keeps a silent local decode alongside the TV.
- **AirPlay.** Ruled out on Android only because Android has no supported sender. On Apple it is native and expected. **On by default**, using AVPlayer's built-in route; the FFmpeg fallback does not AirPlay (those streams play only on-device, with a short note if the person tries to route them). No Chromecast sender on Apple in the first milestone (revisit later).
- **Recording, live pause, offline downloads.** iOS and tvOS cannot record or download in the background the way Android does. **Honest scope:** no background recording service; no full offline film/episode downloads on tvOS; on iPhone/iPad, offline downloads are deferred past the first milestone (storage + background budget). Live pause is in-player buffer only while the app is in the foreground (Partial OS-limited, same honesty as Samsung/Vega). Companion-server recording (as UHF/Snappier/Lume do) is out of scope until Melvin asks for it.
- **tvOS storage.** Playlist and guide caches use app-group container files marked as non-purgeable where the API allows, with a size cap and a re-download from the Tuned account's shared catalogue when the cache is gone ([accounts](accounts.md) SharedChannels / SharedCatalog). Do not rely on purgeable `Caches/` for the catalogue the Home screen needs to open instantly.
- **Premium.** Apple guideline 3.1.1 requires in-app purchase to unlock digital features sold in the app; 3.1.3(b) allows multi-platform access to entitlements bought elsewhere **if the same items are also offered as IAP**. **StoreKit 2** subscriptions/lifetime unlock the same Premium the Tuned account already knows, **and** an existing Tuned-account Premium is honoured without a second purchase (as `amazon`, Tizen and Vega do). Selling Premium only through the website with no IAP is not the path.
- **Sign in with Apple.** Guideline 4.8: if the app offers a third-party login (Google), it must also offer Sign in with Apple as an equivalent option. The website already has both ([accounts](accounts.md)); the Apple apps will too. Logins (playlist and account tokens) sit in the Keychain; sign-out resets the app as on Android ([security](security.md), [onboarding](onboarding.md)).
- **Languages.** The same 11 translations as Android from the first strings file ([languages](languages.md)); the device picks one; "Tuned" stays untranslated.
- **Bundle id.** `com.tunedplayer.app` — one multiplatform id for iPhone, iPad and Apple TV.

## App Store review

Guideline **4.3(b)** (updated June 2026) lets Apple refuse or later remove apps that are indistinguishable from what is already widely available, and names saturated categories; IPTV is not on that named list, but the category is crowded and Chillio vanished from the store in 2026. Design for review from day one:

- No build fills in a server (same as every other store build).
- The app and the listing never name a provider, channel or sports brand.
- The app and listing say Tuned provides no content; screenshots use obviously fake catalogue names.
- First-run is "add your playlist" only — no curated grids, no demo channels.
- Distinct Tuned design (branding, speed-first empty states, account sync) so the submission is not a white-label Smarters clone.

## First milestone (decided)

Shipable on TestFlight for iPhone, iPad and Apple TV:

1. Add a playlist (Xtream login, M3U/XMLTV link, sign in with the phone or Tuned account).
2. Live TV from the on-device cache at once (nothing waits on the network for the first rows).
3. The player (AVPlayer default + automatic FFmpeg fallback stub or licensed engine).
4. Movies and Shows browse.
5. Tuned account (Google + Sign in with Apple) and Premium (StoreKit + account honour).

Then, in order, walk the parity table: guide grid and catch-up, favourites and profiles, search, continue watching, settings sync / backup, MAC portals, media servers, sleep timer, reminders, Trakt/Simkl, OpenSubtitles, and the rest. Apple TV follows the same TV rules as Android TV: focus on the likely choice, overscan margin, up/down between rows, Tuned mark on Home, and on title bars Back and the page title left with the mark on the right ([TV](tv.md)).

## CI (decided)

| Job                                                      | Runner                                    | Expected time                            | When                                                          |
| -------------------------------------------------------- | ----------------------------------------- | ---------------------------------------- | ------------------------------------------------------------- |
| `swift test` for `apple/TunedCore`                       | `ubuntu-24.04` + official Swift toolchain | about **3–5 minutes** cold, **1–2** warm | Now (gated `apple` job in `ci.yml`)                           |
| `xcodebuild` for the app on iPhone + Apple TV simulators | `macos-15`                                | about **15–25 minutes** cold             | Once there is an app target worth compiling                   |
| Full UI screenshot / TestFlight upload                   | `macos-15` + signing secrets              | **20+ minutes**                          | Only with Melvin's signing material and a submission go-ahead |

## Machine state

**2026-12-05 (later):** Melvin installed **Xcode 27.2** (27B52); it lives at `/Applications/Xcode.app`. `apple/Tuned.xcodeproj` builds for iOS and tvOS simulators (`Tuned-iOS`, `Tuned-tvOS`, bundle id `com.tunedplayer.app`) with Sign in with Apple entitlements. iOS 27.2 simulator runtime is installed. Still missing on this Mac: Xcode **Accounts** sign-in (no Team ID / signing identities yet), and the App Store Connect app record for `com.tunedplayer.app` (needs Melvin in the browser or an ASC API key).

## Still only Melvin can give

Product decisions above are locked. Still needed from him when signing and store work start:

- Apple Developer Program membership (US$99/year), if not already
- Team ID, signing certificates, App Store Connect access
- StoreKit product ids and prices (align with existing Premium)
- Xcode on this Mac (or another build Mac)
- Go-ahead for each TestFlight or App Store submission

FFmpeg fallback licence path is decided: Tuned's own LGPL wrapper, not KSPlayer.
