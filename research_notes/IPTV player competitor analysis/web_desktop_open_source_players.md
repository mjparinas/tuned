# Web, desktop and open-source / self-hosted IPTV players (state as of 2026-12-05)

Method notes for the report writer:

- "GitHub API, 2026-12-05" means the figure was read from `api.github.com/repos/<owner>/<repo>` (stars, forks, last push, licence) or summed from `/releases` asset `download_count` on 2026-12-05. The linked repo page shows the same numbers. Release-asset totals count every asset download, including auto-updater fetches, so they overstate unique users.
- "Flathub API" means `https://flathub.org/api/v2/stats/<app-id>`, "Docker Hub API" means `https://hub.docker.com/v2/repositories/<ns>/<name>/`, and "Microsoft Store API" means `storeedgefd.dsx.mp.microsoft.com/v9.0/products/<id>?market=US` (US market, read 2026-12-05).
- Anything marked **unverified** was not confirmed from a primary source.
- Mobile-first commercial apps and smart-TV activation-fee apps are out of scope (other researchers).

## Which web-based IPTV players exist, how do they handle CORS/mixed-content and whether they relay streams through their servers, and how are they monetized?

### Takeaway

Almost every browser IPTV player found, hosted or self-hosted, solves CORS, mixed content and raw MPEG-TS by proxying (and often remuxing/transcoding) the stream through a server; the few that play direct say plainly that the provider must send CORS headers and HTTPS. Hosted ones are either free (relay cost carried by the operator), a funnel for a paid native app, or white-label scripts aimed at IPTV resellers; none found charges specifically for a no-relay browser player, which is the position Tuned's Premium `/watch` takes.

### Cited Findings

**Self-hosted web players (open source)**

- **IPTVnator PWA / Docker**: the same app runs in the browser as a self-hosted PWA with its own backend container (`docker compose ... up`); the README lists what the browser version lacks: "The PWA does not include M3U XMLTV, Embedded MPV, managed external-player launching, the download manager or Electron remote-control features", and XMLTV imports and catch-up "run on desktop". Connected clients can share sources, with separate opt-ins to sync favourites, recently viewed and watch progress — [IPTVnator README](https://github.com/4gray/iptvnator)
- IPTVnator Docker image: 349,276 pulls (Docker Hub API, 2026-12-05) — [Docker Hub 4gray/iptvnator](https://hub.docker.com/r/4gray/iptvnator)
- **NodeCast TV** (technomancer702/nodecast-tv): self-hosted web app for Xtream and M3U with Live TV, 24-hour EPG grid, VOD and series, favourites, admin/viewer accounts, OIDC SSO, virtual scrolling for 7,000+ channel playlists, hardware transcoding (NVENC, AMF, QuickSync, VAAPI). GPL-3.0; 1,613 stars, 260 forks, last push 2026-11-08 (GitHub API, 2026-12-05) — [nodecast-tv](https://github.com/technomancer702/nodecast-tv/)
- NodeCast TV's documented fix for both CORS errors and mixed content (`fragLoadError` when an HTTPS page loads HTTP streams) is "Force Backend Proxy", which "routes streams through the server, bypassing browser CORS restrictions"; MPEG-TS is remuxed with FFmpeg; HLS is the recommended format; RTMP/RTSP are not supported — [nodecast-tv](https://github.com/technomancer702/nodecast-tv/)
- **netv** (jvdillon/netv): "Minimal self-hosted IPTV web interface with GPU transcoding, EPG, VOD, Chromecast, Xtream, and AI upscaling". Apache-2.0; 521 stars, 47 forks, last push 2026-12-05 (GitHub API) — [netv](https://github.com/jvdillon/netv)
- **Streamity** (lKinderBueno/Streamity-Xtream-IPTV-Web-player, by IPTVEditor.com): a React web player for Xtream API that a provider or reseller installs on their own PHP/MySQL host; features: customizable name and logo (white-label), guide and metadata view, picture-in-picture, favourites, resume, auto-play next episode. 379 stars, 167 forks, last push 2026-01-18, no licence file (GitHub API). The official hosted site is streamity.tv — [Streamity repo](https://github.com/lKinderBueno/Streamity-Xtream-IPTV-Web-player)
- **streamdock** (limmer55/streamdock): "A Web-IPTV Player docker image", GPL-3.0, 251 stars, **archived**, last push 2024-12-05 (GitHub API) — [streamdock](https://github.com/limmer55/streamdock)
- **rtp2httpd** (stackia/rtp2httpd): multicast RTP/RTSP to unicast HTTP converter "with built-in web player"; 2,379 stars, 388 forks, GPL-2.0 (GitHub API). Aimed at ISP multicast IPTV, not Xtream — [rtp2httpd](https://github.com/stackia/rtp2httpd)
- **MOE-IPTV-Player**: "A serverless IPTV web player with M3U management and dead-link cleaning, powered by Cloudflare Workers"; MIT, 92 stars (GitHub API) — [MOE-IPTV-Player](https://github.com/Mohammad-Aali/MOE-IPTV-Player)
- **StreamFlix** (chriz-3656/streamflix): Netflix-style web player with hls.js; its docs say a relay rewrites nested HLS URLs (segments/keys) "so the browser always requests proxied endpoints" to avoid CORS and mixed-content failures. MIT, 32 stars (GitHub API) — [streamflix](https://github.com/chriz-3656/streamflix)
- **iTzFaisal/iptv-tv-app**: browser Xtream player on GitHub Pages "+ a Cloudflare Worker stream gateway" (i.e. relayed); 0 stars (GitHub API) — [iptv-tv-app](https://github.com/iTzFaisal/iptv-tv-app)
- **xsukax-IPTV-Player**: single-file HTML player that streams directly with no proxy, "client-side encryption and zero-server data storage"; GPL-3.0, 13 stars (GitHub API) — [xsukax-IPTV-Player](https://github.com/xsukax/xsukax-IPTV-Player)
- **Guovin/iptv-player-web** (Vue web player, 210 stars, MIT) and **afzafri/IPTV-Player-Web-App** (46 stars, MIT) are other small browser players (GitHub API) — [iptv-player-web](https://github.com/Guovin/iptv-player-web); [IPTV-Player-Web-App](https://github.com/afzafri/IPTV-Player-Web-App)
- Middleware that includes a browser player/proxy: **Dispatcharr** lists "Stream Proxy & Relay", output profiles that transcode "AAC for browsers", and in-progress recording playback — [Dispatcharr README](https://github.com/Dispatcharr/Dispatcharr)
- Generic HLS CORS proxies people put in front of web players: `@warren-bank/hls-proxy` "adds permissive CORS response headers to all proxied files"; MediaFlow Proxy; Eltik M3U8-Proxy — [hls-proxy on npm](https://npmjs.com/package/@warren-bank/hls-proxy); [mediaflow-proxy](https://github.com/KBeppeK/mediaflow-proxy); [M3U8-Proxy](https://github.com/Eltik/M3U8-Proxy)
- A browser extension approach: "Open IPTV Companion" (Firefox add-on) handles CORS and EPG syncing locally with no server, and is only active on the Open IPTV web app — [Open IPTV Companion](https://addons.mozilla.org/firefox/addon/open-iptv-companion/)

**Hosted web players (SaaS / free sites)**

- **Streamly** (iptvwebplayer.org; repo kvnpyy/streamly): browser player for Xtream and M3U with Live TV + EPG, movies and series, a TV-browser mode with remote navigation, optional Docker self-hosting. "Free at iptvwebplayer.org", no paid tier shown. It relays: "We proxy streams so HLS actually plays in the browser without CORS nonsense." Operator not named; no user numbers — [iptvwebplayer.org](https://iptvwebplayer.org/)
- **M3UFY** (m3ufy.com): an app with a free "Online IPTV player" tool; advertises EPG, pause and record, multiview, Jellyfin/Emby/Plex sources, Stremio/JSON add-ons, Trakt sync, profiles, built-in WireGuard VPN. Pricing: 7 days free per device, then €9.99/year, €24.90 lifetime, or €79 lifetime for five devices; "no tiers, no adverts". The page does not say whether streams pass through its servers. Operator not named — [m3ufy.com](https://m3ufy.com/index.html)
- **Klipa** online IPTV player: states the source must allow browser access and use HTTPS on the site; notes that some codecs, raw MPEG-TS, DRM and sources needing custom headers need a native player (i.e. direct play, no relay) — [klipa.tv/tools/iptv-player](https://klipa.tv/tools/iptv-player/)
- Other hosted browser players surfaced by search: **IPTV-Player.me** (advertises HLS, Xtream and M3U, including plain-HTTP lists), **MAX IPTV Web Player** (maxiptv.app), **m3uiptv.com** online M3U player. Features and relay behaviour of these were not read from the pages — **unverified** beyond existence — [iptv-player.me](https://iptv-player.me/); [maxiptv.app web](https://maxiptv.app/platforms/web); [m3uiptv.com](https://ge.m3uiptv.com/m3u-player-online.php)
- A browser on an HTTPS page cannot load plain-HTTP streams and raw MPEG-TS often won't play, which is why these tools relay, remux or transcode (stated across the projects above, e.g. NodeCast TV's troubleshooting) — [nodecast-tv](https://github.com/technomancer702/nodecast-tv/)

### Inferences

- Three monetization patterns: (1) free hosted relay with no stated revenue (Streamly; sustainability unclear), (2) web player as a free tool that sells a paid native app (M3UFY at €9.99/yr or €24.90 lifetime), (3) white-label scripts a provider installs on its own domain (Streamity, and reportedly the Smarters "WebTV" player), where the customer is the IPTV reseller, not the viewer.
- A hosted relay means the operator's server makes the connection to the user's provider, so the provider sees the relay's IP, and the operator carries bandwidth cost and legal exposure. A no-relay player (Tuned's `/watch`, Klipa, xsukax) avoids that but only works where the provider serves HTTPS with CORS headers and a browser-playable container, so reach is narrower. This is a real, explainable differentiator and also a support burden.
- Self-hosted web players (NodeCast TV, netv, IPTVnator PWA, Dispatcharr) sidestep the issue by having the user run the relay on their own LAN; that suits r/selfhosted users, not mainstream viewers.
- None of the web players found advertises enforcing one provider connection at a time or a browser "lease"; Tuned's one-stream guarantee appears uncommon in this segment (absence of evidence, not confirmed absence).

### Gaps

- **IPTV Smarters web player / "WebTV" player**: two searches returned only mobile App Store listings and WHMCS billing modules; `webtv.iptvsmarters.com` did not respond (connection failed, 2026-12-05). Existence, price and relay behaviour of an official Smarters web player are **unverified**.
- No Similarweb or other traffic estimates were obtained for any hosted web player.
- Streamity's hosted pricing (streamity.tv) and whether the hosted version relays were not checked.
- Whether M3UFY, IPTV-Player.me and MAX IPTV relay streams is not stated on the pages read.

## Which desktop players are most used for Xtream/M3U playlists on Windows and macOS, and what do they offer beyond VLC?

### Takeaway

VLC is by far the largest install base but is only a stream opener (no Xtream login, no guide grid, no categories); the dedicated desktop choice is IPTVnator (7,940 stars, about 2.34M release downloads), with MyIPTV Player the Microsoft Store default despite a 3.4 rating, and a fast-growing group of Tauri/mpv newcomers (ynoTV, Fred TV, Extreme-InfiniTV) adding multiview, DVR, failover and Trakt/Simkl that used to be mobile-only.

### Cited Findings

**VLC (VideoLAN)**

- Total downloads counted by VideoLAN: 7,229,896,333; Windows 5,649,488,712; macOS 415,780,290; Android app 931,335,303; iOS app 148,049,786; page generated 12 Nov 2026. Excludes Linux distributions and app stores — [VideoLAN download stats](https://www.videolan.org/vlc/stats/downloads.html)
- GitHub mirror videolan/vlc: 20,706 stars, 6,492 forks, GPL-2.0, last push 2026-12-05 (GitHub API) — [videolan/vlc](https://github.com/videolan/vlc)
- Microsoft Store: "VLC" (Win32 listing) 4.7 from 4,017 ratings; "VLC UWP" 4.1 from 3,407 ratings; both free (Microsoft Store API, US, 2026-12-05) — [VLC on Microsoft Store](https://apps.microsoft.com/detail/XPDM1ZW6815MQM); [VLC UWP](https://apps.microsoft.com/detail/9NBLGGH4VVNH)
- Flathub: 6,333,313 total installs, 97,731 in the last month (Flathub API, 2026-12-05) — [Flathub org.videolan.VLC stats](https://flathub.org/api/v2/stats/org.videolan.VLC)
- For IPTV, review sites describe VLC as "No TV guide, no Xtream login, no categories", good for a single M3U link (third-party review, commercial site) — [watchfinally.com comparison](https://watchfinally.com/best-iptv-player-windows/)

**IPTVnator (4gray; Electron + Angular; MIT)**

- 7,940 stars, 1,110 forks, 166 open issues, last push 2026-12-05, created 2019-10-06; latest release v0.25.0 on 2026-11-08; 2,341,587 total release-asset downloads (GitHub API, 2026-12-05) — [4gray/iptvnator](https://github.com/4gray/iptvnator)
- Sources: local/remote M3U/M3U8, Xtream Codes, Stalker/Ministra portals, per-playlist User-Agent. Live TV: groups, search, favourites, multi-channel guide grid, XMLTV, catch-up/timeshift (desktop only). VOD: posters, seasons, resume, watch history, optional TMDB with the user's own key (cast, trailers, "Similar" rail, actor pages). Download manager for offline movies and episodes (desktop). Players: HLS.js/Video.js, external MPV/VLC/IINA, experimental embedded MPV. 21 languages, command palette, phone remote for the desktop player — [IPTVnator features](https://github.com/4gray/iptvnator/blob/master/docs/features.md)
- Platforms: macOS (Apple Silicon/Intel), Windows, Linux (AppImage, deb, rpm, Snap), self-hosted PWA via Docker; experimental LG webOS and Samsung Tizen client (Developer Mode install), experimental Fire TV/Android TV shell APK, and an Enigma2 plugin (Dreaminator) — [IPTVnator README](https://github.com/4gray/iptvnator)
- The README warns about "unofficial websites" impersonating the project — [IPTVnator README](https://github.com/4gray/iptvnator)
- Snap store stable channel is at 0.24.0 (publisher "fourgray"), behind GitHub's 0.25.0 (Snap API, 2026-12-05) — [Snapcraft iptvnator](https://snapcraft.io/iptvnator)
- No recording/DVR and no multiview appear in its feature list — [IPTVnator features](https://github.com/4gray/iptvnator/blob/master/docs/features.md)

**MyIPTV Player (Vbfnet Apps; Windows/Xbox; closed source, free with ads)**

- Microsoft Store: 3.4 average from 356 ratings (US market), free, released 2017-10-15, last updated 2026-05-26, publisher "Vbfnet Apps" (Microsoft Store API, 2026-12-05) — [MyIPTV Player on Microsoft Store](https://apps.microsoft.com/detail/9pjj2nmbf0tr)
- Runs on Windows 10/11 PCs and tablets and Xbox One/Series X|S; has EPG and VOD and can hand playback to VLC or Media Player (provider help-desk guide and review) — [windowsreport.com](https://windowsreport.com/software/myiptv-player-windows-10/); [asgardiptvhelp guide](https://asgardiptvhelp.zohodesk.eu/portal/en/kb/articles/myiptv-player)
- Review sources conflict on Xtream login support: one calls it the best free Windows player "thanks to its Microsoft Store availability, EPG and Xtream support", another says Xtream support is "Not confirmed" — [zyminex.com](https://zyminex.com/iptv-usa/best-iptv-player-for-windows/); contradicted by [watchfinally.com](https://watchfinally.com/best-iptv-player-windows/)

**Other Microsoft Store IPTV apps (search for "iptv", US, 2026-12-05; rating counts not returned by the search endpoint)**

- IPTV (Димитър Минчев) 2.9; IPTV Smarters Pro - Smart IPTV+ (ssProx) 4.5; IPTV Expert Player: M3U & EPG (LIFTOFF) 4.7, with a paid "IPTV Expert Premium Player" at $29.99 rated 4.3; IPTV Player Zero (Built By Board Ltd) 4.8; IPEXO IPTV Player 4.4; Smarters IPTV (SmartersPlayer LLC) 3.1 and Smarters IPTV Pro 3.2; IPTV One: TV & Movie Player (Runway) 4.7; M3U IPTV (Herber eDevelopment) 4.0; Neutro IPTV Player 4.2; Kodi (Kodi Foundation) 4.4 — [Microsoft Store search "iptv"](https://apps.microsoft.com/search?query=iptv)

**ynoTV (tbeezy; Windows only; Tauri v2 + mpv; AGPL-3.0)**

- 479 stars, 44 forks, created 2026-02-17, latest release v2.5.7 on 2026-10-08; 302,643 total release-asset downloads (GitHub API, 2026-12-05) — [tbeezy/ynotv](https://github.com/tbeezy/ynotv)
- Features: M3U, Xtream and Stalker; multiple EPG sources; grid EPG with preview window; catch-up and cached time shift; automatic stream fallback and auto-grouping of duplicate channels into failover groups; backup DNS/URLs; multiview (resizable PiP and 2x2 grid of four streams); built-in DVR (record now or scheduled); watchlist and reminders that auto-switch channel; sports tab with live scores and team-to-channel linking; bulk stream probe (alive/dead/geoblocked/DRM); playlist and EPG editors with M3U export; TMDB/RPDB VOD metadata; Trakt and Simkl scrobbling; OpenSubtitles; Stremio add-ons and Nuvio sync; Jellyfin (beta); cast to TV; phone remote via QR; gamepad support; 24 UI languages; 40+ themes — [ynoTV README](https://github.com/tbeezy/ynotv)

**Fred TV, formerly Open TV (Fredolx; Tauri + mpv; GPL-2.0)**

- 4,209 stars, 264 forks, latest release v1.9.1 on 2026-01-19, last push 2026-06-14; 123,731 total release-asset downloads (GitHub API, 2026-12-05) — [Fredolx/open-tv](https://github.com/Fredolx/open-tv)
- Flathub (dev.fredol.open-tv): 165,286 total installs, 5,620 in the last month (Flathub API, 2026-12-05) — [Flathub Fred TV stats](https://flathub.org/api/v2/stats/dev.fredol.open-tv)
- Features: M3U file, M3U link and Xtream sources; multiple sources; record while watching; TV-remote-friendly UI; favourites; custom channels that can be shared; re-stream a channel to friends or other devices; "Super low RAM usage, crazy speeds, and instant search". Depends on mpv, ffmpeg and yt-dlp (bundled on Windows and Flatpak) — [Fred TV README](https://github.com/Fredolx/open-tv)
- Maintenance signal: single developer; README says "This project NEEDS your help ... I am in dire need of support to continue developing this project"; funded by donations (GitHub Sponsors, PayPal, crypto). No push since June 2026 — [Fred TV README](https://github.com/Fredolx/open-tv)
- No EPG is listed in the README feature list — [Fred TV README](https://github.com/Fredolx/open-tv)

**Megacubo (Edenware; Electron desktop + Android; GPL-3.0, freemium)**

- 635 stars, 93 forks, latest release v17.8.1 on 2026-12-02, repo created 2017-12-29; 357,784 total release-asset downloads (GitHub API, 2026-12-05) — [EdenwareApps/Megacubo](https://github.com/EdenwareApps/Megacubo)
- Features: M3U playlists, live TV and radio, programme guide, "Community mode" (community-shared lists), miniplayer/PiP, bookmarks and history, external player support, hardware-accelerated playback. An optional one-time Premium licence (no subscription) adds recording, downloads, scheduled recordings and casting. Price not stated on the page. The site cites "170+ releases" since 2008 — [megacubo.tv](https://megacubo.tv/); [Megacubo README](https://github.com/EdenwareApps/Megacubo)
- Platforms: Windows (x64, x86, ARM64), macOS (Apple Silicon and Intel), Linux (AppImage, Snap, Flatpak, x64 and ARM64), Android, Android TV and TV boxes via APK — [megacubo.tv](https://megacubo.tv/)
- The site and README do not mention Xtream Codes login — [megacubo.tv](https://megacubo.tv/)

**Hypnotix (Linux Mint; Python + libmpv; GPLv3; Linux only)**

- 1,789 stars, 249 forks, 192 open issues, last push 2026-11-24 (tag master.mint27) (GitHub API, 2026-12-05) — [linuxmint/hypnotix](https://github.com/linuxmint/hypnotix)
- "IPTV streaming application with support for live TV, movies and series"; providers of type M3U URL, Xtream API, local M3U; ships preconfigured with the Free-TV provider (free, legal, no adult content) — [Hypnotix README](https://github.com/linuxmint/hypnotix)
- Whether current Hypnotix shows EPG is disputed between third-party guides: one lists EPG and PVR features, another says programme details are not shown — [geeksmint.com](https://www.geeksmint.com/hypnotix-iptv-streaming-app-for-linux/); contradicted by [itsfoss.com](https://itsfoss.com/hypnotix-iptv-app/)

**Yuki-IPTV (Linux; mpv-based; fork of Astroncia IPTV)**

- The original project appears to be gone: the Codeberg repo URL returns 404 (2026-12-05), the Flathub packaging repo `flathub/io.github.yuki_iptv.yuki-iptv` is archived (last push 2025-12-30), and a fork describes itself as "a fork of the original Yuki IPTV project which seems to no longer exist" — [flathub/io.github.yuki_iptv.yuki-iptv](https://github.com/flathub/io.github.yuki_iptv.yuki-iptv); [christheradioguy/yuki-iptv](https://github.com/christheradioguy/yuki-iptv)
- A community-maintained fork exists: itachi-re/yuki-iptv, 13 stars, 4 forks, last push 2026-11-28 (GitHub API) — [itachi-re/yuki-iptv](https://github.com/itachi-re/yuki-iptv)
- A comparison article describes Yuki-IPTV as offering EPG and recording support (third-party) — [incastro.altervista.org comparison](https://incastro.altervista.org/en/hypnotix-opentv-and-yuki-iptv-a-complete-comparison-for-iptv-streaming-on-linux/)

**Kodi + PVR IPTV Simple Client (Kodi Foundation / Team Kodi; GPL-2.0; free)**

- xbmc/xbmc: 21,589 stars, 6,719 forks, last push 2026-12-05. kodi-pvr/pvr.iptvsimple: 958 stars, 402 forks, last push 2026-11-30, latest tagged release 22.6.1-Piers (2025-11-09). kodi-pvr/pvr.stalker (Stalker middleware client): 50 stars, 67 forks (GitHub API, 2026-12-05) — [xbmc/xbmc](https://github.com/xbmc/xbmc); [pvr.iptvsimple](https://github.com/kodi-pvr/pvr.iptvsimple); [pvr.stalker](https://github.com/kodi-pvr/pvr.stalker)
- Platforms per the repo description: Android, BSD, Linux, macOS, iOS, tvOS and Windows — [xbmc/xbmc](https://github.com/xbmc/xbmc)
- IPTV Simple supports catch-up and timeshifted catch-up since v4.9.0 (Kodi Matrix), configured per channel in the M3U (e.g. `catchup-days`); timeshift and catch-up modes need the `inputstream.ffmpegdirect` add-on — [Kodi forum announcement](https://forum.kodi.tv/showthread.php?tid=351431); [pvr.iptvsimple README](https://github.com/kodi-pvr/pvr.iptvsimple)
- Flathub: 1,086,588 total installs, 17,501 in the last month (Flathub API, 2026-12-05). Microsoft Store rating 4.4 (count not returned) — [Flathub tv.kodi.Kodi stats](https://flathub.org/api/v2/stats/tv.kodi.Kodi); [Microsoft Store search](https://apps.microsoft.com/search?query=iptv)
- A blog claims Kodi reached "62 million monthly users"; the source is a low-quality post citing unverifiable surveys — **unverified** — [connectquest blog](https://blog.connectquest.co.in/android/25-02-2026/analysis-kodis-untapped-potential---why-87-of-users-fail-to-.php)

**Newer cross-platform and notable GitHub projects (GitHub API, 2026-12-05)**

- **Extreme-InfiniTV** (infinitel8p): "Cross-platform IPTV player for Xtream Codes and M3U/M3U8 playlists. TV remote support, EPG, and offline downloads"; TypeScript, GPL-3.0, 228 stars, 34 forks, latest v1.9.0 (2026-08-31), 649,469 release-asset downloads (high relative to stars; likely inflated by updater traffic — inference) — [Extreme-InfiniTV](https://github.com/infinitel8p/Extreme-InfiniTV)
- **Ghosten-Player** (Flutter, AGPL-3.0): video player with network-disk direct play, metadata scraping and IPTV; 3,497 stars, 221 forks — [Ghosten-Player](https://github.com/GhostenEditor/Ghosten-Player)
- **easy_tv_live** (Flutter): "lightweight IPTV player, supports all platforms and Android TV"; 1,171 stars — [easy_tv_live](https://github.com/aiyakuaile/easy_tv_live)
- **xplayer** (TNT-Likely, Flutter, MIT): Android, Android TV, iOS, iPad, macOS, Windows; grouping, search, EPG; 222 stars — [xplayer](https://github.com/TNT-Likely/xplayer)
- **clubTivi** (Flutter, Apache-2.0): "intelligent EPG mapping, multi-provider stream failover"; 114 stars — [clubTivi](https://github.com/clubanderson/clubTivi)
- **better-iptv** (Tauri/Rust, GPL-2.0): Linux, Windows, macOS; M3U, Xtream, EPG guide; 80 stars — [better-iptv](https://github.com/mewset/better-iptv)
- **movena** (Tauri, GPL-3.0): "Private, cross-platform IPTV and VOD desktop player for Xtream Codes and M3U/M3U8, with XMLTV EPG, downloads"; 24 stars — [movena](https://github.com/movena-app/movena)
- **Lume** (Swift, AGPL-3.0): native IPTV player for Apple platforms, Xtream and M3U; 210 stars — [Lume](https://github.com/bilipp/Lume)
- **OKVideoMac** (Swift, GPL-3.0): native macOS player for Apple Silicon with Xtream and M3U/XMLTV; 137 stars — [OKVideoMac](https://github.com/yaolin-dev/OKVideoMac)
- **PlaylistEditorTV** (C#, MIT): Windows M3U editor/player with Kodi support; 363 stars; last push 2023-10-05 — [PlaylistEditorTV](https://github.com/Isayso/PlaylistEditorTV)
- Flathub Linux players: Fred TV 5,620 installs last month; TVHplayer (TVHeadend client, "Watch live TV and record your favorite shows") 2,462; EngPlayer ("Modern IPTV and Media Center") 2,301; Bing-r ("Modern Desktop IPTV and Media Player") 1,178 (Flathub search API, 2026-12-05) — [Flathub search "iptv"](https://flathub.org/apps/search?q=iptv)
- Open-source Android TV players are multiplying (context for Tuned, not desktop): mytv-android 3,279 stars; M3UAndroid 1,285 stars (**archived**, last push 2026-09-20); StreamVault-IPTV 1,131; IPVIO-Stream 956 ("Vibecoded with Claude ... Skip intro, cast pages, IMDb"); OwnTV 922 (Compose for TV, ExoPlayer + mpv, Xtream/M3U/Stalker) — [GitHub search "iptv player"](https://github.com/search?q=iptv+player&type=repositories&s=stars&o=desc)

**mpv and Streamlink (used underneath many of the above)**

- mpv-player/mpv: 38,444 stars, 3,715 forks; streamlink/streamlink: 12,031 stars, 1,220 forks, BSD-2-Clause (GitHub API, 2026-12-05) — [mpv](https://github.com/mpv-player/mpv); [streamlink](https://github.com/streamlink/streamlink)

### Inferences

- Beyond VLC, the desktop dedicated players add: Xtream/Stalker login with categories, an EPG grid, VOD with posters/TMDB and resume, favourites/history, catch-up, and (in the newest ones) DVR, multiview, failover, stream health scans and Trakt/Simkl. ynoTV's list overlaps heavily with Tuned's Android feature set (failover/backup copies, reminders with auto-switch, sports linking, OpenSubtitles, Trakt/Simkl, phone remote, cast), which shows that feature set is now reachable by a small open-source team in under a year.
- Nearly all the fast-growing desktop players embed mpv (ynoTV, Fred TV, Hypnotix, IPTVnator's experimental mode) rather than a browser engine, because MPEG-TS and odd codecs fail in Chromium. This mirrors Tuned's native-over-WebView reasoning.
- macOS has no clear dominant native IPTV player among open-source options; IPTVnator (Electron) is the default recommendation, with small Swift projects (Lume, OKVideoMac) emerging. Mac App Store commercial players were not researched here.
- MyIPTV Player's 3.4 rating from only 356 US ratings suggests the Windows Store segment is weakly served; several newer Store apps sit at 4.5 to 4.8.
- Open-source desktop projects are fragile: Fred TV's sole developer is asking for funding and has not pushed since June 2026; the original Yuki-IPTV has disappeared; M3UAndroid is archived.

### Gaps

- No reliable source ranks desktop IPTV players by actual usage; Reddit threads did not surface in search, and "best of" lists found are vendor or affiliate blogs.
- MyIPTV Player install counts and Xtream support are **unverified**. The developer name "Francis Bijumon" could not be confirmed; the Store lists the publisher as "Vbfnet Apps".
- Megacubo's Premium licence price is not stated on megacubo.tv.
- Official Kodi user/MAU figure: none found (**unverified**); Kodi's Google Play install band was not checked.
- Mac App Store listings and ratings for desktop IPTV apps were not collected.
- Hypnotix real usage is unknown: it ships preinstalled with Linux Mint, so GitHub downloads (10,131 release assets) say nothing about its base.

## What DVR/recording, multi-view, EPG and catch-up capabilities do the media-server options (Plex, Jellyfin, Emby, Channels DVR) provide when fed an M3U playlist, and what do they cost?

### Takeaway

Jellyfin (free) and Emby (Premiere: $4.99/month, $54/year, $119 lifetime) take an M3U tuner plus XMLTV directly and record; Plex needs Plex Pass ($6.99/month, $69.99/year, $749.99 lifetime since 1 July 2026) and an HDHomeRun-emulating bridge such as Threadfin, xTeVe or Dispatcharr; Channels DVR takes M3U "Custom Channels" natively, records when given XMLTV, and offers four-up multiview on Apple TV/iPad for about $8/month or $80/year. None of them consumes Xtream catch-up archives natively; that comes from middleware (Dispatcharr) or Kodi's IPTV Simple.

### Cited Findings

**Plex (Plex Inc.; closed source)**

- Lifetime Plex Pass is $749.99 as of 1 July 2026 (up from $249.99, which was up from $119.99 in March 2025); monthly $6.99 and annual $69.99 unchanged; a recurring 5-year plan at $249.99 was added. (Read from the search summary of Plex's blog post, not the page itself) — [Plex blog: New Lifetime Plex Pass Pricing](https://www.plex.tv/blog/new-lifetime-plex-pass-pricing/); [Android Authority on the 5-year plan](https://www.androidauthority.com/5-year-plex-pass-3683923/); [MacRumors on the 2025 increase](https://www.macrumors.com/2025/03/19/plex-price-increase/)
- Plex's Live TV & DVR is built around tuners and does not take M3U natively; the usual route is a bridge that presents the playlist as an HDHomeRun tuner (Threadfin on port 34400, xTeVe), and Live TV/DVR requires an active Plex Pass (third-party setup guides; Plex's own support article returned HTTP 403) — [bytesized-hosting Threadfin guide](https://bytesized-hosting.com/guides/threadfin-on-a-seedbox-m3u-iptv-proxy-for-plex-dvr); [iptvsetupguide.com](https://iptvsetupguide.com/iptv-on-plex/)
- Users: TechCrunch-reported "around 25 million users worldwide (September 2025)", as cited by a 2026 stats roundup (secondary); an older figure of 16 million monthly active users as of 2023 — [expandedramblings Plex statistics](https://expandedramblings.com/index.php/plex-statistics-facts/); [Plexopedia](https://www.plexopedia.com/plex-media-server/general/plex-stats/)
- Docker pulls: plexinc/pms-docker 931,691,817; linuxserver/plex 914,731,177 (Docker Hub API, 2026-12-05) — [plexinc/pms-docker](https://hub.docker.com/r/plexinc/pms-docker); [linuxserver/plex](https://hub.docker.com/r/linuxserver/plex)
- Plex Desktop on Flathub: 561,032 total installs, 8,275 last month (Flathub API, 2026-12-05) — [Flathub tv.plex.PlexDesktop stats](https://flathub.org/api/v2/stats/tv.plex.PlexDesktop)

**Jellyfin (community project; GPL-2.0; free, no paid tier)**

- jellyfin/jellyfin: 60,087 stars, 5,947 forks, last push 2026-12-04; jellyfin-web 4,030 stars; jellyfin-desktop 6,129 stars (GitHub API, 2026-12-05) — [jellyfin/jellyfin](https://github.com/jellyfin/jellyfin); [jellyfin-desktop](https://github.com/jellyfin/jellyfin-desktop)
- Live TV tuners: HDHomeRun (auto-detected) and M3U ("add IPTV channel playlists to view and record"); other tuner types via plugins. Guide data: Schedules Direct (paid, US and Canada) or XMLTV, mapped to channels. The docs say Jellyfin lets you "watch and record live television" and link a Live TV post-processing guide — [Jellyfin Live TV docs](https://jellyfin.org/docs/general/server/live-tv/)
- Docker pulls: jellyfin/jellyfin 483,873,829; linuxserver/jellyfin 171,420,789 (Docker Hub API, 2026-12-05) — [jellyfin/jellyfin on Docker Hub](https://hub.docker.com/r/jellyfin/jellyfin); [linuxserver/jellyfin](https://hub.docker.com/r/linuxserver/jellyfin)
- Flathub: Jellyfin Desktop (org.jellyfin.JellyfinDesktop) 766,240 total installs; the older Jellyfin Media Player listing 480,782 total (Flathub API, 2026-12-05) — [Flathub Jellyfin Desktop stats](https://flathub.org/api/v2/stats/org.jellyfin.JellyfinDesktop)

**Emby (Emby LLC; server now closed source)**

- Emby Premiere: $4.99/month, $54 for 1 year, $119 lifetime (one-time); one household, 30-device limit. Premiere features listed: Emby DVR (individual and series recordings), offline media downloads, free use of the Android/Fire TV/iOS/Xbox One/PS4 apps, hardware-accelerated transcoding, cinema intros, CarPlay/Android Auto, backup and restore, folder sync — [emby.media/premiere](https://emby.media/premiere.html)
- Emby has a built-in M3U tuner and XMLTV guide provider (third-party guide); secondary sources say Live TV itself sits behind Premiere, while Emby's Premiere page names only DVR — [iptvworld.stream guide](https://www.iptvworld.stream/blog/iptv-plex-jellyfin-emby); [jellywatch.app](https://jellywatch.app/blog/emby-premiere-pricing-cost-2026)
- Emby has discounted lifetime Premiere to $99 in Cyber Weekend sales — [Emby blog: Cyber Weekend sale](https://emby.media/community/blogs/entry/624-cyber-weekend-sale/); [Neowin](https://www.neowin.net/news/emby-premiere-lifetime-discounted-to-99-likely-the-last-time-price-will-be-so-low/)
- The public GitHub repo MediaBrowser/Emby (5,042 stars, 853 forks, GPL-2.0) has not been pushed since 2024-03-27 (GitHub API); Docker emby/embyserver has 267,208,038 pulls (Docker Hub API, 2026-12-05) — [MediaBrowser/Emby](https://github.com/MediaBrowser/Emby); [emby/embyserver](https://hub.docker.com/r/emby/embyserver)

**Channels DVR (Fancy Bits; closed source, subscription)**

- Price: community forum members state "$8/mo ($80/yr)" (January 2023 thread; not an official pricing page), and AlternativeTo lists $8 per month. Current official price not confirmed (getchannels.com pricing URLs returned a redirect or 404) — treat as **partly verified** — [Channels community: DVR pricing](https://community.getchannels.com/t/dvr-pricing/34670); [AlternativeTo](https://alternativeto.net/software/channels--live-tv/about)
- Custom Channels: import M3U from a URL or pasted text; "Most commonly MPEG-TS and HLS live streams"; supplying XMLTV guide data enables recording from custom channels — [getchannels.com/custom-channels](https://getchannels.com/custom-channels/)
- M3U playlists are limited to 750 channels, and custom channels are for streams the user has legal access to (support docs, via search summary) — [Channels docs: custom channels](https://getchannels.com/docs/channels-dvr-server/how-to/custom-channels)
- Multiview: "watch up to 4 live TV channels at once on Apple TV 4K and iPad" (App Store listing, via search summary) — [Channels: Whole Home DVR on the App Store](https://apps.apple.com/us/app/-/id1405359767)
- Server runs on macOS 11+, 64-bit Windows 10+, Linux, Raspberry Pi (no longer suggested), Synology, QNAP, WD MyCloud, ReadyNAS, Unraid, TrueNAS Scale, Asustor and Docker; clients are Apple TV, iOS, Android, Fire TV and Tesla; feature pages include Live TV & DVR, Multiview, Stream While Away and Media Library — [getchannels.com/dvr-server](https://getchannels.com/dvr-server/)
- Docker fancybits/channels-dvr: 3,810,750 pulls (Docker Hub API, 2026-12-05) — [fancybits/channels-dvr](https://hub.docker.com/r/fancybits/channels-dvr)

**Middleware people pair with the servers and players**

- **Dispatcharr** (AGPL-3.0): 4,602 stars, 373 forks, 301 open issues, created 2025-02-18, latest v0.34.1 (2026-11-17), last push 2026-12-05 (GitHub API); Docker Hub 463,397 pulls (primary image is on ghcr.io, not counted). Imports M3U and Xtream; EPG from XMLTV or Schedules Direct with auto-matching and dummy guides; built-in DVR with series rules, Comskip and in-progress playback; proxies Xtream catch-up/timeshift; VOD with IMDB/TMDB; outputs M3U, XMLTV, Xtream Codes API or HDHomeRun emulation for Plex/Emby/Jellyfin; FFmpeg output profiles; automatic failover; live stats; multi-user permissions; plugin system — [Dispatcharr README](https://github.com/Dispatcharr/Dispatcharr); [Docker Hub](https://hub.docker.com/r/dispatcharr/dispatcharr)
- **Threadfin** (MIT; "M3U proxy for Kernel/Plex/Jellyfin/Emby based on xTeVe"): 1,786 stars, 137 forks, latest release 1.2.37 (2025-09-11), no push since 2025-10-03; 229,353 release downloads; Docker fyb3roptik/threadfin 2,814,056 pulls (GitHub and Docker Hub APIs, 2026-12-05) — [Threadfin](https://github.com/Threadfin/Threadfin); [Docker Hub](https://hub.docker.com/r/fyb3roptik/threadfin)
- **xTeVe** (MIT; "M3U Proxy for Plex DVR and Emby Live TV"): 2,278 stars, 249 forks; last tagged release 2.2.0.200 on 2021-03-29; community Docker image alturismo/xteve 10,283,952 pulls, last updated 2021-08-03. A hosting guide calls it "mostly superseded by Threadfin" — [xTeVe](https://github.com/xteve-project/xTeVe); [alturismo/xteve](https://hub.docker.com/r/alturismo/xteve); [bytesized-hosting xTeVe guide](https://bytesized-hosting.com/guides/xteve-on-a-seedbox-m3u-proxy-for-plex-dvr-legacy)
- **TVHeadend** (GPL-3.0): "the leading TV streaming server for Linux with ATSC, DVB-C/C2, DVB-S/S2, DVB-T/T2, IPTV, SAT>IP and unix pipe input sources"; 3,598 stars, 1,004 forks, last push 2026-12-03; linuxserver/tvheadend 87,017,326 pulls (GitHub and Docker Hub APIs, 2026-12-05) — [tvheadend](https://github.com/tvheadend/tvheadend); [linuxserver/tvheadend](https://hub.docker.com/r/linuxserver/tvheadend)
- **m3u-editor** (m3ue/m3u-editor, formerly sparkison): self-hosted playlist and EPG manager; imports M3U and Xtream, maps XMLTV or Schedules Direct, outputs M3U, Xtream API or HDHomeRun; "stream proxy, failover, DVR and STRM sync"; 908 stars, 129 forks; Docker 928,944 pulls (APIs, 2026-12-05) — [m3u-editor](https://github.com/m3ue/m3u-editor); [Docker Hub](https://hub.docker.com/r/sparkison/m3u-editor)
- **tuliprox** (MIT, Rust): "Self-Hosted Media Gateway & Playlist Processor", supports M3U, Xtream, HDHomeRun, Plex, Emby, Jellyfin; 610 stars — [tuliprox](https://github.com/euzu/tuliprox)
- **telly** (IPTV proxy for Plex): 826 stars, **archived**, last push 2023-11-30 — [telly](https://github.com/tellytv/telly)
- **ErsatzTV** (turns a personal library into live channels; not an IPTV client): 3,056 stars, Zlib licence, repo now named ErsatzTV/legacy — [ErsatzTV](https://github.com/ErsatzTV/legacy)
- **iptv-org/iptv** (public channel list, not a player): 145,786 stars, 8,713 forks; **iptv-org/epg** 3,593 stars (GitHub API, 2026-12-05) — [iptv-org/iptv](https://github.com/iptv-org/iptv); [iptv-org/epg](https://github.com/iptv-org/epg)

**Stremio (only as used with IPTV add-ons)**

- Stremio has no native M3U/Xtream support; community add-ons add it: "M3U/EPG TV Addon" (self-hostable; M3U or Xtream credentials, EPG), "IPTV Catchup (M3U/EPG)", "IPTV Bridge", NexoTV (M3U, Xtream panel or iptv-org channels), YourIPTV (formerly Xtremio), and "StreamVault IPTV", whose listing says VLC is required for live TV — [stremio-addons.net M3U/EPG TV Addon](https://stremio-addons.net/addons/m3uepg-tv-addon); [IPTV Catchup](https://stremio-addons.net/addons/iptv-catchup-m3u-epg); [StreamVault IPTV](https://stremio-addons.net/addons/streamvault-iptv); [NexoTV](https://stremio-addons.net/addons/nexotv)
- Stremio/stremio-web: 15,736 stars, 1,878 forks, GPL-2.0; stremio-shell 946 stars (GitHub API). Flathub com.stremio.Stremio: 1,428,413 total installs, 39,650 last month (Flathub API, 2026-12-05) — [stremio-web](https://github.com/Stremio/stremio-web); [Flathub Stremio stats](https://flathub.org/api/v2/stats/com.stremio.Stremio)

### Inferences

- Cost ladder for "M3U in, DVR out" (lowest first): Jellyfin $0; Dispatcharr/Threadfin + any client $0; Emby $54/yr or $119 once; Plex $69.99/yr or $749.99 once plus a bridge; Channels about $80/yr. Plex's 2026 lifetime tripling makes it the most expensive by far and, per secondary coverage, is pushing users to Jellyfin and Emby.
- The media servers treat IPTV as a tuner: live channels and EPG-driven recording work, but Xtream-specific things (VOD catalogue, series, provider catch-up archives, account connection limits) are outside their model. Dispatcharr is the piece closing that gap by re-exporting an Xtream API with catch-up and VOD.
- A server recording or a second client is a second provider connection. Tools address this with failover and stats, not with a hard one-connection rule like Tuned's; a user with a one-connection subscription can easily exceed it through a Plex/Jellyfin DVR.
- Multiview in this group is essentially Channels (four-up on Apple TV 4K/iPad) and the newer desktop apps (ynoTV 2x2, M3UFY); Plex, Jellyfin and Emby multiview for IPTV was not found.
- Dispatcharr's growth (4,602 stars in under two years, daily pushes) against Threadfin's stall (no push since October 2025) and xTeVe's last release in 2021 marks a changing of the guard in middleware. Tuned already supports Plex/Jellyfin/Emby as sources; a Dispatcharr-fronted Xtream API would work with Tuned unchanged.

### Gaps

- Official current Channels DVR/Channels Plus price could not be read from getchannels.com (redirect/404); the $8/month, $80/year figure rests on a 2023 forum thread and AlternativeTo.
- Plex's own Live TV & DVR support article returned HTTP 403, so Plex's official statement on tuner/IPTV support and DVR features (commercial skip, time-shift) is not cited from a primary source.
- Whether Emby Live TV viewing (not just DVR) requires Premiere is stated by secondary sources only; Emby's feature matrix was not read.
- Jellyfin DVR specifics (series rules, padding, simultaneous stream limit on M3U tuners, catch-up) are not on the page read.
- Official user counts for Jellyfin, Emby and Channels: none found. Plex's 25 million figure is second-hand.
- TVHeadend's IPTV-specific feature details (automatic network import, timeshift, DVR profiles) were not sourced beyond the repo description.

## What features do the open-source projects have that the commercial mobile players lack (and vice versa)?

### Takeaway

Open-source desktop and self-hosted projects lead on power tools: playlist/EPG editing and re-export, self-hosting and proxying, stream health scanning, DVR with Comskip, multi-user access control, plugin systems and Stremio/Jellyfin integration, all with no fee. They lag on polished 10-foot TV apps, store distribution on smart TVs, cross-device account sync without self-hosting, and sustained maintenance. Comparison with specific commercial mobile apps is limited here because those apps were out of this researcher's scope.

### Cited Findings

- Playlist and EPG editing with export: ynoTV has a Playlist Editor, EPG Editor (change tvg-id, logos, auto-match), logo editor and "Export Playlist to M3U" — [ynoTV README](https://github.com/tbeezy/ynotv)
- Re-serving a curated lineup to other apps: Dispatcharr outputs M3U, XMLTV, Xtream Codes API and HDHomeRun, with per-user permissions and network-based access restrictions — [Dispatcharr README](https://github.com/Dispatcharr/Dispatcharr)
- Server-side DVR with commercial stripping: Dispatcharr "optionally strip commercials with Comskip. Watch recordings while they're still in progress" — [Dispatcharr README](https://github.com/Dispatcharr/Dispatcharr)
- Stream health tooling: ynoTV "Bulk stream health checks (alive/dead/geoblocked/DRM), auto-fill resolution/FPS/bitrate badges, one-click disable of dead channels"; a separate Tauri desktop app, IPTVChecker, exists only to validate playlists (148 stars, MIT) — [ynoTV README](https://github.com/tbeezy/ynotv); [IPTVChecker](https://github.com/kristofferR/IPTVChecker)
- Central VPN routing and transcoding for all clients: Dispatcharr can run behind a VPN container (Gluetun) and transcode with FFmpeg output profiles — [Dispatcharr README](https://github.com/Dispatcharr/Dispatcharr)
- Re-streaming to friends: Fred TV lists "Re-stream channels to friends or other devices (phone, tv)" and shareable custom channels — [Fred TV README](https://github.com/Fredolx/open-tv)
- Ecosystem integrations: ynoTV integrates Stremio add-ons, Nuvio two-way sync, Jellyfin, Simkl, Trakt, Discord presence and OpenSubtitles — [ynoTV README](https://github.com/tbeezy/ynotv)
- Bring-your-own keys: IPTVnator's TMDB enrichment is opt-in and "requires your own TMDB API key" — [IPTVnator features](https://github.com/4gray/iptvnator/blob/master/docs/features.md)
- Community content discovery: Megacubo's "Community mode" shares public lists among users; Hypnotix ships a default free legal provider (Free-TV) — [Megacubo README](https://github.com/EdenwareApps/Megacubo); [Hypnotix README](https://github.com/linuxmint/hypnotix)
- Where open source is weak on TV: IPTVnator's webOS/Tizen client is "experimental" and installed in Developer Mode (not from the TV's store), its Fire TV/Android TV shell is an experimental pre-release APK, and "Favorites, history and resume positions currently stay on the TV" — [IPTVnator README](https://github.com/4gray/iptvnator)
- Where open source is weak on sync: IPTVnator's cross-client sharing of sources, favourites and progress needs the user's own self-hosted backend — [IPTVnator README](https://github.com/4gray/iptvnator)
- Where open source is weak on sustainability: Fred TV's developer says he is "in dire need of support to continue developing this project"; the original Yuki-IPTV no longer exists; M3UAndroid and telly are archived — [Fred TV README](https://github.com/Fredolx/open-tv); [christheradioguy/yuki-iptv](https://github.com/christheradioguy/yuki-iptv); [M3UAndroid](https://github.com/oxyroid/M3UAndroid); [telly](https://github.com/tellytv/telly)
- Paywalled features inside open-source apps exist too: Megacubo puts recording, downloads, scheduled recordings and casting behind a one-time Premium licence — [megacubo.tv](https://megacubo.tv/)
- Open-source Android TV players now advertise features once exclusive to paid apps: IPVIO-Stream lists "Skip intro, cast pages, IMDb"; OwnTV lists Xtream, M3U and Stalker with EPG on ExoPlayer + mpv — [IPVIO-Stream](https://github.com/Emrodev/IPVIO-Stream); [OwnTV](https://github.com/ahXN00/OwnTV)

### Inferences

- Things open source has that Tuned does not appear to (per Tuned's own feature table in AGENTS.md): playlist/EPG editor with M3U export, multiview (ruled out by Tuned on purpose as a second stream), Stremio add-on integration, Discord presence, server-side Comskip, re-serving a lineup as Xtream/HDHomeRun. Things Tuned has that most open-source desktop players lack: store-distributed native TV apps on three TV platforms, account-backed sync with no self-hosting, profiles/kids/PINs, an enforced single provider connection, live-event auto-tune, and 11 translations with accessibility work.
- The open-source segment's price is zero, so Tuned's Premium has to be justified by convenience (hosted sync, TV apps, no setup) and safety (one connection), not by raw features; ynoTV shows the features themselves are commoditizing.
- "Vibecoded" open-source Android TV players (IPVIO-Stream explicitly) indicate that AI-assisted development is lowering the cost of entry; expect more free TiviMate-style clones in 2027.

### Gaps

- A direct feature matrix against commercial mobile players (TiviMate, Smarters and others) was out of scope; the "vice versa" side leans on Tuned's documented feature set and general knowledge, not on sourced competitor data from this note.
- No user-sentiment data (Reddit/HN threads) was retrieved on why people choose open-source players over paid ones.

## Concrete user-base numbers with sources: GitHub stars, Microsoft Store ratings/counts, download totals, official user claims

### Takeaway

VLC (7.23 billion counted downloads) and the media servers (Plex about 25 million users, second-hand; Jellyfin 60k stars and about 655 million Docker pulls across two images) dwarf every dedicated IPTV player; among dedicated open-source IPTV players IPTVnator leads (7,940 stars, 2.34M release downloads), followed by Dispatcharr (4,602 stars) and Fred TV (4,209 stars, 165k Flathub installs). All figures below were read on 2026-12-05 unless dated otherwise.

### Cited Findings

**GitHub stars / forks (GitHub API, 2026-12-05)**

| Project                                    | Stars   | Forks | Licence            | Last push  | Source                                                                   |
| ------------------------------------------ | ------- | ----- | ------------------ | ---------- | ------------------------------------------------------------------------ |
| iptv-org/iptv (channel list, not a player) | 145,786 | 8,713 | Unlicense          | 2026-12-05 | [repo](https://github.com/iptv-org/iptv)                                 |
| jellyfin/jellyfin                          | 60,087  | 5,947 | GPL-2.0            | 2026-12-04 | [repo](https://github.com/jellyfin/jellyfin)                             |
| mpv-player/mpv                             | 38,444  | 3,715 | GPL/LGPL           | 2026-12-04 | [repo](https://github.com/mpv-player/mpv)                                |
| xbmc/xbmc (Kodi)                           | 21,589  | 6,719 | GPL-2.0            | 2026-12-05 | [repo](https://github.com/xbmc/xbmc)                                     |
| videolan/vlc (mirror)                      | 20,706  | 6,492 | GPL-2.0            | 2026-12-05 | [repo](https://github.com/videolan/vlc)                                  |
| Stremio/stremio-web                        | 15,736  | 1,878 | GPL-2.0            | 2026-12-05 | [repo](https://github.com/Stremio/stremio-web)                           |
| 4gray/iptvnator                            | 7,940   | 1,110 | MIT                | 2026-12-05 | [repo](https://github.com/4gray/iptvnator)                               |
| jellyfin/jellyfin-desktop                  | 6,129   | 610   | GPL-2.0            | 2026-12-05 | [repo](https://github.com/jellyfin/jellyfin-desktop)                     |
| MediaBrowser/Emby (stale public repo)      | 5,042   | 853   | GPL-2.0            | 2024-03-27 | [repo](https://github.com/MediaBrowser/Emby)                             |
| Dispatcharr/Dispatcharr                    | 4,602   | 373   | AGPL-3.0           | 2026-12-05 | [repo](https://github.com/Dispatcharr/Dispatcharr)                       |
| Fredolx/open-tv (Fred TV)                  | 4,209   | 264   | GPL-2.0            | 2026-06-14 | [repo](https://github.com/Fredolx/open-tv)                               |
| tvheadend/tvheadend                        | 3,598   | 1,004 | GPL-3.0            | 2026-12-03 | [repo](https://github.com/tvheadend/tvheadend)                           |
| GhostenEditor/Ghosten-Player               | 3,497   | 221   | AGPL-3.0           | 2026-12-04 | [repo](https://github.com/GhostenEditor/Ghosten-Player)                  |
| ErsatzTV                                   | 3,056   | 226   | Zlib               | 2026-12-05 | [repo](https://github.com/ErsatzTV/legacy)                               |
| xteve-project/xTeVe                        | 2,278   | 249   | MIT                | 2026-08-24 | [repo](https://github.com/xteve-project/xTeVe)                           |
| linuxmint/hypnotix                         | 1,789   | 249   | GPLv3 (per README) | 2026-11-24 | [repo](https://github.com/linuxmint/hypnotix)                            |
| Threadfin/Threadfin                        | 1,786   | 137   | MIT                | 2025-10-03 | [repo](https://github.com/Threadfin/Threadfin)                           |
| technomancer702/nodecast-tv                | 1,613   | 260   | GPL-3.0            | 2026-11-08 | [repo](https://github.com/technomancer702/nodecast-tv)                   |
| kodi-pvr/pvr.iptvsimple                    | 958     | 402   | GPL-2.0            | 2026-11-30 | [repo](https://github.com/kodi-pvr/pvr.iptvsimple)                       |
| m3ue/m3u-editor                            | 908     | 129   | custom             | 2026-12-04 | [repo](https://github.com/m3ue/m3u-editor)                               |
| EdenwareApps/Megacubo                      | 635     | 93    | GPL-3.0            | 2026-12-02 | [repo](https://github.com/EdenwareApps/Megacubo)                         |
| euzu/tuliprox                              | 610     | 67    | MIT                | 2026-12-05 | [repo](https://github.com/euzu/tuliprox)                                 |
| jvdillon/netv                              | 521     | 47    | Apache-2.0         | 2026-12-05 | [repo](https://github.com/jvdillon/netv)                                 |
| tbeezy/ynotv                               | 479     | 44    | AGPL-3.0           | 2026-10-08 | [repo](https://github.com/tbeezy/ynotv)                                  |
| lKinderBueno/Streamity web player          | 379     | 167   | none               | 2026-01-18 | [repo](https://github.com/lKinderBueno/Streamity-Xtream-IPTV-Web-player) |
| infinitel8p/Extreme-InfiniTV               | 228     | 34    | GPL-3.0            | 2026-12-01 | [repo](https://github.com/infinitel8p/Extreme-InfiniTV)                  |

**GitHub release-asset download totals (summed over all releases, GitHub API, 2026-12-05)**

- IPTVnator 2,341,587 — [releases](https://github.com/4gray/iptvnator/releases)
- Extreme-InfiniTV 649,469 — [releases](https://github.com/infinitel8p/Extreme-InfiniTV/releases)
- Megacubo 357,784 — [releases](https://github.com/EdenwareApps/Megacubo/releases)
- ynoTV 302,643 — [releases](https://github.com/tbeezy/ynotv/releases)
- Threadfin 229,353 — [releases](https://github.com/Threadfin/Threadfin/releases)
- Fred TV 123,731 — [releases](https://github.com/Fredolx/open-tv/releases)
- Megacubo's latest release (v17.8.1, three days old at read time): Android APK 114 downloads, Windows x64 54, Linux x64 tarball 30 — [Megacubo latest release](https://github.com/EdenwareApps/Megacubo/releases/latest)

**Official / first-party download and user claims**

- VLC: 7,229,896,333 total downloads (generated 12 Nov 2026) — [VideoLAN stats](https://www.videolan.org/vlc/stats/downloads.html)
- Plex: about 25 million users worldwide (September 2025, TechCrunch as cited by a stats roundup; second-hand) — [expandedramblings](https://expandedramblings.com/index.php/plex-statistics-facts/)

**Microsoft Store (US market, Microsoft Store API, 2026-12-05)**

- MyIPTV Player: 3.4 from 356 ratings — [listing](https://apps.microsoft.com/detail/9pjj2nmbf0tr)
- VLC: 4.7 from 4,017 ratings; VLC UWP: 4.1 from 3,407 ratings — [VLC](https://apps.microsoft.com/detail/XPDM1ZW6815MQM); [VLC UWP](https://apps.microsoft.com/detail/9NBLGGH4VVNH)
- Kodi: 4.4 (count not returned) — [Kodi listing](https://apps.microsoft.com/detail/9NBLGGH4T892)

**Flathub installs (Flathub API, 2026-12-05; total / last month)**

- VLC 6,333,313 / 97,731 — [stats](https://flathub.org/api/v2/stats/org.videolan.VLC)
- Stremio 1,428,413 / 39,650 — [stats](https://flathub.org/api/v2/stats/com.stremio.Stremio)
- Kodi 1,086,588 / 17,501 — [stats](https://flathub.org/api/v2/stats/tv.kodi.Kodi)
- Jellyfin Desktop 766,240 total — [stats](https://flathub.org/api/v2/stats/org.jellyfin.JellyfinDesktop)
- Plex Desktop 561,032 / 8,275 — [stats](https://flathub.org/api/v2/stats/tv.plex.PlexDesktop)
- Fred TV 165,286 / 5,620 — [stats](https://flathub.org/api/v2/stats/dev.fredol.open-tv)

**Docker Hub pulls (Docker Hub API, 2026-12-05)**

- plexinc/pms-docker 931,691,817; linuxserver/plex 914,731,177 — [pms-docker](https://hub.docker.com/r/plexinc/pms-docker); [linuxserver/plex](https://hub.docker.com/r/linuxserver/plex)
- jellyfin/jellyfin 483,873,829; linuxserver/jellyfin 171,420,789 — [jellyfin](https://hub.docker.com/r/jellyfin/jellyfin); [linuxserver/jellyfin](https://hub.docker.com/r/linuxserver/jellyfin)
- emby/embyserver 267,208,038 — [embyserver](https://hub.docker.com/r/emby/embyserver)
- linuxserver/tvheadend 87,017,326 — [tvheadend](https://hub.docker.com/r/linuxserver/tvheadend)
- alturismo/xteve 10,283,952 — [xteve](https://hub.docker.com/r/alturismo/xteve)
- fancybits/channels-dvr 3,810,750 — [channels-dvr](https://hub.docker.com/r/fancybits/channels-dvr)
- fyb3roptik/threadfin 2,814,056 — [threadfin](https://hub.docker.com/r/fyb3roptik/threadfin)
- sparkison/m3u-editor 928,944 — [m3u-editor](https://hub.docker.com/r/sparkison/m3u-editor)
- dispatcharr/dispatcharr 463,397 (main image is on ghcr.io) — [dispatcharr](https://hub.docker.com/r/dispatcharr/dispatcharr)
- 4gray/iptvnator 349,276 — [iptvnator](https://hub.docker.com/r/4gray/iptvnator)

### Inferences

- Docker pulls count automated re-pulls (Watchtower, CI) and so measure deployment churn, not users; they are useful only for relative scale (Plex and Jellyfin in the hundreds of millions, IPTV middleware in the low millions or less).
- By any measure the dedicated IPTV player niche is small next to general media software: IPTVnator's 2.34M lifetime asset downloads against VLC's 7.23B. The addressable desktop IPTV audience for a paid product is likely in the low millions worldwide at most.
- ynoTV reaching about 300k asset downloads within ten months of its first commit (with only 479 stars) suggests strong Windows demand for a feature-rich free IPTV client, though updater downloads inflate this.

### Gaps

- Kodi: no official user or MAU figure found; the "62 million monthly users" claim is from an unreliable blog (**unverified**).
- Microsoft Store rating counts for apps other than MyIPTV Player and VLC were not returned by the search endpoint; Store install counts are not public.
- Snap install counts are not public; only the IPTVnator Snap's existence and version were confirmed.
- Hypnotix and Megacubo are not on Flathub under a searchable ID (Megacubo ships its own .flatpak file), so no Flathub numbers exist for them.
- Yuki-IPTV star counts for the original repo are unavailable because the repo no longer exists.
- No official user counts found for Jellyfin, Emby, Channels DVR, Stremio, Megacubo or any hosted web player.
- AlternativeTo and Product Hunt rankings, Hacker News discussions and Similarweb estimates were not collected.
