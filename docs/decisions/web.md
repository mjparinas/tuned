# Web player

Melvin, 2026-11-19: "is it possible to stream through a web ui, that could be a feature that is unlocked with pro", and the hard rule: **"i dont want any relaying"**. The plan is `tuned/tuned-web-player-plan.md` in the project files. He approved it the same day ("ok lets do it", then "try phase 0, put it behind a feature flag", yes to decisions 2 to 6).

## Status: built (browser player, and Tuned Helper for Mac)

Melvin ran the provider check on his own provider the evening of 2026-11-19: "provider blocks web players" (no CORS). Phase 0 was the go or no-go. On 2026-11-22 he asked to build web playback at `/watch` anyway: the page plays in the browser when the provider (or the browser's own `<video>`) allows it, uses the app's channel copy for the list so CORS isn't needed to browse, and falls back to Open in VLC when the stream won't play. The helper on the person's own computer that relays only when needed, deferred then ("i don't want to support relaying right now"), was approved for Mac on 2026-12-06: see [Tuned Helper for Mac](#built-tuned-helper-for-mac-melvin-2026-12-06).

## What was decided

- **No relaying, ever.** Streams, playlists and guides go straight from the provider to the browser. Tuned's server only signs people in, checks Premium and hands over the account's backup (and, since 2026-11-21, fetches channel logo pictures for the guide page, never anything else: see [Logos](#logos-melvin-2026-11-21)). Never propose a stream relay or proxy through our servers. Melvin clarified the same day: "no relaying through tuned servers". A helper on the person's own computer that relays only when needed (as Stremio's local streaming server does at `127.0.0.1:11470`) fits that rule; it was deferred on 2026-11-19 and built for Mac on 2026-12-06 ([Tuned Helper for Mac](#built-tuned-helper-for-mac-melvin-2026-12-06)). Tuned's server still never fetches, proxies or sees a stream, playlist or guide.
- **What that means.** A browser on an https page blocks `http://` streams unless the person allows insecure content for the site (Chrome, Edge, Firefox; Safari has no such setting), and it can only read a provider that answers with CORS. Providers without CORS, MAC portals (a page can't set `Cookie` or `User-Agent`) and a custom User-Agent can't work on the web by themselves. The page says so plainly and points to the app, and on a Mac to Tuned Helper, which plays providers without CORS, http streams and per-channel User-Agents (MAC portals come later).
- **Seats:** the web player doesn't take one of the 3 device seats, but only one browser per account plays at a time (a short lease; a second browser takes over and the first stops).
- **Who gets it:** Premium bought in Play or on the website. The `github` build's everything-unlocked app doesn't count, since the server has no purchase on record.
- **The provider check is free and needs no account,** so nobody pays for something their provider blocks.
- **v1 only read the backup.** Progress changed on the web stays in that browser; writing it back to the account comes later. Favourites starred on Watch or Channels and guide go into the account backup (2026-12-05, below).
- **Later:** a phone pauses its downloads while the same account watches on the web, so the one-connection rule holds across devices.
- **One stream at a time** in the page: the old loader is destroyed before the next opens, nothing prefetches, one tab plays.
- Code for the player lives under `devices/public/watch/` (and reuses the check's vendored hls.js / mpegts.js). Sharing with a parked Samsung TV plan via KMP `:core` is not built.

## Built: the web player at `/watch` (Melvin, 2026-11-22)

`/watch` on the website (`devices/public/watch/`), behind the admin flag **`web_player`** (off by default; preview deployments and localhost always). Premium only (bought in Play or on the website; the github build's unlocked app doesn't count). Sign-in comes back with `?then=watch`.

- **Channels** come from the app's copy in the account (same as Channels and guide), with the playlist login from `GET /api/account/check` filled into stream links. No list is fetched from the provider on this page, so providers that block CORS still show channels when the app has backed them up.
- **Play** is one stream at a time (`public/watch/player.mjs`, tested): https twin first when the link is http, then the browser's own player, then hls.js or mpegts.js. The old loader is destroyed before the next opens. Nothing prefetches. Failures say so and offer Open in VLC (and a link to the full guide).
- **One browser per account:** `GET`/`POST`/`DELETE /api/account/watch` (`api/account/watch.mjs`, lease rules in `lib/watch-lease.mjs`, tested) holds a short Redis lease (45 s, heartbeat every 15 s). A second browser takes over; the first stops on its next heartbeat. Does not take a device seat.
- **On the account pages:** "Watch" in the side menu while the flag is on (`flagOn` in `public/account/nav.js`).
- **Loading skeleton** (Melvin, 2026-12-02: "can you add a loading skeleton here" on `/watch?playlist=…`): the page opens in the signed-in account shape with nav and player/list bones (`is-loading`, `finishLoading` in `nav.js`); once Premium is known, stage and channel-list bones stay up while that playlist's app copy loads (`watch-channels-loading` in `watch.css` / `watch.js`). Reduced motion keeps the bones still.

### Logos, favourites and keyboard shortcuts on Watch and Channels (2026-12-05)

Both pages draw a channel the same way from one module, `public/account/channels/channel-ui.mjs` (styles in `channel-ui.css`, pure parts tested in `devices/lib/channel-ui.test.mjs`), so they can't drift apart.

- **Logos on Watch:** each row shows the channel's logo over its initial, as Channels and guide does, with http logos through `/api/account/logo` (see [Logos](#logos-melvin-2026-11-21)). Watch also shows the account's renamed channels and changed logos.
- **Favourites on both pages:** a star on every row and a **Favourites** toggle beside search (on Channels it's kept with that playlist's other filters in the browser; on Watch it's kept in the browser too). A star switches at once and saves with the same `favourite` op as a channel's details (`POST /api/account/library`), so it goes into the account backup and syncs to the app; if saving fails it switches back and says why. Ids stay whole strings (`parseWholeIds`, AGENTS.md). A channel from an app too old to send its id has no star, and the toggle hides when none has one. Watch has a Profile picker when the account has more than one profile, as Channels does.
- **Keyboard shortcuts:** `/` search, ↑ ↓ move through the channels (more rows draw as the focus reaches the end), Enter opens (Channels) or plays (Watch), F favourites the channel in focus (on Watch, the one playing when no row has focus), Esc clears the search (a details dialog closes itself). Watch adds Space pause or play, M mute, K or Page Up next channel and J or Page Down previous, wrapping round the list as filtered; a channel change goes through the same play path, so the old stream still closes before the next opens and the one-browser lease is unchanged. ? (or the Keyboard shortcuts button under the list) opens a styled `<dialog>` listing them. No shortcut fires while typing in a field, a dropdown, a radio or the video's own controls, except Esc and ↓ in the search, and none with Ctrl, Alt or ⌘.

## Built: Tuned Helper for Mac (Melvin, 2026-12-06)

The plan (lift the 2026-11-19 deferral for a Mac-only helper on the person's own computer) went to Melvin with eight questions. He answered: lift it ("Yes"), the Apple Developer account is in place ("That's done"), the download is free and only does anything through `/watch` ("Okay"), Safari through a certificate made on the Mac ("Local cert"), MAC portals later through the helper ("Ok"), no transcoding for now ("Later"), the defaults below ("Ok"), and Windows and Linux later ("Ok").

**What it is.** Tuned Helper (`desktop/mac/`, a Swift package: `HelperCore` holds the rules and the relay, `TunedHelper` the menu-bar app, macOS 13 or later) is a menu-bar app with no Dock icon or window. It listens on `127.0.0.1` only, never `0.0.0.0`, on one of three fixed port pairs (47821/47822, then 47831/47832, then 47841/47842): https on the first port, plain http on the second. Its menu has a status line ("Relaying one stream, 4.1 Mbit/s"), Stop stream, Open at login (on by default), Let Safari use Tuned Helper (while the certificate isn't trusted), Advanced (Allow providers on my home network, off; Allow Tuned preview sites, off; Copy log), About and Quit, in English and the app's 11 languages ("Tuned" never translated).

**Tuned's server is still never in the path.** The page already gets the playlist's login from `/api/account/check` and the channels from the app's copy. When the person plays through the helper, the page hands the channel's link to the helper on `127.0.0.1`, the helper fetches the stream from the provider, and the browser plays from the helper. Nothing about streams, playlists, guides or logins goes to tunedplayer.com.

**The relay is the stream only.** `/watch` never fetches lists, so the helper forwards nothing else: no playlist, guide or Xtream API call.

- **Opening:** `POST /open` with the link. The helper answers with a random 128-bit session id and a path such as `/p/<id>/stream.m3u8`. A Kodi `|User-Agent=…&Referer=…` suffix on the link (core `StreamLink`) becomes those two headers to the provider, and nothing else is passed on.
- **HLS:** every address in a playlist (variants, segments, keys, maps, renditions) is rewritten to `/p/<id>/r/<n>`. The provider's addresses stay in the helper's memory, so the login in them never reaches a media request in the browser.
- **One stream connection, ever:**
  - The helper holds one session.
  - A new one hangs up the old provider connection and waits for it to close (at most three seconds) before dialling.
  - The session's provider requests run one at a time.
  - Nothing prefetches.
  - Closing the player closes the provider connection: the page sends `DELETE` on Stop, on a channel change, when the one-browser lease is lost and when the page goes away; the helper hangs up the moment the browser drops a stream; a session nobody asks for in 20 seconds closes.
  - Tested against a stand-in provider that counts its connections (`RelayTests`).
- **No transcoding (Melvin: "Later"):** a sound or picture the browser can't decode still fails, and the page says so.

**Not an open proxy.**

- It only answers this Mac: the listener is bound to loopback, and the far end is checked again.
- The Host header must be `127.0.0.1:<port>` or `localhost:<port>`, so a DNS-rebinding page can't reach it.
- Opening a session needs an allowed Origin: `https://www.tunedplayer.com`, `https://tunedplayer.com` and `https://tuned.mjparinas.workers.dev`. Staging and preview Workers (`tuned-staging.mjparinas.workers.dev` and versioned `*.tuned.mjparinas.workers.dev` / `*.tuned-staging.mjparinas.workers.dev`) only count with the Allow Tuned preview sites switch, never any other `*.workers.dev`.
- Provider addresses must be public: this Mac, link-local and multicast are always refused, and the home network only with its switch. This is checked before the first request and at each of up to three redirects, as the logo relay does.
- Only media and HLS playlists come back. HTML, JSON, XML, scripts and other text are refused, so it can't be used to read pages on the person's network.

**Logins stay out of logs.**

- The provider's address lives in memory only.
- The log (300 lines in memory, Copy log in the menu) holds session ids, statuses and the provider's scheme, host and port, never a path or query (`Redact.describe`, tested).
- No crash-reporting service, no telemetry, no account in the helper, and it never contacts tunedplayer.com.
- It doesn't check for updates either: the plan named Sparkle, but `/watch` already knows the newest version (`HELPER_LATEST`) and says "A newer Tuned Helper is available" with the download link. So the helper's only network traffic is the provider the person already uses.

**Browsers on a Mac.**

- **Chrome and Firefox** treat `http://127.0.0.1` as secure, so the http port works from the https page. Chrome asks once, per site, before a public page may reach this computer, so the page asks for the helper only after a direct play fails or once the person has chosen to use it, never on page load, and says just before that the browser may ask.
- **Safari** may block http loopback as insecure content, so the helper also serves https with its own certificate (Melvin: "Local cert"). The certificate (`LocalCertificate`):
  - is made on the Mac at first run, for `127.0.0.1` and `localhost` only;
  - is a leaf, not a certificate authority, so it can't vouch for any other site;
  - lasts 800 days, under Apple's 825, and is remade 30 days before it expires;
  - keeps its key in the login keychain;
  - is trusted for TLS in the person's own trust settings. The first launch asks once ("Let Safari use Tuned Helper?"), and macOS asks for their password. If they decline, the menu item stays, and Chrome and Firefox still work over http.
- **The page** tries https then http on each port pair, always `127.0.0.1`, never `localhost`. The `/watch` CSP names `https://127.0.0.1:*` and `http://127.0.0.1:*` in `connect-src` and `media-src`.
- **Untested on real browsers:** current Safari's behaviour with http loopback, whether Chrome's prompt also covers `<video>` loads, and Firefox's trust of the macOS keychain for the https port. The manual check below covers them.

**On `/watch`** (`public/watch/helper.mjs`, tested in `devices/lib/watch-helper.test.mjs`). Only on a Mac, and only while the admin flag **`web_helper`** is on (off by default; previews and localhost always):

- **When a direct play fails:** the page says "Your provider blocks web players. Tuned Helper for Mac can play it from your own computer", with Play with Tuned Helper and Get Tuned Helper for Mac beside Open in VLC.
- **After Play with Tuned Helper**, which is remembered in that browser:
  - a failed direct play goes to the helper on its own;
  - a playlist whose direct play failed goes to the helper first next time, so a person doesn't wait out four 12-second direct tries per channel;
  - Stop using Tuned Helper forgets both.
- **When the helper isn't running:** "Tuned Helper isn't running. Open it from Applications, then try again", with Try again and the download.
- **Order of tries through the helper:** HLS through the browser's own player where it plays HLS (Safari), then hls.js; MPEG-TS through mpegts.js; films through the browser's own player.
- **When Helper hands the stream over and the browser still can't play it** (Melvin, 2026-12-07: "That channel didn't play through Tuned Helper either. The browser may not support its sound or picture. Open it in VLC."): the page says exactly that, skips another direct try (same codecs), makes **Open in VLC** the primary button and focuses it, and a click copies the link and opens VLC the same way Channels and guide does (`public/watch/vlc-fallback.mjs`, tested). Blaming "Helper isn't running" is wrong here — the helper did its job; the browser's codecs didn't.

**Beside what's built.**

- **Premium and `web_player`:** the gate stays on `/watch`. The helper checks nothing, since it has no account, and the free `.dmg` does nothing without the page.
- **One-browser lease:** unchanged, and losing it closes the helper's stream too.
- **Open in VLC:** the last fallback on every play failure (helper missing, helper open fail, codec fail, or no helper on this device), promoted and focused so it isn't a quiet secondary control.
- **The app's copy:** still the only list `/watch` uses, and the app doesn't change.
- **What stays on the phone or in the app:** recording, downloads, casting, catch-up and the app's own User-Agent setting (not in the synced settings).

**Shipping.**

- **The download:** a Developer ID-signed, notarized `TunedHelper.dmg`, published by hand from the Tuned Helper release workflow (`.github/workflows/mac-helper-release.yml`) as the GitHub release `helper-v<desktop/mac/VERSION>`. It's never marked latest.
- **Secrets it needs:** `MAC_DEVELOPER_ID_P12_B64` (the Developer ID Application certificate and key, base64), `MAC_DEVELOPER_ID_P12_PASSWORD`, `APPLE_ID`, `APPLE_TEAM_ID` and `APPLE_APP_PASSWORD` (an app-specific password for notarization). Without them the workflow builds the unsigned `.dmg` as an artifact and publishes nothing, since Gatekeeper blocks an unsigned download.
- **Versions:** `HELPER_LATEST` in `helper.mjs` must equal `desktop/mac/VERSION` (a website test checks it), and a release raises both.
- **CI:** a `mac` job on a macOS runner (`swift test`, then the unsigned `.dmg` from `desktop/mac/scripts/package.sh`) runs only when `desktop/mac/` changes (`scripts/ci-changes.mjs`).
- **Turning it on:** turn on `web_helper` after the first release is published and the manual check passes. The Premium email and the blog post come with that switch, not before.

**Manual check on a Mac before `web_helper` goes on:**

- Chrome, Safari and Firefox on the production site;
- a provider without CORS, an http-only provider, and a channel whose link names a User-Agent;
- a channel change: the provider never sees two connections;
- closing the tab: the provider connection closes;
- sleep and wake;
- quitting the helper mid-stream: the page says so and offers Try again.

**Later:**

- MAC portals through the helper (Melvin: "Ok", see [scope](scope.md#decided-being-built));
- transcoding (Melvin: "Later");
- Windows and Linux (Melvin: "Ok", later and not planned).

## Built: the provider check (Phase 0)

`/check` on the website (`devices/public/check/`), behind the admin flag **`web_player`** (off by default; [admin](admin.md)). Preview deployments and localhost always show it, so it can be tried before a release.

- The person types an Xtream login or an M3U link. Switching to Playlist link fills in the login's M3U link (`get.php`, as the app builds it), and a pasted `get.php` link fills empty Xtream fields the other way (Melvin, 2026-11-19). The page tries the https twin of the address first (the provider's `https_port` when it names one), then the address itself, and tells "the browser blocked http", "no CORS" and "no answer" apart with a second, opaque request. Then it reads the first group of channels and films.
- **Try one channel and one film:** `.m3u8` through hls.js, `.ts` through mpegts.js, a film through the browser's own player, each closed before the next. It names the codecs, warns when the sound is one the browser can't play, and times the first picture.
- One answer in plain words (`verdict.mjs`, tested in `devices/lib/check.test.mjs`): works, works after one setting (with how to allow insecure content), not in Safari, the provider doesn't allow web players, this browser can't play the format, MAC portals need the app, wrong login, or no answer.
- **Private:** everything runs in the browser; the address and login are never sent to Tuned, never stored, and the shareable summary leaves out the address and password. The page has its own CSP: scripts only from our site (the two players are vendored in `check/vendor/`), connections and media to any host.

### Your saved playlists (Melvin, 2026-11-20)

"if you're logged in, /check should just let you choose the playlist to try", and "check should show up in the account page somewhere".

- **Signed in, `/check` opens on Your playlists:** the account's playlists from the backup (the same list as `/account/playlists`), one picked, and Check. MAC portals and files are listed but can't be picked (a browser can't use them). Typing an address stays, behind "Type an address instead". Signed out, the form shows with a Sign in link that comes back to `/check` (`/api/auth/google?then=check`).
- **Signed in, the account side menu stays** (Melvin, 2026-11-23: "when you're logged into your account should continue to show the account left side navigation"): `/check` uses the same account layout as `/watch` and Channels and guide (`main.wide.account`, `account.css`, `drawNav` with page `"check"`), so Overview, Devices, Premium and the rest stay on the left (chips on a phone). Signed out, the menu stays hidden and the page is a narrow column.
- **The login comes to the browser for Channels and guide, the check, and Watch:** `GET /api/account/check?id=<playlist id>` (`devices/api/account/check.mjs`, `checkLogin` in `lib/library.mjs`, tested) answers one Xtream login or M3U link (with its guide links), only to the person's own signed-in browser, only for a fetch from our own page (`Sec-Fetch-Site: same-origin`), at most 60 an hour. Always on so Channels and guide can fill VLC links even when `web_player` is off; `/check` and `/watch` stay behind that flag on their own pages. It is kept in memory; the browser talks to the provider and Tuned's server never contacts it. The Playlists page itself still never gets passwords or links.
- **On the account pages:** "Check my provider" in the side menu, and a Check button on each Xtream or link playlist on `/account/playlists` (it opens `/check?playlist=<id>` and starts the check). Both only while `web_player` is on (`flagOn` in `public/account/nav.js`).
- **Loading skeleton** (Melvin, 2026-12-02: "can you add a loading spinner here" on `/check`): the page opens in the signed-in account shape with nav and form bones (`is-loading`, `finishLoading` in `nav.js`) while the flag and library are asked, then swaps to Your playlists or the typed form. Signed out drops the optimistic menu. Reduced motion keeps the bones still.

### Try playing anyway (Melvin, 2026-11-20)

"a playlist might fail a check, can we try a webstream anyways?" After a check that couldn't read the lists (the provider doesn't allow web players, no answer, or http blocked), the answer offers **Try playing anyway**: a channel's number (for an Xtream login) or a stream link, played by the browser's own player first (a `<video>` needs no CORS, so it can sometimes play what the check couldn't read), then hls.js or mpegts.js. One stream at a time, each closed before the next, straight from the provider with no relay. It says plainly which ways failed and why, or, when one plays, "A channel plays, but the lists don't": the web player needs the lists, so the app is still the way to watch (`anywayTries` and `canTryAnyway` in `verdict.mjs`, tested).

## Built: the channel list

Melvin, 2026-11-20, after his provider failed the check: "or show me all the channels and have a link that allows me to open up vlc or some other player? include an epg. this should be on a different screen somewhere". So `/account/channels` (`devices/public/account/channels/`), in the account's side menu as **Channels and guide**. From 2026-11-22 it is **always on** for signed-in accounts (rename, lists and favourites for watch-first TV admin), not behind `web_player`. The provider check at `/check` stays behind that flag.

- **Pick a saved playlist** (`?playlist=<id>` opens one; the provider check links here). The browser gets that playlist's login from `/api/account/check`, the same endpoint the check uses, then reads the live channels (Xtream `get_live_categories` and `get_live_streams`, or the M3U link) and the guide (`xmltv.php`, the playlist's own guide link, or the M3U header's) **straight from the provider**, https twin first. The guide streams in as it downloads and keeps only the next 24 hours of the playlist's channels (`core.mjs` `GuideReader`, tested in `devices/lib/channels.test.mjs`), so a 100 MB guide never sits in memory.
- **Two views:** the guide and now and next, as in the app (see [The full guide](#the-full-guide-like-the-app-melvin-2026-11-21)).
- **Each channel opens in another player on the person's device,** which connects to the provider itself: Open in VLC (an intent for VLC on Android, VLC's x-callback link on iPhone and iPad, `vlc://` on a Mac), a one-channel `.m3u` file, and Copy link (a click itself copies the link; see below). The page never plays or fetches a stream and never prefetches, so the one-connection rule is the player's, as in the app. Links aren't shown on the page, since they carry the login.
- **The whole playlist** always gets Open in VLC, a playlist file for VLC (one entry, the provider's own playlist link, which VLC expands) and Copy playlist link. VLC isn't a web page, so this works **even for providers that block web pages**, like Melvin's.
- **When the provider blocks web pages** (no CORS, or http that the browser blocks), the page says which in plain words, how to allow insecure content where that's the cause, and points to the whole-playlist links and the app. No relay, as decided above.
- MAC portals and files on a device say they're app only. Nothing is cached in the browser yet (the login would be kept with it); the list loads fresh each time.

### The app's copy (Melvin, 2026-11-20)

Asked whether the app should share its channel list so the page works with providers that block web pages, Melvin chose **"Yes, the app shares its list"**.

- **The app** (`data/SharedChannels.kt`, the format in core `ChannelShare`, tested) sends the playlist in use's live channels (with each one's country and whether it's adult) and the next 24 hours of its guide (titles and the guide's genre, from an hour ago) to `PUT /api/account/channels`, gzipped, with the hourly backup run (`CloudSyncWorker`): when the channel list changed, and at least every 6 hours so the guide stays ahead. Every signed-in app does this, whatever the `web_player` flag (Melvin, 2026-11-20, on a card in "Fix TV stuck on getting channels ready": the copy also lets a new or reset device fill Live TV when the provider download fails). The guide is read 500 channels at a time and written straight into the gzipped copy; a copy over 4 MB is tried again with 12 hours of guide, then without its guide, and one still over is skipped and remembered for that channel fingerprint so later refreshes don't spam the log until the list changes. Older apps' rows (6 fields, 3 per programme) still read; the server takes rows of 6 fields or more. MAC portals and playlist files aren't shared (portals need a session VLC can't open; files never leave the device). Links carry `{login}`, `{user}` and `{pass}` in place of the login, so the list holds no password; the page fills them in from `/api/account/check` when that flag is on.
- **The server** (`api/account/channels.mjs`, `lib/channel-lists.mjs`, tested) takes uploads from any signed-in device, flag or not, and keeps the newest copy per playlist, the 10 newest playlists per account, in `channel_lists` (`schema.sql`; also made on first use). It checks the copy's shape and unpacks at most 64 MB. Reading is `GET ?playlist=<id>` for a signed-in device always, or the person's own signed-in browser from our page (always on with Channels and guide), sent gzipped as saved. Android unpacks a body that is still gzip by its magic bytes, as the TV apps already do (`TunedAccount`, 2026-12-22). Deleting the backup or the account deletes the copies too ([privacy](../privacy.md)). Each channel row may end with its stable app id so the page can rename it, change its logo and favourite it into the account backup ([accounts](accounts.md)); older apps still work without that trailing id.
- **The page** fetches the copy and the login together. Whenever there is a copy it opens at once with its guide ("From your Tuned app on Pixel 8, 2 hours ago"), with no request to the provider, and says so when the copy is over a day old (Melvin, 2026-11-21: "this information needs to be taken from the playlist backup on our server"). Only a playlist with no copy yet asks the provider. A file playlist now shows its channels too, from the copy.
- **No copy says so** (Melvin, 2026-11-21: "why doesn't this show my playlist ... if not, it should tell me in the UI"). A playlist with no copy in the account shows a card, "No channels backed up for this playlist yet", saying why (the app saves the playlist in use on each device when it backs up, about hourly) and what to do (open it in the latest Tuned and tap Settings › Playlists and account › Back up now), plus what happened when the page asked the provider instead. A copy with no channels, the hourly limit and our server failing each say their own thing (core `noCopyText`, tested).
- **The upload doesn't wait on the backup** (2026-11-21). It used to run only after the backup run succeeded, so a backup that kept failing (below, accounts) held the channel list back too and the page had nothing. Now the background run and Back up now send it whether or not the backup went through. A successful playlist refresh also sends it (`SyncWorker`, 2026-11-29), so a client that had channels but never shared yet uploads on the next refresh. On a first download after restore, the app prefers this copy before the playlist URL ([playlist](playlist.md#from-the-tuned-accounts-playlist-backup)).
- **VOD catalog** (Melvin, 2026-11-29; after every refresh 2026-12-08): the hourly backup run and every successful playlist refresh upload movies and show cards to `PUT /api/account/catalog` (`SharedCatalog`, `vod_lists`) for the website's cinema tabs and for app-only provider-fail / restore fill ([playlist](playlist.md)). The server stores the newest copy per playlist like `channel_lists` (`api/account/catalog.mjs`, `lib/catalog-lists.mjs`).

### Website cinema (Melvin, 2026-12-08)

Melvin, 2026-12-08: browse Movies and Shows on the website from the same backup the app uses for provider-fail fill, beside Live TV on **Channels and guide**, without playing video in the browser.

- **Tabs** on `/account/channels`: Live TV (unchanged guide and now and next), Movies, Shows and Search across live channels plus the VOD copy (`devices/public/account/channels/cinema.mjs`, `catalog.mjs`, tested in `devices/lib/catalog-ui.test.mjs`).
- **Data** comes from `GET /api/account/catalog` (whole copy or sharded `movies` / `shows` parts, gzipped like channels). The page fills film links from `/api/account/check` the same way live streams get `{login}`. Show rows may carry an `xtream-series:` stand-in from `CatalogShare`; when the provider allows CORS, the page reads `get_series_info` and lists seasons; otherwise it says to open the show in Tuned.
- **Filters and sort** match the app's Movies and Shows browse: category, search, Favourites (synced through the account backup like live stars), and playlist order, recently added, year, top rated and A to Z.
- **Details** use `POST /api/metadata/lookup` for TMDB poster, backdrop, overview and rating when the shared cache has them; ratings on the cards still come from the copy.
- **No stream in the page**: a film or episode opens VLC or copies the link (same `play` / `clickPlan` as live). Still no relay through Tuned's servers.
- **Empty states** mirror live channels (`noCatalogText`): no copy yet, empty playlist, hourly limit and server errors each say why and what to do (Back up now in Tuned).
- Still no relay: only the list goes through Tuned; every stream goes from the provider to VLC on the person's device.
- No setting in the app for now: every signed-in app shares the copy, and the website's Channels and guide page is always on. Add a setting ("Share the channel list with the website") if Melvin wants it either way.

## The full guide, like the app (Melvin, 2026-11-21)

Melvin, 2026-11-21: "i wanted a full website epg and list of all the channels with the filters etc, on the channels screen, which would basically be the epg clone of the app itself ... with logos and everything ... and when i click on a channel, that should open up in vlc automatically". So the page is the app's Live TV guide in a browser, read from the app's copy:

- **The guide** is a card that scrolls both ways: channels down the side (logo, number, name) stay put while time scrolls, the times stay on top, a line marks now, and Earlier, Now and Later move it by two hours. It covers from half an hour ago to the end of the copy's guide (a day). The page stays at the account's usual 1120 px (Melvin, 2026-12-02: account, playlists and channels were jumping width; keep one), and the guide scrolls sideways inside the card. **Now and next** is the other view, as the app's list.
- **A click opens VLC or copies the link** (Melvin, 2026-11-21: "click on a show or a channel on the website should either open the link up automatically in vlc if the browser supports it or copy the link to the clipboard so i can paste it into the player of my choice"). A channel's name, its row with no guide, or a programme on now or still to come (one that has ended is plain text) always copies the channel's link, and also opens VLC where it has a link of its own (Android, iPhone and iPad, Mac). Windows and Linux just copy. A line at the bottom of the screen says what happened every time: opening in VLC with the link copied too, the link copied with how to paste it, or, when the browser refuses to copy and VLC can't open, the one-channel playlist file downloaded instead. When VLC's link leaves the page in front for 3 seconds (VLC usually isn't installed) it says so and that the link is copied. Where VLC can open, **Clicking a channel** chooses between "Opens VLC, copies link" (the default) and "Copies link only", for people who use another player; it's kept in that browser. Details for a programme (with the playlist file and Copy link) are in Now and next. Wording in core `clickPlan` and `clickMessage`, tested.
- **Export as M3U** (Melvin, 2026-12-05): a card downloads the channels Tuned has for the playlist (renames and logos applied) as an `.m3u` in the browser only, with a warning that the file holds the login; Tuned never uploads it ([playlist](playlist.md#export-as-m3u-melvin-2026-12-05)). The older "Playlist file for VLC" under The whole playlist still wraps the provider's own playlist link.
- **The app's filters** (ported from core's `LiveTopic`, `ChannelQuality` and `ProgrammeGenre` into `core.mjs`, tested): search across channels and what's on, category, and Filters for type (sports, PPV, news, kids, movies, music, documentary), quality (4K, FHD, HD, SD), what's on now by its genre, country (from the copy's region), and has guide. Each shows only when the list has it. They stay chosen per playlist in that browser. Adult channels aren't shared, so they never show here.
- **Logos** load as in the app; see below.

### Logos (Melvin, 2026-11-21)

Most providers keep channel logos on http, which an https page can't show. Asked whether Tuned's server may fetch them for the page, Melvin chose **"Yes, relay logo pictures only"**. `GET /api/account/logo?u=<logo>` (`api/account/logo.mjs`, the rules in `lib/logo-relay.mjs`, tested) answers only a signed-in browser on our own page (same always-on gate as Channels and guide), at most 6,000 a person an hour. It fetches pictures only: PNG, JPEG, GIF, WebP, AVIF, ICO or BMP, never SVG (it can carry script), up to 1 MB, in 6 seconds. It refuses private, loopback and link-local addresses, checked again at each of up to three redirects, so it can't be turned on our own network. The browser keeps a logo a week and a missing one a day. https logos load straight from the provider. Streams, playlists and logins never go through it.
