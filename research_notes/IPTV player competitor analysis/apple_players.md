# IPTV player apps on Apple platforms (iOS, iPadOS, tvOS, macOS, visionOS) — state on 2026-12-05

**How the numbers were collected (applies to every table below).** All ratings, rating counts, versions, update dates, sellers and base prices were read on 2026-12-05 from Apple's public iTunes Lookup API, one call per storefront: `https://itunes.apple.com/lookup?id=<app id>&country=us|ca|gb`. In-app purchase prices, the platform list and Family Sharing were read the same day from each App Store web page, `https://apps.apple.com/<us|ca|gb>/app/id<app id>`. Chart ranks come from Apple's RSS chart feeds (`https://itunes.apple.com/<cc>/rss/<topfreeapplications|toppaidapplications|topgrossingapplications>/limit=200/genre=<6016 Entertainment|6008 Photo & Video>/json`), which return the top 100 iPhone apps only. Ratings are the all-time average for the storefront. The link in each row is the app's App Store page; swap `us` for `ca` or `gb` to see the other storefronts.

Caveats that apply throughout:

- Apple shows the IAP list without saying which item is a subscription, a one-time unlock, or a retired product. Where the listing or the developer's site explains the plan, that is noted; otherwise the items are listed as Apple shows them.
- "Mac" in a platform list means the listing offers a Mac build (native or Catalyst; Apple does not say which). "iPad app on Mac" means the listing says "Designed for iPad. Not verified for macOS", so it is the iPad app running on Apple silicon. Nearly every listing says "Apple Vision: requires visionOS", which is the iPad app running in compatibility mode; only apps that name Apple Vision in their headline platform list are counted as visionOS apps here.
- The API does not expose tvOS-only ratings, so a tvOS-only app (iPlayTV) shows 0 ratings.
- Feature lists are the developers' own claims from the App Store description, release notes or website. None was tested hands-on.

## 1. Who the apps are: store facts, platforms, developer, status

### Takeaway

The serious Apple-native competitors are UHF, IPTVX, Snappier IPTV, Lume, SWIPTV and Opus, all updated within the last five weeks, all on iPhone, iPad and Apple TV, and three of them (IPTVX, Lume, Opus) now also on Android. Volume is elsewhere: Smarters Player Lite has 459,508 US ratings, about 130 times UHF's 3,569. Chillio is gone from the App Store, iPlayTV's tvOS app has not been updated since 2025-09-24, and the original GSE and Cloud Stream are abandoned but still selling.

### Cited Findings

**Named apps — ratings, version, last update (2026-12-05)**

| App (App Store id)                                                                                                | Seller                           | US rating (count)  | CA rating (count) | GB rating (count) | Version, updated   | First released |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------------- | ------------------ | ----------------- | ----------------- | ------------------ | -------------- |
| [UHF - Love your IPTV Player](https://apps.apple.com/us/app/id6443751726)                                         | Short Wavelength Applications SL | 4.70 (3,569)       | 4.57 (893)        | 4.63 (991)        | 2.11.0, 2026-12-01 | 2023-07-06     |
| [IPTVX](https://apps.apple.com/us/app/id1451470024)                                                               | Bending X - FZE                  | 4.43 (3,195)       | 4.37 (1,062)      | 4.36 (955)        | 25.2.1, 2026-12-02 | 2019-04-04     |
| [Snappier IPTV](https://apps.apple.com/us/app/id1579702567)                                                       | Sarah Bainbridge                 | 4.31 (167)         | 3.85 (34)         | 4.07 (75)         | 5.7.4, 2026-11-03  | 2022-12-17     |
| [IPTV Player - Opus](https://apps.apple.com/us/app/id1592313576)                                                  | BIEL LLC                         | 4.34 (952)         | 3.97 (146)        | 4.12 (262)        | 2.0.2, 2026-12-01  | 2022-06-07     |
| [iPlayTV - IPTV/M3U Player](https://apps.apple.com/us/app/id1072226801) (tvOS only)                               | Andre Silva                      | not exposed (tvOS) | not exposed       | not exposed       | 3.4.8, 2025-09-24  | 2016-02-02     |
| [iPlayTV AIO](https://apps.apple.com/us/app/id1517121326) (iPhone, iPad)                                          | Andre Silva                      | 3.22 (58)          | 3.32 (28)         | 3.67 (21)         | 1.1.0, 2022-09-29  | 2022-09-12     |
| [GSE SMART IPTV PRO](https://apps.apple.com/us/app/id6443923265) (the original GSE)                               | GSE TECHNOLOGY LTD               | 4.25 (1,015)       | 3.94 (140)        | 3.99 (283)        | 1.0, 2022-11-14    | 2022-11-14     |
| [GSE Smart IPTV Player Live TV](https://apps.apple.com/us/app/id6444845680) (different seller using the GSE name) | Animesh Sharma                   | 4.46 (3,413)       | 4.31 (826)        | 4.45 (1,088)      | 1.27, 2026-10-20   | 2022-12-13     |
| [Smarters Player Lite](https://apps.apple.com/us/app/id1628995509)                                                | WHMCS SMARTERS                   | 4.76 (459,508)     | 4.68 (61,816)     | 4.73 (98,066)     | 1.4.3, 2026-11-26  | 2022-06-16     |
| [Smarters Pro](https://apps.apple.com/us/app/id6450746159)                                                        | Tech Smarters Private Limited    | 4.49 (9,311)       | 4.21 (1,726)      | 4.31 (2,001)      | 2.6.7, 2026-11-27  | 2023-09-07     |
| [Flex IPTV](https://apps.apple.com/us/app/id1182930255)                                                           | artur tagirov                    | 4.07 (14)          | 3.00 (2)          | 4.00 (3)          | 2.15.2, 2026-06-11 | 2016-12-28     |
| [Cloud Stream IPTV Player](https://apps.apple.com/us/app/id1138002135)                                            | Giovanny Aranda                  | 4.65 (3,157)       | 4.59 (328)        | 4.65 (420)        | 3.0.6, 2020-08-20  | 2016-08-04     |
| [IPTV Pro Play List M3U](https://apps.apple.com/us/app/id1454657417) ("IPTV Pro")                                 | Andres Ramirez                   | 4.74 (42,793)      | 4.68 (513)        | not in GB store   | V36, 2026-10-01    | 2019-03-12     |
| [Xtream iptv](https://apps.apple.com/us/app/id1491319185)                                                         | Abdelrahman Ahmad                | 3.92 (251)         | 3.70 (27)         | 4.15 (55)         | 2.9.5, 2026-12-04  | 2019-12-18     |
| [IPTV - Xtream Player](https://apps.apple.com/us/app/id6762387409)                                                | "Pinki ."                        | 4.60 (492)         | 4.76 (130)        | 4.64 (135)        | 1.0.20, 2026-12-05 | 2026-07-14     |
| [Infuse](https://apps.apple.com/us/app/id1136220934)                                                              | Firecore, LLC                    | 4.67 (28,793)      | 4.49 (3,267)      | 4.57 (4,214)      | 8.5.11, 2026-11-23 | 2016-11-21     |

**Other high-volume or charting IPTV players found (not in the brief's list)**

| App (App Store id)                                                                                         | Seller                                      | US rating (count) | CA rating (count) | GB rating (count) | Version, updated   |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ----------------- | ----------------- | ----------------- | ------------------ |
| [Car TV - IPTV Smart Player](https://apps.apple.com/us/app/id6448987395)                                   | Dmitri Iasibis                              | 4.61 (26,090)     | 4.48 (3,016)      | 4.49 (3,069)      | 5.1.0, 2026-11-05  |
| [ibo Pro Player](https://apps.apple.com/us/app/id6449647925)                                               | IRBOETECH CO., LIMITED                      | 4.75 (14,746)     | 4.66 (2,886)      | 4.72 (4,327)      | 2.9.5, 2026-10-18  |
| [Perfect IPTV Player](https://apps.apple.com/us/app/id1516946830)                                          | Nguyen Van Sy                               | 4.62 (8,472)      | 4.46 (1,888)      | 4.57 (2,487)      | 3.6.2, 2026-11-19  |
| [VU IPTV PLAYER](https://apps.apple.com/us/app/id6526480705)                                               | Byte9 Inc                                   | 4.76 (4,429)      | 4.79 (492)        | 4.70 (644)        | 1.4, 2025-11-17    |
| [IPTV Streamer](https://apps.apple.com/us/app/id1137962801)                                                | HOLD-APPS - FZCO                            | 4.50 (3,837)      | 4.48 (727)        | 4.32 (785)        | 4.0.6, 2026-11-05  |
| [IPTV Player: Xtream, M3U, EPG](https://apps.apple.com/us/app/id6502480987)                                | TVGSOFT LIMITED                             | 4.33 (3,655)      | 4.15 (240)        | 4.21 (590)        | 1.3.6, 2026-12-03  |
| [Mega IPTV - m3u Player](https://apps.apple.com/us/app/id1491658839)                                       | Bazimo GmbH                                 | 4.51 (3,618)      | 4.45 (820)        | 4.42 (1,795)      | 2.2.4, 2026-05-03  |
| [APTV](https://apps.apple.com/us/app/id1630403500)                                                         | Suzhou Xiying Guangnian Technology Co., Ltd | 4.33 (3,405)      | 4.03 (324)        | 4.04 (263)        | 1.5.13, 2026-11-01 |
| [iMPlayer IPTV Player](https://apps.apple.com/us/app/id6695725513) (Apple version of an Android-first app) | Horizon Applications LLC                    | 4.80 (2,915)      | 4.65 (624)        | 4.69 (253)        | 2.25.0, 2026-11-30 |
| [IPTV Player Live: M3U & Xtream](https://apps.apple.com/us/app/id1662299469)                               | Ibrahim Hanna Zananiri                      | 4.86 (1,759)      | 4.87 (396)        | 4.89 (323)        | 9.1, 2026-10-06    |
| [Smarters IPTV Player](https://apps.apple.com/us/app/id6740247760)                                         | SmartersPlayer LLC                          | 4.72 (1,696)      | 4.62 (341)        | 4.60 (258)        | 2.3.1, 2026-10-24  |
| [IPTV Smarters Expert - 4K](https://apps.apple.com/us/app/id1641944027) ("IPTV Expert")                    | LIFTOFF                                     | 4.32 (520)        | 4.08 (187)        | 4.11 (139)        | 11.9.0, 2026-11-25 |
| [IPTV Smart Pro - Live TV](https://apps.apple.com/us/app/id6478398981) (paid)                              | Mehmet Akif Saroglu                         | 4.56 (325)        | 4.33 (79)         | 4.45 (104)        | 1.0.37, 2026-11-22 |
| [SWIPTV - IPTV Player](https://apps.apple.com/us/app/id1658538188)                                         | Creativemind                                | 4.27 (135)        | 3.93 (41)         | 4.05 (63)         | 3.10.2, 2026-12-04 |
| [Tivimax IPTV Player (Premium)](https://apps.apple.com/us/app/id1632953327) (paid)                         | AFIFA CHAUHDARY                             | 2.96 (136)        | 2.64 (50)         | 2.89 (36)         | 3.6.2, 2026-05-05  |
| [Lume: IPTV Player, Xtream, M3U](https://apps.apple.com/us/app/id6779551584)                               | Philipp Bischoff                            | 4.74 (62)         | 4.45 (11)         | 4.78 (9)          | 3.5.0, 2026-12-02  |
| [TeeviHub: IPTV Player](https://apps.apple.com/us/app/id6772052880)                                        | PROLEYMIE CANLAS CABRERA                    | 2.88 (17)         | 2.73 (11)         | 2.29 (66)         | 1.2.9, 2026-10-31  |

**Platforms (from each App Store page's Compatibility block, 2026-12-05)**

- UHF: iPhone, iPad, Apple TV (tvOS 17+); Mac only as the iPad app on Apple silicon; no visionOS app — [App Store](https://apps.apple.com/us/app/id6443751726). UHF's own site says the Mac build is the iPad app in "iPadOS compatibility mode" with a "slightly blurry UI" and points users to a third-party utility to sharpen it — [getuhf.com](https://www.getuhf.com). The site lists only Apple platforms ("Runs on everything Apple makes") — [getuhf.com](https://www.getuhf.com).
- IPTVX: iPhone, iPad, Apple TV (tvOS 16+); Mac as the iPad app on Apple silicon — [App Store](https://apps.apple.com/us/app/id1451470024). IPTVX's site also lists Apple Vision Pro, and Android phones, tablets, Android TV, Google TV, NVIDIA Shield and Chromebook from Google Play, with Fire TV by "official sideload" — [iptvx.app](https://iptvx.app).
- Snappier IPTV: iPhone, iPad, Apple TV (all need OS 18.6+); Mac as the iPad app — [App Store](https://apps.apple.com/us/app/id1579702567). No Android version is mentioned on its site — [snappieriptv.app](https://snappieriptv.app).
- Opus: iPhone, iPad, Mac, Apple TV (tvOS 18+) — [App Store](https://apps.apple.com/us/app/id1592313576). Opus's site also lists Android, Android TV, Fire TV, Tizen TV and Windows — [opusmediaplayer.com](https://www.opusmediaplayer.com).
- iPlayTV: Apple TV only (tvOS 18.6+) — [App Store](https://apps.apple.com/us/app/id1072226801). iPlayTV AIO: iPhone and iPad (iOS 14+) — [App Store](https://apps.apple.com/us/app/id1517121326). "iPlayTV AIO 2.0" is in TestFlight beta for iPhone, iPad, Apple TV and Apple silicon Mac — [iplaytv.app](https://iplaytv.app).
- Lume: iPhone, iPad, Mac, Apple TV (iOS/tvOS 18+, macOS 15+) — [App Store](https://apps.apple.com/us/app/id6779551584). Its description also claims Apple Vision Pro — [App Store](https://apps.apple.com/us/app/id6779551584). "Now on Android & Fire TV" — [getlume.org](https://getlume.org).
- Infuse: iPhone, iPad, Mac, Apple Vision, Apple TV — [App Store](https://apps.apple.com/us/app/id1136220934).
- APTV: iPhone, iPad, Mac, Apple Vision, Apple TV and Apple Watch, the widest Apple coverage found — [App Store](https://apps.apple.com/us/app/id1630403500).
- Smarters Player Lite, Smarters Pro, ibo Pro Player, Smarters IPTV Player, iMPlayer, SWIPTV, Xtream iptv, IPTV - Xtream Player, Cloud Stream, Flex IPTV: iPhone, iPad and Apple TV — [Smarters Lite](https://apps.apple.com/us/app/id1628995509), [Smarters Pro](https://apps.apple.com/us/app/id6450746159), [ibo Pro](https://apps.apple.com/us/app/id6449647925), [iMPlayer](https://apps.apple.com/us/app/id6695725513), [SWIPTV](https://apps.apple.com/us/app/id1658538188), [Cloud Stream](https://apps.apple.com/us/app/id1138002135), [Flex IPTV](https://apps.apple.com/us/app/id1182930255).
- Perfect IPTV, Tivimax Premium, IPTV Expert: iPhone, iPad, Mac, Apple TV — [Perfect IPTV](https://apps.apple.com/us/app/id1516946830), [Tivimax](https://apps.apple.com/us/app/id1632953327), [IPTV Expert](https://apps.apple.com/us/app/id1641944027).
- iPhone and iPad only (no Apple TV app): both GSE apps, IPTV Pro Play List M3U, Car TV, VU IPTV Player, IPTV Streamer, TVGSOFT's IPTV Player, Mega IPTV, TeeviHub — [GSE PRO](https://apps.apple.com/us/app/id6443923265), [GSE Player](https://apps.apple.com/us/app/id6444845680), [IPTV Pro](https://apps.apple.com/us/app/id1454657417), [Car TV](https://apps.apple.com/us/app/id6448987395), [VU](https://apps.apple.com/us/app/id6526480705).

**Developer identity and status**

- UHF: Short Wavelength Applications SL; bundle id `com.nakiostudio.uhf.ios`; site getuhf.com; describes itself as "our little team"; site carries a 2026 copyright — [lookup](https://itunes.apple.com/lookup?id=6443751726&country=us), [getuhf.com](https://www.getuhf.com). The site claims "4.7 · 5000+ Reviews" — [getuhf.com](https://www.getuhf.com).
- IPTVX: Bending X - FZE; founded 2019 by Matteo Gobbi, who the site says left Google at the start of 2023 to work on it full time; "IPTVX is now a team" — [iptvx.app](https://iptvx.app). The site claims "millions of downloads" and that Gobbi refused acquisition offers of $1.5M (2021), $3M (2022) and $10M (2025); these are the company's own unverified claims — [iptvx.app](https://iptvx.app).
- Snappier: sold under an individual's name (Sarah Bainbridge), bundle id `uk.co.snappy-code.snappierIPTV`, support by Discord and a Gmail address — [lookup](https://itunes.apple.com/lookup?id=1579702567&country=us).
- iPlayTV: individual developer Andre Silva; support by Gmail and Discord — [App Store](https://apps.apple.com/us/app/id1072226801).
- Opus: BIEL LLC; site claims "4.2 ★ from 8,519 ratings · 1M+ downloads" across stores — [opusmediaplayer.com](https://www.opusmediaplayer.com).
- Lume: individual developer Philipp Bischoff; source on GitHub; "Sideloaded builds are always free and fully unlocked" — [getlume.org](https://getlume.org).
- Smarters Player Lite: WHMCS SMARTERS; its description cites compliance with the Indian Copyright Act 1957 — [App Store](https://apps.apple.com/us/app/id1628995509). Smarters Pro is sold by a separate entity, Tech Smarters Private Limited, with identical copy — [App Store](https://apps.apple.com/us/app/id6450746159).
- GSE: the original app's seller is GSE TECHNOLOGY LTD (chart feed artist name "droidvision"); the iOS build is version 1.0 dated 2022-11-14 and requires only iOS 9, so it has had no update in four years — [App Store](https://apps.apple.com/us/app/id6443923265). "GSE Smart IPTV Player Live TV" is sold by a different person, Animesh Sharma, at gse-iptv.com — [App Store](https://apps.apple.com/us/app/id6444845680).
- Chillio (Chillio IPTV Smart Player Pro, id 6478813450): not in the App Store on 2026-12-05. The lookup API returns nothing for it in the US, CA, GB, DE, FR or AU storefronts and its US page returns HTTP 404 — [lookup](https://itunes.apple.com/lookup?id=6478813450&country=us), [App Store page](https://apps.apple.com/us/app/chillio-iptv-smart-player-pro/id6478813450). A third-party tracker lists it as "removed from the US App Store", developer Lumos Labs LLC (US), released 2024-07-24, store last updated 2026-08-06 — [AppGoblin](https://appgoblin.info/apps/6478813450). Its website is still up and still links to the dead App Store id — [chillio.app](https://chillio.app). A different, unrelated app now uses the name "Chillio" (a cleaning planner by Miami Logic LLC, $9.99, released 2026-10-12) — [App Store](https://apps.apple.com/us/app/id6802106774).
- Cloud Stream IPTV Player: last updated 2020-08-20 (version 3.0.6), still listed with 3,157 US ratings — [App Store](https://apps.apple.com/us/app/id1138002135).
- Name-squatting is routine: the US search for "Smarters" returns at least nine differently owned apps using the Smarters name (WHMCS SMARTERS, Tech Smarters, SmartersPlayer LLC, MULTIVERSE TECHNOLOGIES, Poster App LLP, LIFTOFF, Paul Kenneth, Andre Marinho, ABDELLAH AMCHTAKOU), and there are App Store apps named "Tivimate - IPTV & M3U Player" (Anna Mathew) and "TiviMato Player Pro" (HFR TECH LLC) that are not the Android TiviMate — [search API](https://itunes.apple.com/search?term=Smarters+Player+Lite&country=us&entity=software), [search API](https://itunes.apple.com/search?term=Tivimate&country=us&media=software).

### Inferences

- UHF's seller suffix "SL" is the Spanish limited-company form, and IPTVX's "FZE" is a UAE free-zone company form; the countries are inferred from those suffixes, not stated by either company. Snappier's `uk.co` bundle id suggests a UK developer.
- UHF, Snappier, iPlayTV, Lume and Cloud Stream are indie operations (one person or a "little team"); IPTVX has grown from a solo founder into a small company; the Smarters, ibo and "Smart Player" families are white-label or clone businesses.
- Because the API hides tvOS ratings, iPlayTV's real standing on Apple TV cannot be read from these numbers; the 14-month gap since its last tvOS update and the AIO app's 2022 build suggest the developer's effort is on the unreleased AIO 2.0.
- The combined US + CA + GB rating count is a rough proxy for installed base in Tuned's markets: Smarters Player Lite 619,390; IPTV Pro Play List M3U 43,306 (US and CA); Infuse 36,274; Car TV 32,175; ibo Pro 21,959; Perfect IPTV 12,847; Smarters Pro 13,038; UHF 5,453; IPTVX 5,212; Opus 1,360; Snappier 276; Lume 82.

### Gaps

- **rIPTV**: no app by this name was found in the US, CA or GB App Store search or by web search. Unverified whether it exists, was renamed or was removed.
- **TV Streams**: no IPTV player by this exact name was found in the US, CA or GB storefronts (search returns only mainstream streaming apps). Unverified; it may have been removed.
- **247 IPTV Player**: no app by this exact name was found in the US, CA or GB storefronts. Unverified.
- **"IPTV – Watch TV Online"**: no listing with that exact title was found; the nearest high-chart apps are "IPTV Pro Play List M3U" and the Smart Player family profiled above.
- Why Chillio left the App Store (developer withdrawal, Apple removal or a transfer) was not found in any source. Its final rating, rating count and prices could not be verified; a search snippet of the AlternativeTo page gave "$99–$100 one-time and/or $2–$5 per month", which is unverified.
- AppMagic, Sensor Tower and Appfigures rank and download history were not retrieved (their public pages need a login or block automated reads).
- No Reddit, MacStories, 9to5Mac or AppleInsider coverage of any of these apps surfaced in search; results were dominated by SEO "best IPTV app" pages that also promote IPTV services, which were not used.
- Developer country is not shown on any App Store page read; only the inferences above are available.

## 2. Playlist sources

### Takeaway

Xtream Codes plus M3U is universal. The differentiator in 2026 is media servers: UHF, Snappier and Lume all read Plex, Jellyfin and Emby alongside IPTV, and IPTVX reads Plex and SMB shares. Stalker/MAC portals are supported by a minority (Lume, iPlayTV AIO, Tivimax, IPTV Expert, VU), and not by UHF, IPTVX or Opus as far as their listings say.

### Cited Findings

- UHF: "M3U8, Xtream, Plex, Jellyfin, or Emby playlists" — [App Store](https://apps.apple.com/us/app/id6443751726).
- IPTVX: "Xtream API, M3U, M3U8, PLEX and SMB (for NAS/Servers and computers)" — [App Store](https://apps.apple.com/us/app/id1451470024).
- Snappier: provider credentials or M3U import, short playlist URLs, an external EPG URL, a single network stream URL — [App Store](https://apps.apple.com/us/app/id1579702567); plus "Plex, Emby, Jellyfin & WebDAV" libraries — [snappieriptv.app](https://snappieriptv.app).
- Lume: Xtream Codes, Stalker portal, M3U/M3U8 — [App Store](https://apps.apple.com/us/app/id6779551584); plus "Plex, Jellyfin, Emby, Silo, or WebDAV", detected from one URL — [getlume.org](https://getlume.org).
- Opus: Xtream Codes login, M3U and M3U8 links, custom XMLTV EPG URL — [App Store](https://apps.apple.com/us/app/id1592313576).
- iPlayTV (tvOS): "Multi playlists (remote, Xtream Codes or file upload)", EPG URLs with gzip/tar — [App Store](https://apps.apple.com/us/app/id1072226801). iPlayTV AIO: "Remote/File upload playlists, Xtream Codes, Stalker" — [App Store](https://apps.apple.com/us/app/id1517121326). AIO 2.0 beta: "your playlists and media servers together" — [iplaytv.app](https://iplaytv.app).
- GSE SMART IPTV PRO: M3U, JSON and "database" playlists, local playlists uploaded by FTP or an HTTP web interface, Xtream Codes API, XMLTV EPG (xml, zip, gz), RTMP with tokens — [App Store](https://apps.apple.com/us/app/id6443923265).
- Smarters Player Lite and Smarters Pro: "M3U, JSON, and other standard formats", local and remote — [App Store](https://apps.apple.com/us/app/id1628995509).
- VU IPTV Player: Xtream Codes API, M3U file or URL, Stalker portal — [App Store](https://apps.apple.com/us/app/id6526480705).
- Tivimax: Stalker portals, Xtream Codes and M3U — [App Store](https://apps.apple.com/us/app/id1632953327).
- IPTV Expert: M3U/M3U8 by URL, Xtream Codes API, Stalker Portal — [App Store](https://apps.apple.com/us/app/id1641944027).
- Xtream iptv: Xtream Codes only, and it shows a device MAC on the sign-in screen "so your provider can activate your subscription" — [App Store](https://apps.apple.com/us/app/id1491319185).
- ibo Pro Player and Smarters IPTV Player: the playlist is uploaded on the developer's website and the device is activated there or by in-app purchase — [ibo Pro](https://apps.apple.com/us/app/id6449647925), [Smarters IPTV Player](https://apps.apple.com/us/app/id6740247760).
- Cloud Stream: M3U/M3U8 from file or URL, multicast through a UDP proxy — [App Store](https://apps.apple.com/us/app/id1138002135).
- Perfect IPTV: M3U, XSPF, Xtream Codes, XMLTV (gzip) — [App Store](https://apps.apple.com/us/app/id1516946830).
- Chillio (removed): merged "Xtream Codes, M3U, WebDAV, and debrid services" — [AppGoblin](https://appgoblin.info/apps/6478813450); its site's keywords include "put.io player, real debrid player" — [chillio.app](https://chillio.app).
- Infuse: 8.5.6 "added basic M3U/M3U8 file support. Additional M3U features such as live streaming will be added in upcoming versions", and forum users report live playlists do not play; this is from Firecore's community forum, not release notes — [Firecore community](https://community.firecore.com/t/m3u-playlist-support/14097?page=12). Infuse connects to Plex, Emby, Jellyfin, SMB/NAS and cloud drives — [App Store](https://apps.apple.com/us/app/id1136220934).

### Inferences

- Tuned already matches the leaders on sources (Xtream, M3U link and file, MAC portal, Plex/Jellyfin/Emby). MAC portal support would be an advantage over UHF, IPTVX and Opus on Apple platforms.
- Infuse is not an IPTV competitor today: it has no Xtream login and no working live M3U playback. It matters as the hand-off target that Snappier, Lume and iPlayTV AIO send VOD to.

### Gaps

- UHF, IPTVX and Opus do not mention Stalker/MAC portals anywhere read; absence from a listing is not proof the feature is missing.
- Whether any app accepts a local M3U file on Apple TV (which has no file picker) was not determined beyond iPlayTV's "file upload".

## 3. Live TV: guide, catch-up, recording, multi-view, channel management, sports

### Takeaway

Multi-view is now standard at the top (Snappier up to 9, UHF, Lume and IPTV Expert 4), and UHF and Lume both say theirs works on a one-connection playlist. Recording has moved to free companion servers (UHF Server, Snappier Server, IPTVX Media Server, LumeRecorder) because iOS and tvOS cannot record in the background. Snappier, Lume and TeeviHub have built sports-fixture views that jump from a match to a channel.

### Cited Findings

- UHF: EPG "designed from scratch" for touch; catch-up; resizable Picture-in-Picture; favourites, rename channels, reorder categories, PIN-locked folders; automatic reconnect — [App Store](https://apps.apple.com/us/app/id6443751726).
- UHF multi-view: "Watch 4 to four streams simultaneously, even if your playlist only support one concurrent connection thanks to our connection multiplexing" — [App Store](https://apps.apple.com/us/app/id6443751726).
- UHF recording: "UHF Server ... free companion app on any Mac, Windows, or Linux machine on your local network", scheduled from the phone; a Docker install guide for a UGREEN NAS exists — [App Store](https://apps.apple.com/us/app/id6443751726), [getuhf.com](https://www.getuhf.com).
- UHF 2.11.0 (2026-12-01) changed stall handling: the player now pauses to buffer and shows a progress bar instead of a choppy picture — [App Store](https://apps.apple.com/us/app/id6443751726).
- UHF free tier limits how far ahead the guide scrolls; Pro gives "Unlimited TV guide & alerts" — [App Store](https://apps.apple.com/us/app/id6443751726).
- IPTVX: TV Guide tab (EPG grid), archive/catch-up, Picture-in-Picture, multi-screens, EPG search, auto-detected EPG plus an arbitrary EPG URL (gzip), zapping, hide/sort and "full management of channels and categories", parental control — [App Store](https://apps.apple.com/us/app/id1451470024). Its site adds programme reminders, custom EPG assignment, recording, custom favourites and category order, favourites with tags and a "Live AI Interactive Panel" — [iptvx.app](https://iptvx.app).
- IPTVX Media Server (Mac app, free, first released 2026-02-17, version 1.0.4 of 2026-08-12): remote recording of `.ts` streams, scheduling by start time and duration, auto-retry on dropouts — [lookup](https://itunes.apple.com/lookup?id=6758964697&country=us). The site also describes a NAS install — [iptvx.app](https://iptvx.app).
- Snappier: "Multi-screen view with up to 9 simultaneous streams"; grid, list, hub or EPG views for Live TV; scheduled recordings; custom categories; "Super Playlists" that merge items from several playlists; rename channels, categories and VOD; per-playlist tag mapping; custom sort order — [App Store](https://apps.apple.com/us/app/id1579702567).
- Snappier ships its own EPG service that matches channels to listings when the provider's guide is missing, "for supported providers" — [snappieriptv.app](https://snappieriptv.app).
- Snappier Server (free, macOS/Windows/Linux) adds PVR recording, a rolling "Server Catchup" buffer for channels with no provider catch-up, downloads, an EPG editor and web control — [snappieriptv.app](https://snappieriptv.app).
- Snappier sports: live fixtures and scores, league tables, pinned teams, "one tap from schedule to stream" — [snappieriptv.app](https://snappieriptv.app).
- Snappier 5.7.4: live channel preview inside the iPhone TV guide (Premium), pull to refresh — [App Store](https://apps.apple.com/us/app/id1579702567).
- Lume: now/next and a scrollable guide timeline, custom XMLTV sources on their own refresh schedule, catch-up and "Watch from Start", recently-watched zapping, multi-view of four channels whose "tiles can come from different playlists, so a provider that allows a single connection is no obstacle", a muted live preview in the Apple TV guide, bulk hide/reorder of categories and channels — [App Store](https://apps.apple.com/us/app/id6779551584), [getlume.org](https://getlume.org).
- Lume recording: on "LumeRecorder", a free open-source DVR server, or an existing Dispatcharr server — [getlume.org](https://getlume.org).
- Lume Sports Hub: "150+ competitions in thirteen sports", fixtures, live scores, standings, each game matched to a channel in the user's playlists — [getlume.org](https://getlume.org).
- Opus 2.0.2 (2026-12-01) added catch-up with a timeline of today's broadcast; per-channel guide; PIN lock for playlists; hide and reorder categories — [App Store](https://apps.apple.com/us/app/id1592313576).
- iPlayTV (tvOS): full EPG, EPG time shift, channel preview, favourites and favourites reorder, automatic logo lookup by channel name, Xtream catch-up — [App Store](https://apps.apple.com/us/app/id1072226801).
- GSE SMART IPTV PRO: record live TV, EPG timeline, automatic live-stream reconnection, parental control, playlist manager with export to M3U — [App Store](https://apps.apple.com/us/app/id6443923265).
- Flex IPTV: record live streams, auto-reconnect, channel history, XMLTV EPG — [App Store](https://apps.apple.com/us/app/id1182930255).
- Smarters Player Lite 1.4.3 and Smarters Pro 2.6.7 (both November 2026) added EPG reminders and cast search — [Smarters Lite](https://apps.apple.com/us/app/id1628995509), [Smarters Pro](https://apps.apple.com/us/app/id6450746159).
- IPTV Expert: multiscreen of up to 4 live channels, limited by "the connections allowed by your provider"; replay; PIN parental controls that sync by account — [App Store](https://apps.apple.com/us/app/id1641944027).
- IPTV Smart Pro: scheduled live recording (stream or screen recording), 10s/30s live rewind ("Time Machine"), multi-screen, connection checker, AI live subtitles and translation and an "AI Sports Mode" that need the user's own AI and sports API keys — [App Store](https://apps.apple.com/us/app/id6478398981).
- TeeviHub 1.2.9: a Schedule tab with live scores, fixtures, stats and standings — [App Store](https://apps.apple.com/us/app/id6772052880).
- Chillio (removed): TV guide with live preview, a multiview player, pause and catch-up for live channels — [AppGoblin](https://appgoblin.info/apps/6478813450).

### Inferences

- No app found advertises backup streams or automatic failover between copies of a channel, an event auto-tune, or a dead-channel scan. UHF and GSE advertise only reconnecting the same stream. On the evidence read, Tuned's backup copies, auto-tune and channel scan are unmatched on Apple platforms.
- UHF's and Lume's "multi-view on one connection" claims work differently: Lume's explanation is that tiles can come from different playlists; UHF calls its method "connection multiplexing" without explaining it. Tuned has ruled out multi-view, so these are the features a comparison chart will show Tuned lacking.
- Live preview in the guide (Snappier, Lume, iPlayTV, Chillio) opens a stream while browsing, which Tuned's one-connection rule also excludes.
- The companion-server pattern for recording is the Apple-platform answer to "no background capture"; Tuned's Android recording needs no server, which is an advantage there but would need the same pattern on tvOS.

### Gaps

- Timeshift or live pause from a local buffer is not claimed by UHF, IPTVX or Lume; only provider catch-up and (Snappier) a server-side rolling buffer were found. Whether any of them pauses live TV locally is unverified.
- How many streams IPTVX's "multi-screens" and SWIPTV's "Multi Player" show is not stated.

## 4. VOD: libraries, metadata, progress, downloads, Trakt

### Takeaway

TMDB metadata, Continue Watching, Next Episode and offline downloads are table stakes among the leaders, and UHF gives downloads away free. Trakt is in UHF, Snappier, Lume and SWIPTV; Simkl only in Snappier and Lume; Skip Intro in Snappier, Lume, IPTVX and IPTV Expert.

### Cited Findings

- UHF: downloads for offline viewing in the free tier; Trakt logging, ratings and watchlist on the home screen — [App Store](https://apps.apple.com/us/app/id6443751726).
- IPTVX: Recently Added, Favorites and Continue Watching, a dedicated series page with a Next Episode button, recommended and popular rows, "Offline mode (iOS)", TMDB metadata, OpenSubtitles — [App Store](https://apps.apple.com/us/app/id1451470024). Its site adds Skip intro, playback queue, search by actor, already-watched marks, custom metadata, "reliable background downloads (iOS)" and, in IPTVX 25, new discovery rows and a redesigned movie page — [iptvx.app](https://iptvx.app). 25.2.1 mentions filmography pages — [App Store](https://apps.apple.com/us/app/id1451470024).
- Snappier: TMDB metadata with multilingual plots, cast and ratings; manual TMDB match overrides that sync; JustWatch availability via TMDB; Skip Intro and Skip Credits from TheIntroDB; downloads; auto-resume; a viewing-statistics dashboard — [App Store](https://apps.apple.com/us/app/id1579702567). Trailers and extras, RPDB rating posters, two-way Trakt and Simkl sync — [snappieriptv.app](https://snappieriptv.app).
- Lume: ratings from IMDb, Rotten Tomatoes and Metacritic; TMDB artwork, trailers and cast; per-episode progress; auto mark-as-watched (at 90% per its site); Skip Intro/Recap and Next Up; downloads that continue in the background; Trakt scrobbling and history import — [App Store](https://apps.apple.com/us/app/id6779551584). Simkl and MDBList scrobbling and a quality picker when several streams exist — [getlume.org](https://getlume.org).
- Opus: seasons, episodes, cast, ratings, trailers; Continue Watching, Favorites, Recently Added and Popular rows; Next Episode — [App Store](https://apps.apple.com/us/app/id1592313576).
- SWIPTV: Trakt, OpenSubtitles, TMDB, offline downloads — [lookup](https://itunes.apple.com/lookup?id=1658538188&country=us).
- IPTV Expert 11.9.0: new movie and series pages with backdrops, cast, ratings and episode pictures "even when your provider leaves them out"; downloads of movies, episodes and replay programmes; Skip Intro — [App Store](https://apps.apple.com/us/app/id1641944027).
- iPlayTV AIO: VOD metadata from TMDB; VOD playback is locked in the free version — [App Store](https://apps.apple.com/us/app/id1517121326).
- Xtream iptv: Continue watching and downloads of movies and episodes, free with no IAP — [App Store](https://apps.apple.com/us/app/id1491319185).
- Infuse: Trakt two-way sync, automatic artwork and metadata from TMDB, trailers (Pro), TheIntroDB integration, library and progress sync between devices (Pro) — [App Store](https://apps.apple.com/us/app/id1136220934).
- Chillio (removed): offline downloads, favourites, cross-device sync — [AppGoblin](https://appgoblin.info/apps/6478813450).

### Inferences

- Tuned's VOD set (TMDB details, real episode names, Continue Watching, watched marks, downloads, trailers, Trakt and Simkl, Skip Intro, filmography) is at parity with Snappier and Lume and ahead of UHF on Simkl and Skip Intro.
- Third-party rating sources on the poster (IMDb, Rotten Tomatoes, Metacritic via MDBList; RPDB) are a visible extra that Lume and Snappier have and Tuned's notes do not mention.

### Gaps

- Whether UHF has Skip Intro, trailers or watched marks is not stated in its listing or site.
- Smarters, ibo and GSE listings give no VOD detail beyond "movies and series with info".

## 5. Player: engines, formats, casting, subtitles, hand-off

### Takeaway

The leaders ship more than one engine and let the user switch: Lume four (KSPlayer, VLCKit, AVPlayer, its own FFmpeg engine), Snappier two (KSPlayer, AetherEngine), SWIPTV two (VLC, KSPlayer), iPlayTV AIO mpv and VLC, IPTVX "various players, including VLCKit". UHF is the only one to give Dolby Vision, Atmos, AirPlay and Chromecast all free.

### Cited Findings

- UHF: "4K HDR, Cinematic Colors and 3D Surround Sound", OpenSubtitles.com, AirPlay and Chromecast free — [App Store](https://apps.apple.com/us/app/id6443751726); Dolby Atmos and Dolby Vision & HDR "at zero extra cost", multiple audio tracks — [getuhf.com](https://www.getuhf.com).
- IPTVX: Dolby Vision, HDR10 and HLG; AirPlay 2; subtitles and external subtitles; audio track selection; "various players, including VLCKit"; OpenSubtitles — [App Store](https://apps.apple.com/us/app/id1451470024). Its site adds "video casting" and a "realtime inner player switch" — [iptvx.app](https://iptvx.app).
- Snappier: KSPlayer and AetherEngine; automatic display-mode (dynamic range and frame rate) matching on Apple TV 4K; de-interlacing; aspect ratio, buffer size and audio delay; swipe gestures for volume and brightness; OpenSubtitles — [App Store](https://apps.apple.com/us/app/id1579702567). Launch in Infuse or VLC; on-device speech recognition that turns audio into subtitles; customizable subtitle look; Picture-in-Picture on tvOS with AetherEngine — [snappieriptv.app](https://snappieriptv.app). 5.7.4 added video upscaling for sub-1080p SDR on iOS 26+ and an on-device help assistant ("Stan") using Apple Intelligence — [App Store](https://apps.apple.com/us/app/id1579702567).
- Lume: KSPlayer, VLC, AVPlayer and Lume Engine (beta) with automatic fallback; 4K HDR; Picture-in-Picture; AirPlay; OpenSubtitles search in the player; automatic subtitles in chosen languages (3.5); de-interlacing; hand-off to Infuse, VLC or VidHub — [App Store](https://apps.apple.com/us/app/id6779551584). Chromecast from iPhone and iPad (Pro); subtitle size, font, colour, background, edge and position with live preview — [getlume.org](https://getlume.org).
- Opus: Picture-in-Picture and background audio, subtitle and audio track selection, aspect ratio — [App Store](https://apps.apple.com/us/app/id1592313576).
- iPlayTV (tvOS): match TV frame rate, multiple audio and subtitle tracks, AirPlay 2, OpenSubtitles — [App Store](https://apps.apple.com/us/app/id1072226801). iPlayTV AIO: multiple engines including MPV and VLC; open in VLC, Infuse or IINA — [App Store](https://apps.apple.com/us/app/id1517121326).
- SWIPTV: HDR and Dolby Vision, VLC and KSPlayer, Picture-in-Picture — [lookup](https://itunes.apple.com/lookup?id=1658538188&country=us).
- GSE SMART IPTV PRO: Chromecast, AirPlay with subtitles, RTMP, `.srt` subtitles — [App Store](https://apps.apple.com/us/app/id6443923265).
- Cloud Stream: Chromecast, background playback and external player are Pro-only — [App Store](https://apps.apple.com/us/app/id1138002135).
- IPTV Player Live (zanapps): AirPlay and Chromecast, Picture-in-Picture, a swipe-down floating mini player (9.1) — [App Store](https://apps.apple.com/us/app/id1662299469).
- IPTV Smart Pro: DLNA/UPnP, AirPlay and Chromecast, external VLC — [App Store](https://apps.apple.com/us/app/id6478398981). APTV: AirPlay and DLNA, H.264/H.265 hardware decoding, 4K HDR/HLG — [App Store](https://apps.apple.com/us/app/id1630403500).
- Infuse: Dolby Vision, HDR10+, Dolby and DTS audio including TrueHD and DTS-HD MA, AirPlay and Google Cast, the widest subtitle format list — [App Store](https://apps.apple.com/us/app/id1136220934).

### Inferences

- A user-selectable engine with automatic fallback is the Apple-platform norm because AVPlayer alone cannot play MPEG-TS over HTTP or many codecs. A Tuned Apple app would need a non-AVPlayer engine (KSPlayer, VLCKit or mpv) from day one.
- Chromecast from an iPhone is offered by UHF, Lume, GSE, Cloud Stream, Perfect IPTV, IPTV Expert and others, so it is expected rather than special.

### Gaps

- UHF's playback engine is not named anywhere read. Unverified.
- No listing mentions playback speed for VOD or a sleep timer; whether the leaders have them is unverified.
- No listing names the specific codecs supported beyond HDR and Dolby marketing terms (Infuse excepted).

## 6. Sync, profiles, Apple-platform integrations, customization, languages, design

### Takeaway

Cross-device sync is the feature Apple-platform players sell hardest and the one most often paywalled (UHF Pro, Opus Pro, IPTV Expert Premium). Lume and Snappier lead on platform integration with Home Screen widgets and Apple TV Top Shelf; UHF added CarPlay and a built-in VPN client.

### Cited Findings

- UHF Pro: "Magic multi-device sync" of playlists, recent views and favourites — [App Store](https://apps.apple.com/us/app/id6443751726). 12 languages — [lookup](https://itunes.apple.com/lookup?id=6443751726&country=us).
- UHF: CarPlay while parked, and "HomeView" support — [App Store](https://apps.apple.com/us/app/id6443751726).
- UHF: a built-in VPN client over WireGuard or OpenVPN that integrates "18 major VPN providers, including NordVPN, Proton VPN, and Surfshark", with auto-connect on opening the app — [App Store](https://apps.apple.com/us/app/id6443751726), [getuhf.com](https://www.getuhf.com).
- UHF's free tier shows ads and watermarks, which Pro removes ("Zero ads and watermarks") — [App Store](https://apps.apple.com/us/app/id6443751726).
- A UHF App Store reviewer (2025-09-01) wrote the app "never lags even on an old iPhone or older Apple TV" and asked for profiles to separate favourites — [App Store](https://apps.apple.com/us/app/id6443751726).
- IPTVX: all data synced through the user's iCloud, and "a valid iCloud account" is required to use the app; Family Sharing; multiple playlists — [App Store](https://apps.apple.com/us/app/id1451470024). Sync extends to "eligible Android or Android TV devices"; phone pairing for TV accounts; paid visual add-ons (skins, icons, avatars, backgrounds) — [iptvx.app](https://iptvx.app). 11 languages — [lookup](https://itunes.apple.com/lookup?id=1451470024&country=us).
- Snappier: multiple profiles each with their own favourites, history and parental settings; "Link Family" pairing code to share a profile to a child's device; iOS widgets (favourites, recently watched, continue watching); tvOS Top Shelf; accent colour, grid or list, custom tab bar and reorderable home; network diagnostics; JSON export, CloudKit backup and web transfer — [snappieriptv.app](https://snappieriptv.app). The site says sync runs on Firebase — [snappieriptv.app](https://snappieriptv.app). 12 languages — [lookup](https://itunes.apple.com/lookup?id=1579702567&country=us).
- Lume: profiles synced through iCloud; child profiles with PIN; choose and order Home rows; arrange and hide tabs (3.5); Home Screen widgets for Continue Watching, Favorites and On Now; Apple TV Top Shelf; "a single SwiftUI codebase" — [App Store](https://apps.apple.com/us/app/id6779551584), [getlume.org](https://getlume.org). 14 languages — [lookup](https://itunes.apple.com/lookup?id=6779551584&country=us).
- Opus: sync of playlists, favourites and progress across up to 10 devices, Apple and Android; TV set-up by scanning a QR code with the phone, with a 6-digit code fallback — [opusmediaplayer.com](https://www.opusmediaplayer.com). 7 languages — [lookup](https://itunes.apple.com/lookup?id=1592313576&country=us).
- IPTV Player Live (zanapps): iCloud sync of playlists, history and favourites; Spotlight search for channels; Face ID lock — [App Store](https://apps.apple.com/us/app/id1662299469).
- IPTV Smart Pro: "App management with Siri" — [App Store](https://apps.apple.com/us/app/id6478398981).
- Language counts for others: Infuse 37, Perfect IPTV 31, GSE PRO 31, Car TV 32, Smarters Pro 19, Smarters Player Lite 1 (English) — [lookup](https://itunes.apple.com/lookup?id=1136220934,1516946830,6443923265,6448987395,6450746159,1628995509&country=us).
- UHF pitches design over features ("made by people who actually care about how software feels"; "a clean, super-smooth Apple TV experience that feels just like a premium streaming service"); IPTVX pitches "STUNNING UI/UX" and being "the original" that others imitate; Lume pitches "IPTV the way Apple would build it" — [UHF](https://apps.apple.com/us/app/id6443751726), [IPTVX](https://apps.apple.com/us/app/id1451470024), [getlume.org](https://getlume.org).

### Inferences

- Tuned's 11 languages are in line with UHF (12), IPTVX (11), Snappier (12) and Lume (14).
- Tuned's account-based sync that spans Android, Tizen, Vega and the web is broader than iCloud-only sync (Lume, IPTVX's core), and comparable to Opus's cross-store sync.
- Phone-to-TV set-up by QR code (Opus, IPTVX) matches what Tuned already does for its TV apps.

### Gaps

- SharePlay: no app's listing or site mentions it. Siri/Shortcuts: only IPTV Smart Pro mentions Siri.
- No independent reviewer commentary on design quality was found; the design claims above are the developers' own, plus one App Store user review.
- Onboarding flows were not observable from listings.

## 7. Pricing, monetization, and App Store policy problems

### Takeaway

Three pricing models coexist: generous free plus cheap Pro with a lifetime option (UHF $1.99/month, $17.99/year, $49.99 lifetime; Lume $0.99/month or $9.99 lifetime), premium subscription with a costly lifetime (Snappier $99.99, Opus $79.99, Infuse $99.99), and one-off "activation" unlocks ($1.99 Smarters Lite to $14.99 Smarters IPTV Player). Apple-wide policy risk rose in 2026: rule 4.3(b) now lets Apple remove apps in saturated categories, and a March 2026 report says 36 IPTV-associated apps were pulled from Google Play and the App Store.

### Cited Findings

**In-app purchase prices as listed on 2026-12-05 (US / CA / GB)**

| App                                                                                                                              | US                                                                                                                                                                | CA                                                                        | GB                                                                       | Family Sharing | Ads in free tier |
| -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------- | ---------------- |
| [UHF](https://apps.apple.com/us/app/id6443751726)                                                                                | Monthly $1.99; Annual $17.99; Lifetime $49.99                                                                                                                     | $2.99; $24.99; $69.99                                                     | £1.99; £17.99; £44.99                                                    | Yes            | Yes              |
| [IPTVX](https://apps.apple.com/us/app/id1451470024)                                                                              | FULL 1 month $3.99; 3 months $10.49; 6 months $18.99; yearly $28.99; yearly Family Sharing $56.00; "PRO - TV" $44.99; "FULL for PRO" $28.99; Ocean Skin $4.99     | $4.99; $12.99; $23.99; $35.99; $70.00; PRO - TV $59.99; skin + icon $9.99 | £2.99; £7.49; £14.49; £21.49; £41.99; PRO - TV £44.99; skin + icon £6.99 | Yes            | No               |
| [Snappier IPTV](https://apps.apple.com/us/app/id1579702567)                                                                      | 1 month $2.99; 6 months $12.99; 12 months $24.99; Lifetime $99.99; Lifetime (No Sharing) $99.99                                                                   | $2.99; $14.99; $29.99; $129.99; $129.99                                   | £1.99; £12.99; £24.99; £99.99; No Sharing £89.99                         | Yes            | No               |
| [Opus](https://apps.apple.com/us/app/id1592313576)                                                                               | Listed IAPs include Weekly $4.99, Monthly $9.99, 3 months $9.99, Yearly $29.99, Special Offer Yearly $14.99, Lifetime $79.99 (several are older product versions) | Weekly $6.99; Monthly $12.99; Yearly $39.99; Lifetime $99.99              | Weekly £4.99; Monthly £9.99; Yearly £29.99; Lifetime £79.99              | No             | No               |
| [iPlayTV (tvOS)](https://apps.apple.com/us/app/id1072226801)                                                                     | $5.99 paid up front, no IAP                                                                                                                                       | $7.99                                                                     | £5.99                                                                    | Yes            | No               |
| [iPlayTV AIO](https://apps.apple.com/us/app/id1517121326)                                                                        | Quarterly $2.49; Yearly $9.49                                                                                                                                     | $3.49; $11.49                                                             | £2.79; £7.99                                                             | Yes            | No               |
| [GSE SMART IPTV PRO](https://apps.apple.com/us/app/id6443923265)                                                                 | $2.99 paid up front, no IAP                                                                                                                                       | $3.99                                                                     | £2.99                                                                    | Yes            | No               |
| [GSE Smart IPTV Player Live TV](https://apps.apple.com/us/app/id6444845680)                                                      | 1 month $4.99; 3 months $7.99; 12 months $14.99; Lifetime $29.99                                                                                                  | $6.99; $9.99; $19.99; $39.99                                              | £4.99; £7.99; £14.99; £29.99                                             | No             | Yes              |
| [Smarters Player Lite](https://apps.apple.com/us/app/id1628995509)                                                               | "Buy Premium Version" $1.99                                                                                                                                       | $2.99                                                                     | £1.99                                                                    | No             | Yes              |
| [Smarters Pro](https://apps.apple.com/us/app/id6450746159)                                                                       | "Premium" $4.99                                                                                                                                                   | $6.99                                                                     | £4.99                                                                    | No             | No               |
| [Flex IPTV](https://apps.apple.com/us/app/id1182930255)                                                                          | Pro for iOS $5.99; Pro for tvOS $5.99 (sold separately)                                                                                                           | $7.99 each                                                                | £5.99 each                                                               | No             | No               |
| [Cloud Stream](https://apps.apple.com/us/app/id1138002135)                                                                       | Pro $2.99; tips $0.99–$4.99                                                                                                                                       | Pro $3.99                                                                 | Pro £2.99                                                                | No             | No               |
| [IPTV Pro Play List M3U](https://apps.apple.com/us/app/id1454657417)                                                             | Premium Member (1 year) $39.99                                                                                                                                    | $49.99                                                                    | not in GB store                                                          | No             | Yes              |
| [Xtream iptv](https://apps.apple.com/us/app/id1491319185) and [IPTV - Xtream Player](https://apps.apple.com/us/app/id6762387409) | Free, no IAP listed                                                                                                                                               | Free                                                                      | Free                                                                     | No             | No               |
| [Infuse](https://apps.apple.com/us/app/id1136220934)                                                                             | Pro Monthly $1.99; Yearly $16.99; Lifetime $99.99                                                                                                                 | $2.29; $22.99; $129.99                                                    | £1.99; £17.99; £99.99                                                    | Yes            | No               |
| [Lume](https://apps.apple.com/us/app/id6779551584)                                                                               | Lume Pro (Lifetime) $9.99; site also lists $0.99/month                                                                                                            | $12.99                                                                    | £9.99                                                                    | Yes            | No               |
| [SWIPTV](https://apps.apple.com/us/app/id1658538188)                                                                             | Monthly $1.99; Bi-Yearly $9.99; Yearly $17.99; Lifetime $59.99; Family variants at the same prices                                                                | $2.99; $12.99; $24.99; $79.99                                             | £1.99; £9.99; £17.99; £59.99                                             | Yes            | No               |
| [Perfect IPTV](https://apps.apple.com/us/app/id1516946830)                                                                       | Weekly $1.99; Monthly $3.99; 6 months $16.99; Yearly $19.99; Family: Monthly $4.69, Yearly $24.99, Lifetime $34.99                                                | Weekly $2.99; Monthly $4.99; Yearly $24.99; Lifetime Family $49.99        | Weekly £1.99; Monthly £3.99; Yearly £19.99; Lifetime Family £34.99       | Yes            | No               |
| [ibo Pro Player](https://apps.apple.com/us/app/id6449647925)                                                                     | Activation $9.99                                                                                                                                                  | $12.99                                                                    | £9.99                                                                    | No             | No               |
| [Smarters IPTV Player](https://apps.apple.com/us/app/id6740247760)                                                               | Activation $14.99 after a 1-week trial                                                                                                                            | $19.99                                                                    | £14.99                                                                   | No             | No               |
| [iMPlayer](https://apps.apple.com/us/app/id6695725513)                                                                           | Premium Subscription $24.99                                                                                                                                       | $34.99                                                                    | £24.99                                                                   | No             | No               |
| [Car TV](https://apps.apple.com/us/app/id6448987395)                                                                             | "Smarters Player" $4.99; Lifetime $19.99                                                                                                                          | $6.99; $24.99                                                             | £4.99; £19.99                                                            | No             | Yes              |
| [VU IPTV Player](https://apps.apple.com/us/app/id6526480705)                                                                     | Monthly $9.99; Yearly $14.99; Lifetime $29.99                                                                                                                     | $12.99; $19.99; $39.99                                                    | £9.99; £14.99; £29.99                                                    | No             | No               |
| [IPTV Player (TVGSOFT)](https://apps.apple.com/us/app/id6502480987)                                                              | Weekly $3.99; Monthly $12.99; Yearly $38.49; Lifetime $44.99                                                                                                      | $4.99; $17.99; $49.99; $59.99                                             | £3.99; £12.99; £39.99; £44.99                                            | No             | Yes              |
| [IPTV Expert](https://apps.apple.com/us/app/id1641944027)                                                                        | Many price points listed: Monthly $0.99–$2.99; Annual $5.99–$12.99; Lifetime $19.99–$24.99; Weekly $3.99                                                          | Lifetime $24.99–$34.99                                                    | Lifetime £19.99–£24.99                                                   | Yes            | Yes              |
| [Mega IPTV](https://apps.apple.com/us/app/id1491658839)                                                                          | Monthly $4.99; Yearly $17.99; Premium Access $29.99                                                                                                               | $6.99; $24.99; $39.99                                                     | £4.99; £17.99; £29.99                                                    | No             | Yes              |
| [APTV](https://apps.apple.com/us/app/id1630403500)                                                                               | APTV Pro $4.99                                                                                                                                                    | $6.99                                                                     | £4.99                                                                    | No             | No               |
| [IPTV Streamer](https://apps.apple.com/us/app/id1137962801)                                                                      | Pro $7.99 or $4.99                                                                                                                                                | $9.99 or $6.99                                                            | £6.99 or £4.99                                                           | Yes            | Yes              |
| [IPTV Smart Pro](https://apps.apple.com/us/app/id6478398981)                                                                     | $4.99 paid up front                                                                                                                                               | $6.99                                                                     | £4.99                                                                    | Yes            | No               |
| [Tivimax Premium](https://apps.apple.com/us/app/id1632953327)                                                                    | $19.99 paid up front                                                                                                                                              | $24.99                                                                    | £19.99                                                                   | Yes            | No               |
| [TeeviHub](https://apps.apple.com/us/app/id6772052880)                                                                           | Weekly $12.99; Monthly $28.99; Yearly $94.99                                                                                                                      | $17.99; $39.99; $129.99                                                   | £12.99; £29.99; £99.99                                                   | No             | No               |
| [IPTV Player Live (zanapps)](https://apps.apple.com/us/app/id1662299469)                                                         | Monthly $4.99; Yearly $29.99                                                                                                                                      | $6.99; $39.99                                                             | £4.99; £29.99                                                            | Yes            | No               |

- What each paywall holds back: UHF Pro is cross-device sync, no ads or watermarks, unlimited EPG navigation, reminders and Family Sharing; everything else (multi-view, downloads, casting, Trakt, VPN, recording server, Atmos, Dolby Vision) is free — [App Store](https://apps.apple.com/us/app/id6443751726), [getuhf.com](https://www.getuhf.com).
- Opus prices by device count: 2 devices $2.99/month, $7.99/3 months, $19.99/year; 5 devices $4.99/month, $12.99/3 months, $29.99/year; 10 devices $39.99/year or $79.99 lifetime; the free tier has a "viewing limit" — [App Store](https://apps.apple.com/us/app/id1592313576). One purchase covers Apple and Android devices — [opusmediaplayer.com](https://www.opusmediaplayer.com).
- Lume free is 1 playlist and 1 profile; Pro adds unlimited playlists, downloads, multi-view, profiles, Trakt/Simkl, recording server, sports hub and Chromecast; "On Android, Lume Pro is a one-time $4.99 purchase" — [getlume.org](https://getlume.org).
- Snappier's site line is "All features. All devices. One subscription." — [snappieriptv.app](https://snappieriptv.app).
- SWIPTV's Premium unlocks unlimited catch-up, the full EPG and unlimited refresh — [lookup](https://itunes.apple.com/lookup?id=1658538188&country=us).
- IPTVX also sells cosmetic add-ons and offers its site's sponsor slot and an affiliate programme — [iptvx.app](https://iptvx.app).
- UHF's US-to-CA price ratio is 1.4–1.5x ($17.99 to $24.99 annual; $49.99 to $69.99 lifetime) — [US](https://apps.apple.com/us/app/id6443751726), [CA](https://apps.apple.com/ca/app/id6443751726).

**Policy and removals**

- June 2026: Apple revised App Review guideline 4.3(b) so that apps in oversaturated categories that are not updated, improved or attracting customers may be removed — [MacRumors](https://macrumors.com/2026/06/09/app-store-guidelines-low-quality-apps/).
- October 2026: Apple added guideline 2.5.19, under which adding functionality not present in the reviewed version risks removal — [9to5Mac](https://9to5mac.com/2026/10/16/apples-new-app-store-rules-crack-down-on-ai-nudification-and-bait-and-switch-apps/).
- 5 March 2026: a Portuguese tech site reported 36 IPTV-associated apps with over 26 million downloads were removed "da Google Play e da App Store" during an anti-piracy push around the men's T20 Cricket World Cup, naming Televizo, IPTV Smarters Pro, XCIPTV, VU IPTV Player and XTV Ultra; it does not say which store each came from or cite a court order for the app removals — [4gnews](https://4gnews.pt/iptv-pirata-36-apps-muito-populares-desapareceram-do-android-e-ios/). Contradicted in part for Apple's US, CA and GB storefronts, where VU IPTV PLAYER is still listed on 2026-12-05 (last updated 2025-11-17) — [App Store](https://apps.apple.com/us/app/id6526480705).
- IPTV Smarters was earlier removed from Google Play after a complaint while the App Store version stayed up — [TorrentFreak](https://torrentfreak.com/popular-iptv-smarters-app-removed-from-google-play-following-complaint/).
- Chillio's removal from the App Store (see section 1) — [AppGoblin](https://appgoblin.info/apps/6478813450).
- Every listing read carries a "player only, no content" disclaimer; UHF goes further and says it "may suspend or delete your account" on copyright complaints — [App Store](https://apps.apple.com/us/app/id6443751726). Opus states "Images in the store listing are mock-ups" — [App Store](https://apps.apple.com/us/app/id1592313576).
- Age ratings vary: most are 4+, but GSE PRO, IPTV Pro Play List M3U, IPTV Streamer, APTV, TeeviHub and zanapps' IPTV Player Live are 17+ — [lookup](https://itunes.apple.com/lookup?id=6443923265,1454657417,1137962801,1630403500,6772052880,1662299469&country=us).

### Inferences

- A lifetime option is expected on Apple platforms: 12 apps in the table list an item labelled "Lifetime" (UHF, Snappier, Opus, GSE Player, Infuse, Lume, SWIPTV, Perfect IPTV, Car TV, VU, TVGSOFT, IPTV Expert), from $9.99 (Lume) to $99.99 (Snappier, Infuse), with $19.99–$59.99 the common band.
- UHF's price ($17.99/year) undercuts IPTVX ($28.99) and Snappier ($24.99) while giving away more; it is the reference price a Tuned Premium on iOS would be compared with.
- The 4gnews removal report is thinly sourced (it names 5 of 36 apps and no requester); it should be treated as a signal of takedown pressure centred on India rather than as proof of specific App Store removals.
- Rule 4.3(b) is the main App Store risk for a new IPTV player: the category is visibly saturated with clones, so a new entry needs clearly distinct design and features at review.

### Gaps

- What IPTVX's "PRO - TV" ($44.99) and "FULL for PRO" ($28.99) products cover, and whether "PRO - TV" is a one-time purchase, is not stated on the listing.
- Which of Opus's and IPTV Expert's many listed price points are current is not determinable from the listing.
- No revenue or download estimates were found other than the developers' own claims (IPTVX "millions of downloads"; Opus "1M+ downloads").
- No first-hand developer accounts of App Store rejections for IPTV players were found.

## 8. Top charts (US, Canada, UK) and apps not in the brief

### Takeaway

IPTV players barely chart. On 2026-12-05 none was in the top 100 free iPhone apps in Entertainment or Photo & Video in any of the three countries. They appear only in Entertainment top paid (the abandoned GSE SMART IPTV PRO at #26 US, #32 CA, #14 GB) and at the bottom of Entertainment top grossing (UHF #97 CA and #96 GB; TeeviHub #87 GB).

### Cited Findings

- US Entertainment top paid: GSE SMART IPTV PRO #26 ($2.99); Tivimax IPTV Player (Premium) #35 ($19.99) — [US top paid feed](https://itunes.apple.com/us/rss/toppaidapplications/limit=200/genre=6016/json).
- CA Entertainment top paid: GSE SMART IPTV PRO #32 ($3.99); Tivimax Premium #71 ($24.99) — [CA top paid feed](https://itunes.apple.com/ca/rss/toppaidapplications/limit=200/genre=6016/json).
- GB Entertainment top paid: GSE SMART IPTV PRO #14 (£2.99); IPTV Smart Pro - 4K Live TV #56 (£4.99); neTV: IPTV Player & Live TV #99 (£1.99, seller Harvin Paul) — [GB top paid feed](https://itunes.apple.com/gb/rss/toppaidapplications/limit=200/genre=6016/json).
- CA Entertainment top grossing: UHF #97 — [CA top grossing feed](https://itunes.apple.com/ca/rss/topgrossingapplications/limit=200/genre=6016/json).
- GB Entertainment top grossing: TeeviHub #87; UHF #96 — [GB top grossing feed](https://itunes.apple.com/gb/rss/topgrossingapplications/limit=200/genre=6016/json).
- US Entertainment top grossing and top free: no IPTV player in the top 100 — [US top grossing feed](https://itunes.apple.com/us/rss/topgrossingapplications/limit=200/genre=6016/json), [US top free feed](https://itunes.apple.com/us/rss/topfreeapplications/limit=200/genre=6016/json).
- Photo & Video: no IPTV player in the top 100 free, paid or grossing in the US or CA; in GB, "Downloader by aftvnews & Iptv" (seller Saad Ouahbi, an imitation of the Fire TV Downloader name) is #91 free. VLC is #25 US, #21 CA, #27 GB free — [US](https://itunes.apple.com/us/rss/topfreeapplications/limit=200/genre=6008/json), [CA](https://itunes.apple.com/ca/rss/topfreeapplications/limit=200/genre=6008/json), [GB](https://itunes.apple.com/gb/rss/topfreeapplications/limit=200/genre=6008/json).
- Apps not in the brief that the charts and searches surfaced, all profiled in sections 1 and 7: Car TV - IPTV Smart Player, ibo Pro Player, Perfect IPTV Player, VU IPTV Player, IPTV Streamer, TVGSOFT IPTV Player, Mega IPTV, APTV, iMPlayer (iOS/tvOS), IPTV Player Live (zanapps), Smarters IPTV Player, IPTV Expert, IPTV Smart Pro, SWIPTV, Tivimax, Lume, TeeviHub, neTV.
- TeeviHub charts in GB top grossing despite a 2.29 average from 66 GB ratings, with weekly pricing of £12.99 — [App Store](https://apps.apple.com/gb/app/id6772052880).

### Inferences

- With no IPTV player in the top 100 free of either category, App Store search (keywords such as "IPTV", "Smarters", "Xtream", "M3U") rather than chart placement drives discovery; that explains the name-squatting.
- TeeviHub's rank with poor ratings and high weekly prices fits the pattern of paid-acquisition subscription apps rather than product quality.
- GSE's top-paid rank four years after its last update shows how long brand recognition lasts in this category.

### Gaps

- Apple's RSS feeds stop at rank 100 and cover iPhone only; iPad and Apple TV charts, and ranks 101–200, were not available. tvOS chart positions for iPlayTV, UHF and IPTVX are therefore unknown.
- Chart ranks are a single-day snapshot; no rank history was retrieved.

## 9. "TubPlayer" / "Tub Player" / "tubplayer"

### Takeaway

It could not be identified. No IPTV player named TubPlayer, Tub Player, TuboPlayer or Tube Player IPTV exists in the US, CA or GB App Store, and web search found none on any platform.

### Cited Findings

- App Store searches for "tubplayer", "tub player", "tuboplayer", "Tubo Player", "TubPlayer IPTV" and "tube player iptv" in the US (and "TubPlayer", "Tub Player IPTV" in CA and GB) return only YouTube-style music/video players (PLAYit, Tube PiP, "Cloud Music Tube Player") or generic IPTV players, none with a matching name — [search API](https://itunes.apple.com/search?term=tubplayer&country=us&entity=software), [search API](https://itunes.apple.com/search?term=tube+player+iptv&country=us&media=software).
- The nearest name matches in the App Store are "Snap IPTV Tube Live TV Player" (Dede Cengiz, last updated 2020-06-09, 757 US ratings) and "IPTV Smarters Player - IPTube" (Kofi Austin, 4 US ratings) — [search API](https://itunes.apple.com/search?term=tube+player+iptv&country=us&media=software), [lookup](https://itunes.apple.com/lookup?id=6686399359&country=us).
- A web search for "TubPlayer" OR "Tub Player" OR "TuboPlayer" with "IPTV player app" returned no app by any of those names — search run 2026-12-05, results were unrelated App Store listings such as [IPTVPlayer.io](https://apps.apple.com/us/app/id6482853350).

### Inferences

- The most plausible readings, in rough order: (a) a mis-hearing or mis-typing of a known player with a similar sound, such as iMPlayer, ibo Player or Televizo/TiviMate; (b) a rebranded white-label player distributed by an IPTV provider outside the stores (sideloaded APK), which would not be indexed; (c) Tubi, the free ad-supported streaming service, which is not an IPTV player. None of these can be confirmed.

### Gaps

- Google Play, the Amazon Appstore, Samsung and LG stores were not searched directly for this name; only general web search was used. A store link, screenshot or developer name from the user would settle it.
