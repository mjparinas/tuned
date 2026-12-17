---
title: "Tuned vs GridStreamr"
description: "GridStreamr and Tuned compared: Smart Collections, Apple and Android devices, Home DVR, live events, downloads and price, using official sources."
date: 2026-12-14
updated: 2026-12-16
kind: compare
---

<figure class="cover"><img src="/blog/img/posts/vs-gridstreamr.jpg" alt="Tuned’s own screens for the comparison with GridStreamr" width="1200" height="760"></figure>

GridStreamr combines an IPTV player with Smart Collections that bring channels, films and series from several sources together and share them with other players. Tuned focuses on cached browsing and one provider stream at a time on Android. Both use your own content; neither sells channels.

## At a glance

| Feature                        | GridStreamr                                                                                      | Tuned                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| Where it runs                  | iOS, iPadOS, Apple TV, Android and Android TV; TV apps require Premium                           | Android phones, tablets, Chromebooks, Android TV and Google TV (Google Play)              |
| Playlist types                 | Xtream Codes and M3U8; Jellyfin integration with Premium                                         | Xtream Codes, M3U link or file, MAC portal, Plex, Jellyfin and Emby                       |
| TV guide                       | EPG timeline and guide matching (Premium)                                                        | XMLTV list or grid, programme search, reminders and guide fixes                           |
| Catch-up                       | Xtream archive / TimeShift (Premium)                                                             | Yes, on Xtream servers that keep recordings                                               |
| Recording                      | Home DVR on your computer or Docker host (Premium)                                               | On-device live and scheduled guide recordings (Premium); one connection                   |
| Pause and rewind live TV       | Provider-supported TimeShift; local live buffer not specified                                    | Yes, up to an hour kept on the device (Premium)                                           |
| Several channels at once       | Up to 4 live channels (Premium)                                                                  | No, on purpose: one stream connection at a time                                           |
| Casting to a TV                | Not stated by the developer                                                                      | Chromecast and DLNA, phone as remote                                                      |
| Picture-in-picture             | Not stated by the developer                                                                      | Yes; mini player while browsing and background play too                                   |
| Offline downloads              | DVR page mentions downloading recordings; film/episode offline downloads not stated              | Films, episodes and whole seasons; more than 3 saved downloads need Premium               |
| Profiles and parental controls | Not stated by the developer                                                                      | Up to 6 profiles, kids profiles and PINs (Premium); channel and group locks free          |
| Trakt                          | Trakt scrobbling (Premium)                                                                       | Trakt and Simkl, including watched-history import (Premium)                               |
| Film and show details          | TMDB enrichment (Premium)                                                                        | TMDB cast, trailers and episode names; IMDb, Tomatometer and Popcornmeter where available |
| Subtitles                      | Multi-audio, subtitles and OpenSubtitles (Premium)                                               | Text styling, timing and search; PGS, VobSub and DVB image subtitles                      |
| Ads                            | Not stated by the developer                                                                      | None, ever                                                                                |
| Price                          | Free; site lists $14.99 yearly or $1.99 monthly (confirm currency in-app); AI credits cost extra | Free; Premium US$9.99 a year with a 7-day trial, or US$24.99 once                         |

“Not stated by the developer” means the official pages we checked did not document the feature. It may still exist; check the app and your device before ruling it out. Platform-specific features are labelled where the source makes that distinction.

<div class="shots">
<figure><img src="/blog/img/guides/browse-live-tv.webp" alt="Tuned Live TV with a channel list and programme information" width="270" height="586" loading="lazy"><figcaption>Tuned opens cached channels while refreshes run in the background.</figcaption></figure>
<figure><img src="/blog/img/guides/browse-guide.webp" alt="Tuned’s programme guide on a phone" width="270" height="586" loading="lazy"><figcaption>The guide and programme reminders are included in Tuned’s free version.</figcaption></figure>
</div>

## Price

GridStreamr’s site lists a free mobile tier with one Smart Collection of 20 entries, one Xtream account and one regular playlist. Premium is listed at $14.99 a year or $1.99 a month, with a seven-day yearly trial. Premium adds TV access, larger collections, the guide timeline, Home DVR, Trakt, MultiView and Sports Hub. AI cleanup needs Premium and separately purchased credits. Confirm currency and the final local price in the app.

Tuned is free with no ads and one playlist covering Live TV, Movies and Shows. Premium is US$9.99 a year with a seven-day trial or US$24.99 once, covering up to three devices; a Tuned account can add more seats. Premium includes extra playlists, profiles, recording, live rewind, Trakt, Simkl and account backup. More than three saved downloads also need Premium. Google Play shows local prices.

## Where GridStreamr is ahead

- **Smart Collections and sharing.** Merge selected items across sources and share with other GridStreamr users or Xtream-compatible players.
- **Apple and Android clients today.** Tuned’s Apple apps are still coming soon.
- **External DVR.** A service on a computer or Docker host keeps recording when the app closes.
- **Sports Hub and MultiView.** GridStreamr combines fixtures, scores and broadcast discovery, and can show four live streams.

## Reasons to choose Tuned

- **Android TV and the grid guide are free.** GridStreamr puts TV access and the EPG timeline in Premium.
- **Record directly on the Android device** with Premium, without maintaining a DVR server.
- **Offline films, episodes and seasons**, with background downloads waiting while you watch.
- **One connection by design.** Tune and backup copies try candidates in sequence. Tuned’s Live Events uses guide information and empty pay-per-view slot names; it does not claim exclusive event discovery.

<div class="shots">
<figure><img src="/blog/img/guides/browse-movie.webp" alt="A film’s details in Tuned" width="270" height="586" loading="lazy"><figcaption>Film details, artwork and cast are kept on the device after loading.</figcaption></figure>
<figure><img src="/blog/img/guides/browse-profiles-named.webp" alt="Tuned’s profile picker" width="270" height="586" loading="lazy"><figcaption>Premium profiles keep favourites and watching history separate.</figcaption></figure>
</div>

## More of Tuned today

Premium **series recording rules** can schedule matching programmes after guide refreshes, skip repeats and keep only recent recordings. Scheduled recordings yield to watching and never open a second stream.

Tuned's Android app also has a **For you** home with custom shelves, a **sleep timer**, playback speed for on-demand video, skip intro, skip recap and skip credits, and a mini player for browsing while the same video continues. Film and show pages keep their details on the device, with similar titles, age ratings, title artwork and IMDb, Tomatometer and Popcornmeter scores where available. Image subtitles keep their original artwork; font and colour settings apply to text captions.

**Make the playlist yours:** reorder or hide groups, hide individual channels, lock individual channels or groups with a parental PIN, and keep browse filters per profile. Premium adds custom lists, channel names and logos, and merging duplicate Live TV groups. Phones and tablets can export supported playlists as M3U. Plex, Jellyfin and Emby are supported alongside IPTV, and MAC portals can supply films and shows as well as Live TV.

**Use your own VPN:** Tuned shows connection status and can require a connected VPN before opening a provider stream. Your separate VPN app makes the connection; Tuned has no built-in VPN client. The switch does not stop a stream already playing if the VPN drops.

**Across devices:** a Premium Tuned account backs up playlists, settings and viewing progress. The website's Channels and guide page includes Live TV, Movies and Shows, filters and favourites, with links to open in VLC or copy. Premium Live TV playback on the [Watch page](/watch) is available when enabled for the account; browser and provider compatibility apply. Samsung TV, Fire TV store releases and the Apple apps are still listed as coming soon. This comparison describes the Android app available through Google Play.

## Which one to pick

GridStreamr suits people who want to curate and share multiple sources, use both Apple and Android, or keep a DVR running separately. Tuned suits Android viewing with a free guide, offline films and on-device recording. Both offer live-event discovery, but their workflows differ: GridStreamr has Sports Hub and previews, while Tuned tries event streams one at a time.

## Sources

Checked on 16 December 2026. Features and prices can change; confirm the current offer on your device before buying.

- [GridStreamr official features and pricing](https://gridstreamr.com/)
- [GridStreamr Home DVR installation and limits](https://gridstreamr.com/download/dvr)

More comparisons: [all Tuned comparisons](/blog/vs/), [Tuned vs UHF](/blog/vs/uhf/) and [Tuned vs iMPlayer](/blog/vs/implayer/).
