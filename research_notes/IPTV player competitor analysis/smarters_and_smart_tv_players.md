# IPTV Smarters Pro and the white-label / smart-TV "activation fee" IPTV players (state as of 5 December 2026)

Research notes for the Tuned competitor analysis. Player apps only. Every figure carries the date it was read (all pages were fetched on 2026-12-05 unless another date is given). Anything marked **unverified** could not be confirmed from a primary page.

Read this first: several official sites could not be fetched from the research environment (iptvsmarters.com, whmcssmarters.com, flixiptv.eu returned errors; iboplayer.com returned only its title; duplexplay.com returned 404; Google Play pages came back truncated; AppBrain returned 403). Where that happened the notes fall back on store listings, AppGoblin, and dated secondary sources, and say so.

## Playlist sources supported (Xtream Codes API, M3U URL, local file, Stalker/MAC portal, device-MAC upload via website)

### Takeaway

Two input patterns split this field: Android/iOS-first players (Smarters, XCIPTV, Purple) take an Xtream login or M3U typed into the app, while the smart-TV "activation" players (Smart IPTV, Net IPTV, HotPlayer, SET IPTV, SmartOne, IBO family) show a MAC or device ID on the TV and have the user paste the playlist on a website or scan a QR code. No source found shows Stalker/MAC-portal login in any of the profiled apps.

### Cited Findings

- **IPTV Smarters Pro**: accepts M3U URLs, Xtream Codes API and local playlist files, and several playlists from different providers at once (TROYPOINT, article dated 2026-12-01) — [TROYPOINT](https://troypoint.com/iptv-smarters/)
- **XCIPTV Player**: Xtream Codes API and M3U URL (FireStickTricks, updated 2026-02-01) — [FireStickTricks](https://www.firesticktricks.com/xciptv.html). The vendor's white-label apps support "OTR Panel, XC-compatible panels, EZServer, M3U/M3U Plus, custom API" — [ottrun.com](https://ottrun.com/)
- **HotPlayer / Hot IPTV**: own M3U link or Xtream Codes login; added by QR code shown in the app ("recommended") or by entering the device MAC at hotplayer.app/upload; the website route replaces all existing playlists; up to 3 playlists, switchable; a "Mac lock" stops playlist resets — [hotplayer.app](https://hotplayer.app/)
- **SET IPTV**: M3U links (get.php), Xtream Codes logins and local media files (MP4, AVI, MPG, MP3, AAC); user notes the MAC shown on the app's home screen and enters it with the M3U URL or Xtream login on setsysteme.com, then restarts the app — [setsysteme.com](https://setsysteme.com/)
- **Smart IPTV (SIPTV)**: activation is tied to a MAC/ID entered on the website form; "no channels are included" — [siptv.app/activation](https://siptv.app/activation/)
- **Net IPTV**: site has an Upload page for playlists (mechanism not described on the home page) — [netiptv.eu](https://netiptv.eu/)
- **SmartOne IPTV**: MAC address entered on the website; an "Upload Playlist" page and a "Manage Multiple TVs" page are linked — [smartone-iptv.com](https://smartone-iptv.com/plugin/smart_one/main_activate)
- **Room IPTV**: M3U playlist added by entering an HTTPS URL in the app — [roomiptv-app.com](https://roomiptv-app.com/)
- **IBO Player / IBO Player Pro**: "users must upload their own playlist"; formats listed include m3u8, ts, rtmp and UDP (Pro listing) — [App Store: IBO Player](https://apps.apple.com/us/app/ibo-player/id1547652240), [App Store: Ibo Player Pro](https://apps.apple.com/us/app/ibo-player-pro/id1669696096)
- **SS IPTV**: operator playlists (pick your ISP from a supported list), custom uploaded playlists, and an online playlist editor — [ss-iptv.com](https://ss-iptv.com/en/)
- **OTT Player**: account-based; users upload and edit playlists on the service and combine sources into one playlist, with channel order editable — [ottplayer.tv](https://ottplayer.tv/)
- **Purple Playlist Player (iOS)**: described on the store as a player for personal files and streams from "internet service providers, HTTP servers, local networks, home media servers, NAS devices, network tuners, and security cameras" — [App Store](https://apps.apple.com/us/app/purple-playlist-player/id1547219704)

### Inferences

- The website-upload model exists because typing a long URL with a TV remote is painful; HotPlayer's QR code is the modernized version of the same idea. Tuned's phone-to-TV sign-in relay is the same job done without exposing a playlist to a third-party website keyed only by a MAC.
- MAC-keyed upload pages mean anyone who knows a device's MAC can replace its playlist; HotPlayer's "Mac lock" feature is evidence that this is a real problem for users.

### Gaps

- Stalker/MAC-portal support: not confirmed for any app here. Not found on any page fetched.
- Playlist-source details for Duplex Play, Flix IPTV, Bob Player, Vu Player Pro: official pages unreachable (404/403) or not located; unverified.
- Smarters' own feature page (iptvsmarters.com) could not be fetched, so its source list rests on TROYPOINT.

## Live TV features (EPG, catch-up, recording, timeshift, multi-screen, favourites, parental control, sorting, external players)

### Takeaway

Smarters and XCIPTV carry the full classic set (EPG, catch-up, recording, parental PIN, multi-screen, external players); the smart-TV activation players are far thinner, typically favourites, search, sorting, a PIN and channel-number entry.

### Cited Findings

- **IPTV Smarters Pro**: EPG, live TV recording, parental controls and PIN locking, multi-screen view for up to 4 channels, external player integration (MX Player, VLC), advanced hardware decoding settings (TROYPOINT, 2026-12-01) — [TROYPOINT](https://troypoint.com/iptv-smarters/)
- **Smarters Player Lite vs Pro**: Lite has Live TV, Movies, Series, EPG, catch-up, favourites, parental PIN, recording and search; Pro adds multi-screen and finer parental controls (download-site description, not the vendor) — [free-codecs.com](https://free-codecs.com/download/smarters-player-lite.htm)
- **XCIPTV Player**: built-in ExoPlayer and VLC players, EPG, Catch Up TV, parental controls, Favourites tab, built-in speed test, multi-screen (FireStickTricks, updated 2026-02-01) — [FireStickTricks](https://www.firesticktricks.com/xciptv.html)
- **OTTRUN white-label apps**: live TV, movies, series, catch-up, TV guide, recording and reminders, parental control, built-in VPN — [ottrun.com](https://ottrun.com/)
- **Purple (vendor site)**: "4K Smart Player", advanced EPG, catch-up, multi-view and picture-in-picture, profiles with PIN lock — [purplesmarttv.com](https://purplesmarttv.com/). The iOS listing's recent notes mention picture-in-picture, multiple profiles, cloud favourites and sync, and cloud recording — [App Store](https://apps.apple.com/us/app/purple-playlist-player/id1547219704)
- **HotPlayer**: favourites list, channel switching by number on the remote, keyword search, A–Z / Z–A sorting, parental controls with PIN — [hotplayer.app](https://hotplayer.app/)
- **SS IPTV**: TV guide with a viewing scheduler that switches channel at a chosen time — [ss-iptv.com](https://ss-iptv.com/en/)
- **OTT Player**: EPG and editable channel order — [ottplayer.tv](https://ottplayer.tv/)
- **Net IPTV**: site describes only "a media player with a library, favorites, and playlists" — [netiptv.eu](https://netiptv.eu/)

### Inferences

- Multi-screen (up to 4 channels in Smarters, multi-view in Purple, multi-screen in XCIPTV) is a headline feature for the three white-label leaders. Tuned has ruled it out on purpose (one stream connection), so the comparison should present that as a stated position, not a missing feature.
- Purple is the only one found selling recording as a cloud add-on (storage tiers); the others record to the device.

### Gaps

- Timeshift / live pause: no page fetched mentions it for any app here.
- Live feature lists for Smart IPTV, IBO Player, Duplex Play, Flix IPTV, SET IPTV, Bob Player, SmartOne, Room IPTV, Vu Player Pro: official pages give little or nothing beyond "media player"; unverified.

## VOD features (Movies/Series, TMDB metadata, continue watching, downloads, subtitles)

### Takeaway

Movies and Series sections are universal among the Xtream-capable players; metadata is thin (IMDb data in XCIPTV, posters and trailers in IBO) and no page fetched documents offline downloads in any of them.

### Cited Findings

- **XCIPTV**: Live TV and VOD "with IMDb data" — [FireStickTricks](https://www.firesticktricks.com/xciptv.html)
- **IBO Player / IBO Player Pro**: movie posters and trailers, poster and information support for movies and series, audio and subtitle language selection for movies and series, VLC player, 4K streaming, three themes — [App Store: IBO Player](https://apps.apple.com/us/app/ibo-player/id1547652240), [App Store: Ibo Player Pro](https://apps.apple.com/us/app/ibo-player-pro/id1669696096)
- **Purple (vendor site)**: video on demand, movie and series posters with resume playback, AI-powered search and recommendations, subtitle settings — [purplesmarttv.com](https://purplesmarttv.com/)
- **Smarters Player Lite**: Movies and Series sections alongside Live TV — [free-codecs.com](https://free-codecs.com/download/smarters-player-lite.htm)

### Inferences

- None of the fetched pages mentions TMDB by name, real episode names, actor pages, Trakt/Simkl or OpenSubtitles search; these look like open ground for Tuned, subject to the gap below.

### Gaps

- TMDB use, continue watching, downloads and subtitle search in Smarters Pro: vendor page unreachable; unverified.
- VOD features of Smart IPTV, Net IPTV, HotPlayer, SET IPTV, Duplex, Flix, SS IPTV, OTT Player: not stated on pages fetched.

## Other features and platforms (profiles, multiple playlists, cast, PiP, speed test, VPN, themes, languages, cloud sync, remote management; platform coverage per app)

### Takeaway

Platform breadth is the real moat of this group: HotPlayer, Net IPTV, Purple and Room IPTV list Samsung Tizen, LG webOS and often Roku, Hisense VIDAA and Apple TV. No page fetched lists Vega OS for any of them.

### Cited Findings

Platforms

- **IPTV Smarters Pro**: Fire TV/Firestick, Android TV and Google TV, Apple TV 4K, iPhone and iPad, Windows and Mac, Android phones and tablets, plus browser-based web player (TROYPOINT, 2026-12-01) — [TROYPOINT](https://troypoint.com/iptv-smarters/). One 2026 review site says the Apple, Samsung and LG versions remain in their stores (secondary, unverified) — [genovatv.net](https://www.genovatv.net/en/iptv-apps/iptv-smarters-pro)
- **Smarters Player Lite (Apple)**: iPhone, iPad, iPod touch, Apple TV, Apple Vision, and Apple-silicon Macs (macOS 12.5+) — [App Store](https://apps.apple.com/us/app/smarters-player-lite/id1628995509)
- **XCIPTV**: FireStick, Android TV/Google TV boxes, Android phones; Windows/Mac only through an emulator — [FireStickTricks](https://www.firesticktricks.com/xciptv.html). OTTRUN builds white-label apps for Android, iOS, tvOS and web — [ottrun.com](https://ottrun.com/)
- **Purple**: Fire TV, Roku, Android TV, Apple TV, LG webOS, Samsung Smart TV, Android, iOS, Windows, macOS, web, PS5 (Purple Grand Player), Apple Vision Pro and Meta Quest; also sells a Purple VPN Router and Purple Android TV Box — [purplesmarttv.com](https://purplesmarttv.com/)
- **IBO Player / IBO Player Pro (Apple)**: iPhone, iPad, Mac, Apple Vision, Apple TV — [App Store: IBO Player](https://apps.apple.com/us/app/ibo-player/id1547652240). A Roku community post says IBO Player Pro is in the Roku store (user comment, undated in search result; unverified) — [Roku Community](https://community.roku.com/t5/Channels-viewing/IPTV-Smarters-Pro-How-do-I-add/m-p/966170/highlight/true)
- **Net IPTV**: Samsung Tizen (2016 onward), LG webOS, Android phones/tablets/TV boxes/TVs, iOS, iPadOS, Apple TV, Hisense/VIDAA, Fire TV by sideloading — [netiptv.eu](https://netiptv.eu/)
- **HotPlayer**: Samsung Tizen, LG webOS, Android TV, Fire TV, Hisense/VIDAA, Titan OS, Whale TV, Roku, Android phones (APK / Downloader code / APKPure), iPhone, iPad, Apple TV, Mac, Windows (Microsoft Store) — [hotplayer.app](https://hotplayer.app/)
- **SET IPTV**: smart TVs, Android TV and boxes, Android tablets — [setsysteme.com](https://setsysteme.com/)
- **Room IPTV**: Samsung Tizen, LG webOS ("availability varies"), Android, Roku ("confirm model and region") — [roomiptv-app.com](https://roomiptv-app.com/)
- **OTT Player**: Android, iOS, Samsung Smart TV, LG NetCast and webOS; page title also lists Windows Mobile, macOS, Dreambox, Openbox — [ottplayer.tv](https://ottplayer.tv/)
- **SS IPTV**: smart TVs; "first of its kind" in LG Smart World and winner of LG's Smart TV Apps Contest 2012 — [ss-iptv.com](https://ss-iptv.com/en/)

Other features

- **Purple**: profiles with PIN lock, multi-language, rebranding and UI design, payment gateway for card and crypto, cloud favourites and sync, cloud recording — [purplesmarttv.com](https://purplesmarttv.com/), [App Store](https://apps.apple.com/us/app/purple-playlist-player/id1547219704)
- **OTTRUN white-label apps**: built-in VPN; cloud-based app management, panel address management, user analytics, remote app-settings control, messages and announcements; monetization through AdMob banners, VAST video ads, Prebid banners and custom banners — [ottrun.com](https://ottrun.com/)
- **XCIPTV**: built-in speed test — [FireStickTricks](https://www.firesticktricks.com/xciptv.html)
- **Smarters Player Lite**: English only on the App Store listing — [App Store](https://apps.apple.com/us/app/smarters-player-lite/id1628995509)
- **IBO**: three themes; the vendor's store also sells "IBO VPN PLAYER" and "IBOX VPN Player" variants and an "IBOSOL Credit" dashboard for managing multiple players — [activation.iboplayer.com](https://activation.iboplayer.com/)
- **SmartOne IPTV**: site in English, Arabic, Spanish and French; "Manage Multiple TVs" page — [smartone-iptv.com](https://smartone-iptv.com/plugin/smart_one/main_activate)

### Inferences

- The white-label vendors (OTTRUN, Purple) sell providers a remote-control plane: change the server address, push announcements and insert ads into users' apps. That is a provider feature, not a viewer feature, and it is the opposite of Tuned's "no build fills in a server" rule.
- Titan OS, Whale TV, VIDAA and Roku coverage by HotPlayer shows where the long tail of TV platforms is being served; Tuned covers Android TV, Fire OS, Tizen and Vega.

### Gaps

- Chromecast / AirPlay support: not stated on any page fetched.
- Vega OS support: no mention found for any app.
- Platform lists for Smart IPTV, Duplex Play, Flix IPTV, Bob Player, Vu Player Pro, SmartOne: not stated on reachable pages.
- Samsung / LG / Roku / Amazon store listings could not be read directly (no public web listing for Samsung and LG TV stores; Amazon search returned 503).

## Business model and pricing: who pays, exact prices, white-label fees, claimed customer numbers

### Takeaway

Three models: (1) free player funded by ads, a small premium unlock and paid rebrands for providers (Smarters, XCIPTV); (2) per-device activation, roughly €5–7 a year or €9–15 once, paid by the viewer or bought in bulk by resellers (SIPTV, Net IPTV, IBO, Room, SmartOne, SET, HotPlayer); (3) subscription with cloud add-ons (Purple on iOS). No vendor publishes its white-label price; every rebrand figure found comes from freelancers or a competitor's blog.

### Cited Findings

End-user prices

| App                             | Price (date read 2026-12-05 unless noted)                                                                                                                                                                                    | Trial                    | Source                                                                                                                                                                                               |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Smarters Player Lite (Apple)    | Free; "Premium Version" in-app purchase $1.99                                                                                                                                                                                | n/a                      | [App Store](https://apps.apple.com/us/app/smarters-player-lite/id1628995509)                                                                                                                         |
| IPTV Smarters Pro (Android APK) | Free, "core player remains 100% free" (2026-12-01)                                                                                                                                                                           | n/a                      | [TROYPOINT](https://troypoint.com/iptv-smarters/)                                                                                                                                                    |
| XCIPTV Player                   | Free with ads, no in-app purchases                                                                                                                                                                                           | n/a                      | [AppGoblin](https://appgoblin.info/apps/com.nathnetwork.xciptv)                                                                                                                                      |
| Purple Playlist Player (iOS)    | In-app: 6 months $5.99, yearly $14.99, lifetime $49.99; cloud recording $9.99 / $14.99 / $19.99 a month for 25 / 50 / 100 GB. The description text still says monthly $1.99, annual $9.99 (conflict inside the same listing) | not stated               | [App Store](https://apps.apple.com/us/app/purple-playlist-player/id1547219704)                                                                                                                       |
| IBO Player (iOS)                | In-app "Active subscription" $9.99                                                                                                                                                                                           | 7 days                   | [App Store](https://apps.apple.com/us/app/ibo-player/id1547652240)                                                                                                                                   |
| Ibo Player Pro (iOS)            | In-app "Activation" $5.99                                                                                                                                                                                                    | 7 days                   | [App Store](https://apps.apple.com/us/app/ibo-player-pro/id1669696096)                                                                                                                               |
| IBO Player Pro (vendor store)   | €5 for 1 year, €10 lifetime (search snippet of the product page; a Dutch article says the same as of 2026-09-16)                                                                                                             | 7 days                   | [activation.iboplayer.com product](https://activation.iboplayer.com/product-details/ec36e9b4-8034-4844-84de-77e9173be7f5), [iptvnederland4k.net](https://iptvnederland4k.net/ibo-player-pro-kosten/) |
| Smart IPTV (SIPTV)              | €5.49 one-time per TV/device                                                                                                                                                                                                 | not stated on page       | [siptv.app](https://siptv.app/activation/)                                                                                                                                                           |
| Net IPTV                        | €6.79 per device for 24 months; unlimited licence €10.99 on a Cyber Week promotion, normally €13.99                                                                                                                          | not stated               | [netiptv.eu](https://netiptv.eu/)                                                                                                                                                                    |
| HotPlayer                       | One-time payment, no auto-renewal; amounts not shown on the home page                                                                                                                                                        | 30 days per installation | [hotplayer.app](https://hotplayer.app/)                                                                                                                                                              |
| SET IPTV                        | 170 MAD (about €15.42) lifetime, tied to one MAC, not transferable                                                                                                                                                           | 7 days, no card          | [setsysteme.com](https://setsysteme.com/)                                                                                                                                                            |
| SmartOne IPTV                   | €12.99 lifetime or €2.50 a year, per TV/device                                                                                                                                                                               | 15 days                  | [smartone-iptv.com](https://smartone-iptv.com/plugin/smart_one/main_activate)                                                                                                                        |
| Room IPTV                       | €5.55 for 12 months or €8.79 lifetime, one device, non-refundable                                                                                                                                                            | 7 days                   | [roomiptv-app.com](https://roomiptv-app.com/)                                                                                                                                                        |
| OTT Player                      | Free, no ads, no in-app purchases                                                                                                                                                                                            | n/a                      | [AppGoblin](https://appgoblin.info/apps/es.ottplayer.tv), [ottplayer.tv](https://ottplayer.tv/)                                                                                                      |
| Duplex Play                     | €11.00 for 1 year on duplexplay.net (reseller-style store; could not confirm it is official; certificate expired on fetch)                                                                                                   | unverified               | [duplexplay.net](https://www.duplexplay.net/product/duplex-play-activation-1-year/)                                                                                                                  |
| Vu Player Pro                   | €9.99 lifetime on one seller; same page describes an €8.00 one-time fee per device (reseller, unverified)                                                                                                                    | unverified               | [iboplayer.net](https://iboplayer.net/product/vu-player-pro/)                                                                                                                                        |
| Flix IPTV                       | "5 € / an ou 12 € à vie" on a French reseller page whose layout is ambiguous; **unverified**                                                                                                                                 | unverified               | [lecteurtvpro.com](https://lecteurtvpro.com/contact&gsessionid=PDeFn1ZSzyxAItDhd6e8C-6nMBipfsRVgVkzhfo4k1DqKBqoLY8OmA)                                                                               |

Other price points

- App Store regional prices for IBO Player activation seen in search results: AED 22.99 (UAE), £9.99 (UK), €6.99 (Italy) — [App Store UAE](https://apps.apple.com/ae/app/ibo-player-pro/id1669696096), [App Store UK](https://apps.apple.com/gb/app/ibo-player/id1547652240), [App Store Italy](https://apps.apple.com/it/app/ibo-player-pro/id1669696096)
- Grey-market IBO activations: "IBO Player & Pro – Lifetime" at $4.50 and a lifetime activation at $8.00 on a voucher marketplace — [buysellvouchers.com](https://www.buysellvouchers.com/en/products/view/ibo-player-gift-cards/a85b5303935303/)
- Duplex Pro (a separate product from Duplex Play) lists €4 a year and €8 one-time — [duplexprotv.com](https://duplexprotv.com/)

Reseller and bulk models

- **SET IPTV**: resellers buy packs of units; 1 unit = 1 lifetime activation or 4 one-year activations; pack prices not listed — [setsysteme.com](https://setsysteme.com/)
- **HotPlayer**: reseller "packs with exceptional discounts"; prices not listed — [hotplayer.app](https://hotplayer.app/)
- **Net IPTV**: "Bulk Licenses" panel linked; prices not listed — [netiptv.eu](https://netiptv.eu/)
- **IBO DEV**: one licence store sells about 30 near-identical branded players (IBO Player, IBO Player Pro, IBO Play, IBO TV Player, IBO STB, IBO VPN Player, BOB Player, BOB Premium, BobPro, Duplex TV Player, All Player, ABE Player, MAC Player, Virginia Player, IBOSS, IBOXX, Family 4K, FlixNet, Hush, King4kPlayer, KTN, CR Player, SmartOne Pro, Messi Player, HQ Player, Zero Player and more), each with a 7-day trial, plus "IBOSOL Credit", a dashboard for managing multiple players — [activation.iboplayer.com](https://activation.iboplayer.com/)

White-label / rebrand

- **OTTRUN (XCIPTV)**: sells white-label apps published under the customer's own developer account, the OTR Panel, custom app development and API integration; no prices on the site ("Order your branded app" through cp.ottrun.com). Claims over 100 "happy providers", more than 30 million devices / 30M downloads, a 4+ star Android rating across over 14K reviews, and building streaming apps since 2010 — [ottrun.com](https://ottrun.com/)
- **Purple Smart TV**: custom player apps, admin/CMS panel, payment-gateway integration (card and crypto), hosting and updates; no prices; shows "4.5/5 based on 345 reviews"; no customer count — [purplesmarttv.com](https://purplesmarttv.com/)
- **WHMCS Smarters**: G2 says the vendor has not published pricing and the profile has been inactive for over a year — [G2](https://www.g2.com/products/whmcs-smarters/pricing)
- A competitor's guide claims an official Smarters rebrand costs "$50 to $400+"; another guide on the same site says Smarters has no official rebrand programme and all rebrands are unauthorized. Both come from a rival that sells its own player — [xtream-masters comparison](https://xtream-masters.com/guide/iptv_smarters_vs_ibo_player.php); contradicted by [xtream-masters rebrand guide](https://xtream-masters.com/guide/best_iptv_player_to_rebrand_2026.php)
- Freelance (unofficial) rebrands of Smarters / XCIPTV / TiviMate / IBO: $20 for a logo and icon swap, $150 for name, logo, DNS and admin panel on Fiverr; $19–$99 bids on Freelancer — [Fiverr (Alincoa)](https://www.fiverr.com/alincoa/rebrand-latest-smarters-pro-iptv-for-you-with-your-logo), [Fiverr (Smartteamtv)](https://www.fiverr.com/smartteamtv/rebrand-iptv-smarters-xciptv-p2p-iptv-tivimate-with-multi-dns-and-panel-ibo), [Freelancer](https://www.freelancer.com/projects/logo-design/iptv-smarters-pro-rebrand)
- The same competitor guide says later changes (DNS update, splash screen) cost $50–$150 each — [xtream-masters how-to](https://xtream-masters.com/guide/how_to_rebrand_iptv_app_guide.php)

User complaints about the activation model (unverified individual reviews)

- Reviews report a "lifetime" IBO licence lapsing after a year and refusal to transfer a licence after a TV broke; reviewers warn of copycat activation sites — [Trustpilot](https://nz.trustpilot.com/review/iboproapp.com)
- A review site warns that dozens of fraudulent domains charge far more than the roughly €8 lifetime cost — [telunotv.shop](https://telunotv.shop/ibo-player-iptv-review-truth-activation-guide/)
- HotPlayer itself says unaffiliated sites use its name to sell IPTV — [hotplayer.app](https://hotplayer.app/)

### Inferences

- The going rate a viewer accepts for a smart-TV player is about €5–7 a year or €9–15 once, per device. Tuned's per-account seats are a different unit; the comparison should convert both to "cost for a household with two TVs and a phone".
- Licences tied to a MAC and marked non-transferable and non-refundable are the main source of bad reviews; an account-based licence that survives a new TV is a clear selling point.
- The IBO DEV store shows the white-label economics from the other side: one code base, about 30 brand names, each activated per device. Providers hand customers "their" player and the vendor collects activations.
- White-label pricing is deliberately opaque (quote on request at OTTRUN, Purple and WHMCS Smarters).

### Gaps

- Official WHMCS Smarters rebrand price list and customer count: whmcssmarters.com and iptvsmarters.com could not be fetched; unverified.
- HotPlayer, Duplex Play, Flix IPTV and Bob Player official prices: not obtained from a primary page.
- IBO Player (non-Pro) vendor-store price: product page not fetched; only the App Store price is confirmed.
- Reseller credit prices for every vendor: not published on reachable pages.
- SS IPTV price: not stated on its site (it is advertising- and operator-funded by its own description of broadcaster and advertiser sections; cost to viewers unverified).

## Store listing status, removals and legal actions

### Takeaway

IPTV Smarters Pro has been pulled from Google Play repeatedly (three times by October 2019, a Madrid court order in December 2022, and again in the JioStar sweep of 36 player apps reported on 4 March 2026) and is not on Google Play or Amazon now; the vendor's Smarters Player Lite remains on Apple's store with very large numbers. XCIPTV was named in the same March 2026 sweep but a tracker shows a live Play listing updated on 2026-08-12, so it appears to be back.

### Cited Findings

IPTV Smarters Pro

- 8 October 2019: removed from Google Play after an undisclosed complaint; developer Amanpreet Singh of New Spark Technology said it was the third deletion, called it "just a false complaint as usual", and said "As it's just a video player, that's why it will be back very soon"; an earlier takedown that year lasted 10 days; the iOS version stayed up — [TorrentFreak](https://torrentfreak.com/popular-iptv-smarters-app-removed-from-google-play-following-complaint/)
- 4 January 2022: a DMCA notice targeted 16 iptvsmarters.com URLs; early 2022 LaLiga flagged the app to the European Commission; December 2022 the EU Piracy Watch List named IPTV Smarters; a 12 December 2022 notice sought delisting of the Play page and over 140 URLs — [TorrentFreak](https://torrentfreak.com/laliga-court-orders-google-to-wipe-iptv-smarters-pro-from-play-store-230102/)
- 22 December 2022: Investigating Court No. 53 of Madrid, on LaLiga's request with a prosecutor's report and a National Police (UDEV) report, ordered the app withdrawn from Google Play. The order covered store removal, not deletion from devices. At publication (2 January 2023) the app was still listed in Spain. The developer's site said: "We don't provide or Sell any Subscriptions, Stream and Content. We are a Software Development Company." — [TorrentFreak](https://torrentfreak.com/laliga-court-orders-google-to-wipe-iptv-smarters-pro-from-play-store-230102/)
- January 2023: a blog reported that only Smarters Player Lite was left on the Play Store — [Dimitrology](https://dimitrology.com/iptv-smarters-pro-removed-from-google-play-store-by-laliga-court-order/)
- 4 March 2026: JioStar secured removal of 36 IPTV apps from Google Play and the iOS App Store during the ICC Men's T20 World Cup 2026, with more than 26.11 million combined downloads; named apps are XCIPTV, Televizo, IPTV Smarters Pro, VU IPTV Player and XTV Ultra IPTV Media Player. The article ties 141 suspended websites and 279 ISP-level blocks to a Delhi High Court dynamic injunction but does not say what process removed the apps — [Storyboard18](https://www.storyboard18.com/ott-news/google-play-ios-purge-36-iptv-apps-with-26-million-downloads-taken-down-amid-t20-world-cup-91220.htm); same story at [Indian Television](https://indiantelevision.com/iworld/jiostar-removes-36-iptv-apps-from-google-play-and-app-store/) (returned 502 on fetch)
- AppGoblin's record for `com.nst.iptvsmarterstvbox` (developer WHMCS SMARTERS): store last updated 2021-11-15, crawl failed, "removed … and is no longer live", last crawled 2026-11-17 — [AppGoblin](https://appgoblin.info/apps/com.nst.iptvsmarterstvbox)
- 1 December 2026: not listed on Amazon or Google Play; sideloaded APK only; current stable version v3.1.5 (TROYPOINT attributes the Play removal to 2019) — [TROYPOINT](https://troypoint.com/iptv-smarters/)
- Other dates for the 2026 removal conflict: a search summary cites AppBrain giving 20 May 2026 for a listing under package `com.iptivui.vaconce` (very likely a clone, not the vendor's package; page returned 403) and a blog saying "since August 2026" — [AppBrain](https://www.appbrain.com/app/iptv-smarters-pro/com.iptivui.vaconce), [au-iptv.com.au](https://au-iptv.com.au/iptv-smarters-pro-is-gone-best-replacements-2026/)
- A 2026 explainer says the Google Play listing returns "not found", that a different app "IPTV Smarters Player Lite" on the App Store is sold by Smart Widget Labs Company Limited (not WHMCS Smarters), and that circulating APKs are "not always the original" — [iptvguard.app](https://iptvguard.app/en/blog/iptv-smarters-pro)

Smarters Player Lite

- Live on Apple's App Store under seller WHMCS Smarters, version 1.4.3 dated 26 November (2026 per AppGoblin) — [App Store](https://apps.apple.com/us/app/smarters-player-lite/id1628995509), [AppGoblin](https://appgoblin.info/apps/1628995509)
- A download site says the genuine WHMCS Smarters build is "not on Google Play at the moment" and that similarly named listings belong to other publishers (Android build 5.1, updated 6 September) — [free-codecs.com](https://free-codecs.com/download/smarters-player-lite.htm)

XCIPTV

- "Previously available on the Google Play Store, but it has since been removed" and "currently unavailable on Amazon" (updated 2026-02-01) — [FireStickTricks](https://www.firesticktricks.com/xciptv.html); named in the March 2026 JioStar removals — [Storyboard18](https://www.storyboard18.com/ott-news/google-play-ios-purge-36-iptv-apps-with-26-million-downloads-taken-down-amid-t20-world-cup-91220.htm); contradicted by a tracker showing a successful crawl with store update dated 2026-08-12 — [AppGoblin](https://appgoblin.info/apps/com.nathnetwork.xciptv), and by Google Play's OTTRUN developer page listing XCIPTV PLAYER at 3.8 stars on 2026-12-05 — [Google Play](https://play.google.com/store/apps/developer?id=OTTRUN)
- The US App Store URL tried for XCIPTV returned 404 (the id was a guess, so this does not prove absence) — [App Store](https://apps.apple.com/us/app/xciptv-player/id1481346614)

Purple

- AppGoblin's record for `com.purple.iptv.player` ("IPTV Smart Purple Player – No Ads", Purple Smart TV): store last updated 2020-12-23, crawl failed, marked removed, last crawled 2026-11-18; the Play URL returned 404 on 2026-12-05 — [AppGoblin](https://appgoblin.info/apps/com.purple.iptv.player), [Google Play](https://play.google.com/store/apps/details?id=com.purple.iptv.player&hl=en_US)
- Purple Smart TV LLC still publishes several apps on Apple's store (Purple Playlist Player, Purple Easy, Purple IPTV Lite) — [App Store](https://apps.apple.com/us/app/purple-playlist-player/id1547219704), [Purple Easy](https://apps.apple.com/us/app/-/id6752685536), [Purple IPTV Lite](https://apps.apple.com/us/app/-/id6749171817)

Smart IPTV, SS IPTV and Samsung

- Samsung community threads from 2018–2021 describe Smart IPTV and SS IPTV disappearing from Samsung's TV store; a moderator said apps that do not follow guidelines are removed; users blamed a Spanish broadcaster's complaint (forum claim, unverified) — [Samsung Community: Smart IPTV](https://eu.community.samsung.com/t5/TV/Samsung-removing-SMART-IPTV-from-Apps-after-update/m-p/552406), [Samsung Community: SS IPTV](https://eu.community.samsung.com/t5/TV/Hey-where-is-SS-IPTV-app-gone/m-p/1208923/highlight/true)
- Smart IPTV was blocked by ISPs in Spain (reported April 2024) — [TorrentFreak](https://torrentfreak.com/laliga-targets-apple-google-bosses-for-failing-to-remote-delete-iptv-app-240422/)

Wider legal pattern against player apps

- Newplay (an M3U player by ITECH SLU): a Cieza court order in April 2022; Google, Apple and Huawei removed it; in April 2024 LaLiga asked the judge to charge the local directors of Google, Apple and Huawei with "serious disobedience" (up to a year in prison) for not blocking already-installed copies; over 900,000 Play downloads in Spain in 2021; LaLiga's president said 58 apps with about one million Spanish downloads had been "eliminated" (September 2023) — [TorrentFreak](https://torrentfreak.com/laliga-targets-apple-google-bosses-for-failing-to-remote-delete-iptv-app-240422/)
- Perfect Player was removed from Google Play in October 2019 after a complaint the developer called bogus — [TorrentFreak](https://torrentfreak.com/google-play-removes-perfect-player-after-bogus-copyright-complaint-191019/)
- During the same 2026 tournament JioStar also acted against 15 more third-party apps (about 11.5 million traffic instances) — [Adgully](https://www.adgully.com/post/12764/jiostar-intensifies-anti-piracy-enforcement-during-icc-mens-t20-world-cup-2026)
- Roku's policy page (updated February 2026) says it removes channels that violate its terms and takes piracy reports seriously — [Roku Support](https://support.roku.com/en-gb/article/360004150534)
- IBO Player Pro's Google Play URL (`com.ibopro.player`, a guessed package id) returned 404 on 2026-12-05; this does not establish removal — [Google Play](https://play.google.com/store/apps/details?id=com.ibopro.player&hl=en_US)

### Inferences

- Being a pure player with no content has not protected apps from store removal: rights holders (LaLiga, JioStar) now target high-download players directly, and stores comply without a published court order in the 2026 case. A player whose name is attached to pirate services at scale is the one that gets pulled; Tuned's rule that store builds never name a provider, channel or sports brand is the relevant defence.
- Smarters' removals left a vacuum on Google Play that clones fill (similarly named listings by other publishers; "IPTV Smarters Player Lite" by an unrelated seller on iOS). Brand confusion is high and a clean, verifiable store presence is itself a differentiator.
- LaLiga's push for "remote delete" of installed apps is a risk to watch for any player distributed through stores.

### Gaps

- No primary statement from Google, Apple, WHMCS Smarters or OTTRUN about the March 2026 removals was found; the mechanism (court order, DMCA, policy complaint) is unknown.
- Whether IPTV Smarters Pro is currently on the Apple App Store, Samsung, LG, Roku or Microsoft stores: not verified directly.
- Exact date XCIPTV returned to Google Play: unknown.
- No ACE/MPA action against any of the profiled player apps was found (ACE actions located concern content apps such as LiveNetTV, UlangoTV and ApolloTV, which are out of scope).
- Current Samsung/LG store status of Smart IPTV and SS IPTV in 2026: not verified.
- Store status of Duplex Play, Flix IPTV, Net IPTV, SET IPTV, Bob Player, Vu Player Pro, Room IPTV, SmartOne on each TV store: not verified.

## Ratings, rating counts, install bands and last-updated dates

### Takeaway

Smarters Player Lite on Apple is the giant of the group (4.8 from 460K ratings in the US store alone; a tracker estimates 91.3M installs and 1.8M ratings worldwide); XCIPTV on Google Play shows 25.5M+ installs. The MAC-activation players have almost no visible store ratings because they live in TV stores and on sideloaded APKs.

### Cited Findings

| App (store)                                                  | Rating     | Ratings            | Installs                 | Last updated                    | Read on            | Source                                                                         |
| ------------------------------------------------------------ | ---------- | ------------------ | ------------------------ | ------------------------------- | ------------------ | ------------------------------------------------------------------------------ |
| Smarters Player Lite (Apple, US)                             | 4.8        | 460K               | not shown                | v1.4.3, 26 Nov                  | 2026-12-05         | [App Store](https://apps.apple.com/us/app/smarters-player-lite/id1628995509)   |
| Smarters Player Lite (Apple, tracker, appears global)        | 4.72       | 1.8M               | 91.3M (tracker estimate) | 2026-11-26; released 2022-06-16 | 2026-12-05         | [AppGoblin](https://appgoblin.info/apps/1628995509)                            |
| Smarters Player Lite (Apple, other trackers, undated)        | 4.80       | 431,129            | n/a                      | n/a                             | search result      | [chrome-stats](https://chrome-stats.com/d/id1628995509)                        |
| IPTV Smarters Pro (Google Play, `com.nst.iptvsmarterstvbox`) | none shown | none               | none                     | 2021-11-15; marked removed      | crawled 2026-11-17 | [AppGoblin](https://appgoblin.info/apps/com.nst.iptvsmarterstvbox)             |
| XCIPTV Player (Google Play)                                  | 4.02       | 49K                | 25.5M+                   | 2026-08-12; released 2018-08-05 | 2026-12-05         | [AppGoblin](https://appgoblin.info/apps/com.nathnetwork.xciptv)                |
| XCIPTV Player (Google Play developer page)                   | 3.8        | not shown          | not shown                | not shown                       | 2026-12-05         | [Google Play](https://play.google.com/store/apps/developer?id=OTTRUN)          |
| XCIPTV (vendor claim)                                        | "4+ stars" | "over 14K reviews" | "30M+ downloads"         | n/a                             | 2026-12-05         | [ottrun.com](https://ottrun.com/)                                              |
| Purple Playlist Player (Apple, US)                           | 4.6        | 2.2K               | not shown                | v7.5, 27 May                    | 2026-12-05         | [App Store](https://apps.apple.com/us/app/purple-playlist-player/id1547219704) |
| IPTV Smart Purple Player (Google Play)                       | none       | none               | none                     | 2020-12-23; marked removed      | crawled 2026-11-18 | [AppGoblin](https://appgoblin.info/apps/com.purple.iptv.player)                |
| IBO Player (Apple, US)                                       | 2.8        | 26                 | not shown                | v2.8.2, 20 May                  | 2026-12-05         | [App Store](https://apps.apple.com/us/app/ibo-player/id1547652240)             |
| Ibo Player Pro (Apple, US)                                   | 4.2        | 5                  | not shown                | v1.5, 12 Mar                    | 2026-12-05         | [App Store](https://apps.apple.com/us/app/ibo-player-pro/id1669696096)         |
| OttPlayer (Google Play)                                      | 4.17       | 81K                | 5.8M                     | 2026-11-22; released 2015-02-26 | 2026-12-05         | [AppGoblin](https://appgoblin.info/apps/es.ottplayer.tv)                       |

- The XCIPTV rating differs between sources (4.02 on the tracker, 3.8 on Google Play's developer page, both read 2026-12-05); Google Play's own figure is the primary one.
- App Store "last version" dates do not show the year on the listing; the Smarters date is confirmed as 2026 by the tracker, the others are not.
- The 36 apps removed in March 2026 had more than 26.11 million downloads combined — [Storyboard18](https://www.storyboard18.com/ott-news/google-play-ios-purge-36-iptv-apps-with-26-million-downloads-taken-down-amid-t20-world-cup-91220.htm)

### Inferences

- Smarters' centre of gravity has moved to Apple platforms: the US rating count alone dwarfs every other app here, while its Android distribution is now sideload-only.
- IBO's tiny App Store rating counts against its heavy presence in reseller channels show its users are on smart TVs, not phones.

### Gaps

- Google Play's own rating count, install band and update date for XCIPTV, Smarters Player Lite and others: Play pages came back truncated; figures above are from a tracker.
- AppBrain (403), AppMagic and Sensor Tower public pages: not obtained.
- Amazon Appstore ratings for any app: Amazon returned 503.
- Samsung, LG and Roku store ratings: no public web listings found.
- APKPure / Aptoide download counters for sideload-only apps: not collected.
- No ratings found at all for Smart IPTV, SS IPTV, Net IPTV, HotPlayer, Flix IPTV, SET IPTV, Duplex Play, Bob Player, SmartOne, Room IPTV, Vu Player Pro.

## Company identity, country and current status per app

### Takeaway

Most of these vendors are small and lightly identified: named entities were found for Smarters (WHMCS Smarters / New Spark Technology), XCIPTV (OTTRUN / Nath Network Telecom Inc), IBO (IBO DEV Ltd., Dubai), Net IPTV (All Software 24 L.L.C-FZ), HotPlayer (STE DIGI VIBES), Room IPTV (RVA MEDIA Company) and Purple (Purple Smart TV LLC); Smart IPTV, SmartOne, SS IPTV and OTT Player name no legal entity on the pages read.

### Cited Findings

- **IPTV Smarters Pro / Smarters Player Lite**: developer Amanpreet Singh of New Spark Technology (2019); store seller name WHMCS Smarters; describes itself as "a Software Development Company"; active (Apple build updated 26 November 2026, Android v3.1.5 sideloaded) — [TorrentFreak 2019](https://torrentfreak.com/popular-iptv-smarters-app-removed-from-google-play-following-complaint/), [App Store](https://apps.apple.com/us/app/smarters-player-lite/id1628995509), [TROYPOINT](https://troypoint.com/iptv-smarters/)
- **XCIPTV Player**: OTTRUN; the App Store link on its site carries the developer name "Nath Network Telecom Inc" and the Android package is `com.nathnetwork.xciptv`; technology partner CDNShark; site copyright 2026; no postal address; also publishes "OTR Remote" — [ottrun.com](https://ottrun.com/), [Google Play](https://play.google.com/store/apps/developer?id=OTTRUN)
- **Purple Player family**: Purple Smart TV LLC (App Store seller); site gives two emails and no address; active — [App Store](https://apps.apple.com/us/app/purple-playlist-player/id1547219704), [purplesmarttv.com](https://purplesmarttv.com/)
- **IBO Player / IBO Player Pro / Bob Player / SmartOne Pro and about 26 sibling brands**: IBO DEV Ltd., Building 13, 24A Street, Abu Hail, Dubai, United Arab Emirates; copyright 2018–2026; App Store seller name is an individual, "ibrahim akoum"; active — [activation.iboplayer.com](https://activation.iboplayer.com/), [App Store](https://apps.apple.com/us/app/ibo-player/id1547652240)
- **Net IPTV**: All Software 24 L.L.C-FZ (footer; the "L.L.C-FZ" form is a UAE free-zone company type); active, running a Cyber Week promotion on 2026-12-05 — [netiptv.eu](https://netiptv.eu/)
- **HotPlayer / Hot IPTV**: "Developed and published by STE DIGI VIBES"; active — [hotplayer.app](https://hotplayer.app/)
- **SET IPTV**: SETSYSTEME; prices in Moroccan dirhams and payment through CMI (a Moroccan card processor); country not stated on the page; active — [setsysteme.com](https://setsysteme.com/)
- **Room IPTV**: "Copyright © 2026 RVA MEDIA Company"; active — [roomiptv-app.com](https://roomiptv-app.com/)
- **Smart IPTV (SIPTV)**: operator not named on the activation page; payments through Paymentwall and PayPal; activation still sold on 2026-12-05 — [siptv.app](https://siptv.app/activation/)
- **SmartOne IPTV**: no company named; site still selling licences — [smartone-iptv.com](https://smartone-iptv.com/plugin/smart_one/main_activate)
- **SS IPTV**: no legal entity named; says it is among the most popular smart-TV apps in the CIS, South America and Europe, with "hundreds" of IPTV operators in Russia and the CIS connected; site copyright 2026 — [ss-iptv.com](https://ss-iptv.com/en/)
- **OTT Player**: no company named; site copyright "2015 – 2022"; Android app updated 2026-11-22 — [ottplayer.tv](https://ottplayer.tv/), [AppGoblin](https://appgoblin.info/apps/es.ottplayer.tv)
- **Duplex Play**: duplexplay.com returned HTTP 404 on 2026-12-05; a "Duplex TV Player" is sold in the IBO DEV licence store, and a separate "Duplex Pro" site exists — [duplexplay.com](https://www.duplexplay.com/), [activation.iboplayer.com](https://activation.iboplayer.com/), [duplexprotv.com](https://duplexprotv.com/)

### Inferences

- SET IPTV is very likely Moroccan (dirham pricing, CMI payments); Net IPTV and IBO DEV are UAE-registered. None of the activation-fee vendors presents as a company in North America or western Europe.
- Duplex Play's original site being dead while the name lives on as an IBO DEV brand suggests the brand has been absorbed or cloned; treat as unconfirmed.
- App Store accounts in individuals' names (IBO) and missing legal entities (SIPTV, SmartOne, OTT Player) are a trust gap a properly identified publisher can exploit.

### Gaps

- Country and registered address for WHMCS Smarters / New Spark Technology: official sites unreachable; commonly reported as India (Mohali) but **unverified** here.
- Country of OTTRUN / Nath Network Telecom Inc, Purple Smart TV LLC, STE DIGI VIBES and RVA MEDIA: not stated on pages read.
- Flix IPTV (flixiptv.eu returned 403), Bob Player, Vu Player Pro: no primary identity page obtained.
- Whether Duplex Play still operates under its original owner: unverified.
- Other Tizen/webOS/Roku players in wide use (e.g. Newplay-style M3U players, "VU IPTV Player", "XTV Ultra IPTV Media Player" named in the JioStar sweep): names recorded, not profiled.
- Revenue and social followings: not researched (out of scope); the only numbers encountered are the vendor claims above.
