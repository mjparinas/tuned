# Scope: ruled out, and decided but not built yet

This file keeps the decisions that don't belong to one area yet: what Tuned will never do, and what Melvin has asked for that is still being built. When a feature below merges, its pull request moves the decision into the topic's own file and deletes the line here. CI checks that feature pull requests touch the record ([AGENTS.md](../../AGENTS.md#decision-record)).

## Ruled out

- **A second video inset over the first.** Melvin, 2026-11-17: "Never implement or suggest picture-in-picture or a sleep timer again", then, clarifying: leaving the app with the video still showing in a small window "is okay", but "a smaller video on one of the corners that shows a completely different TV show. That's not okay because that's multiple streams." So Android's picture-in-picture stays ([player](player.md)), and so does the mini player on Back (2026-11-21), which is that same window showing the one channel while you browse; anything new picked closes it before its stream opens. A second channel drawn over the first is never built. _(The sleep timer ban was reversed on 2026-12-03, Melvin: "can you start a thread on adding a sleep timer on all platforms"; it is now built on Android, Tizen and Vega — see [player](player.md).)_
- **Multi-view and live previews.** Melvin, 2026-11-17: "not sure if i'm allowed to stream multiple streams, i dont want to get banned". Providers cap connections per account, so Tuned never holds more than one stream: nothing plays two channels at once, nothing prefetches, previews or checks channels in the background. Every feature that opens a stream (auto-tune, backup copies, scans, downloads, recording) waits for or releases the one connection.
- **AirPlay on Android.** Apple's protocol has no supported Android sender, and the reverse-engineered ones break on live streams (2026-11-17). Chromecast and DLNA cover TVs instead ([player](player.md)). On iPhone, iPad and Apple TV, AirPlay is native and expected — see [Apple](apple.md).
- **Backup files.** Melvin, 2026-11-18: "Remove the file back up feature". Saving the login, settings and favourites to a passphrase-locked file, and restoring from one, is removed; sync between devices through Google Drive covers moving to a new device ([sync](sync.md)). Don't add it back or suggest it.
- **A three-dot menu in the player, stream info and open in another player.** Melvin, 2026-11-19: "On the player I don't like the 3 dots. Get rid of stream info, get rid of open in another player. Make fit a button". The player's tools are buttons in its top row ([player](player.md)); don't put them back behind a menu or bring those two back.
- ~~**IMDb ratings through OMDb.**~~ Reversed 2026-12-12 (Melvin: add Tomatometer, Popcornmeter and IMDb scores to shows and movies). Scores come from MDBList instead of OMDb — see [player](player.md).
- **Facts strip on the website home page.** Melvin, 2026-12-12: remove the "Tuned at a glance" number strip (1 stream, 0 ads, 5 playlist ways, 6 profiles) and never bring it back ([website](website.md)).

## Decided, being built

Each line names Melvin's words and date. Move it into the topic's file when it merges.

- **Tuned for iPhone, iPad and Apple TV** (Melvin, 2026-12-05): the biggest gap from the competitor analysis. He agreed the nine platform recommendations the same day (SwiftUI + TunedCore, AVPlayer with FFmpeg fallback, AirPlay, StoreKit + account Premium, Sign in with Apple, OS limits, first milestone, CI, bundle id `com.tunedplayer.app`), and rejected KSPlayer's paid LGPL in favour of Tuned's own LGPL FFmpeg wrapper — recorded in [Apple](apple.md). `apple/TunedCore/` is under way. Move this line out when the first TestFlight milestone ships.
- **MAC portals on `/watch` through Tuned Helper for Mac.** Melvin, 2026-12-06: "Ok". The page would reuse the portal session logic in `tv/shared`, the helper would forward that portal's API calls (handshake, profile, channel list, `create_link`) with the MAG box headers to that portal's host only, and `/api/account/check` would hand the portal's MAC to the person's own browser as it hands an Xtream login today. Not built yet ([web](web.md#built-tuned-helper-for-mac-melvin-2026-12-06)).
- **Stop GitHub APKs after the Play migration build.** Melvin, 2026-12-21: "start to deprecate the GitHub version and post exclusive android updates to the Google play store". This cut uploads Play production, stops sideloaded copies fetching GitHub APKs, and still publishes one last `tuned.apk` so those copies can install the migration build. The following release stops attaching the APK ([updates](updates.md)).

Everything else that was listed has merged and is recorded in its topic: the app's side of the admin, with usage stats, flags and Send to Tuned ([admin](admin.md)); seats per account and extra seats in Play ([accounts](accounts.md)); never hiding sports and event channels ([channel scan](channel-scan.md)); Downloads by show with space left, offline mode and cache first ([offline](offline.md)); real episode names everywhere ([player](player.md)); actor pages ([people](people.md)); Live Events ([events](events.md)); the full grid guide ([playlist](playlist.md)); profiles with a PIN ([profiles](profiles.md)); phone and TV sync ([sync](sync.md)); Trakt ([Trakt](trakt.md)); Simkl ([Simkl](simkl.md)).

## Paused

- (none). The local web helper paused on 2026-11-19 ("i don't want to support relaying right now. that's a future feature") was approved for Mac on 2026-12-06 and is built as Tuned Helper for Mac ([web](web.md#built-tuned-helper-for-mac-melvin-2026-12-06)). Windows and Linux helpers are later, not planned.

## Offered, not decided

- (none)
