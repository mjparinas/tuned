# Premium and store builds

Tuned is free with no ads, and a Premium unlock covers the power features. Melvin agreed the plan on 2026-11-17 ([plan](https://claude.ai/artifact/2WZsayqCX4acMnvmVmnBHX)): free plus Premium with no ads, the split below, the prices, an empty server field in store builds, and GitHub releases staying free with everything unlocked. Those releases ended on 2026-12-22; Android versions ship on Google Play only ([updates](updates.md)). On 2026-11-18 he decided no Fire TV (Amazon Appstore) for now ("not going to do fire tv for now"), and on 2026-11-27 reversed it ("can you start building the fire tv version of this"): the `amazon` build is for the Amazon Appstore, with Premium from the Tuned account rather than a store ([TV](tv.md#fire-tv)). Play is the only store that sells Premium in the app; the listing's support email is his own Gmail address. The privacy policy is at https://www.tunedplayer.com/privacy/ (`devices/public/privacy/`), which the listing links to.

## Three builds

- **`github`** is the old sideload flavour. CI still builds it, and copies already installed keep working, with Premium unlocked. New Android versions are not published for it (Melvin, 2026-12-22). It checks the Google Play listing and points people at Play ([updates](updates.md)).
- **`play`** is for Google Play (`release.yml` builds `bundlePlayRelease` for production, or internal when `bundle_only`). Play updates the app. Neither build fills in a server (Melvin, 2026-11-19), so the two forms are the same. Android updates go to Play only (Melvin, 2026-12-22).
- **`amazon`** is for the Amazon Appstore on Fire TV ([TV](tv.md#fire-tv)): like `play` it has no updater or `REQUEST_INSTALL_PACKAGES`, and it has no Play Billing or Play updates, since Fire TV has no Google Play. It sells nothing; Premium comes from the Tuned account.
- All three share the application id `com.tunedplayer.app` and the upload key, so one can replace another.
- **Release › Run workflow › Signed store bundle only** builds the signed `play` bundle as the `tuned-release-aab` artifact and uploads it to Play internal, without a production release. Play only lets you create in-app products once it has seen a build with Play Billing, and the first upload is by hand (2026-11-18).
- `BuildConfig.STORE`, `PREMIUM_ALWAYS` and `DEVICES_URL` are the only differences in code; anything new that differs gets its own `BuildConfig` field in `app/build.gradle.kts`.

## Store policy

Play's rules cover "any content your app displays or links to", and pay-TV companies file takedowns against players that ship no content. So a store build looks like a pure player:

- No provider is filled in or named anywhere. That is why the server field is empty in `play`.
- The listing, screenshots and feature graphic name no channel, network, provider, league, team, fight or film. Screenshots come from a made-up demo playlist, never a real one. Melvin, 2026-12-13: that ban is for store screenshots and listing copy only — the running app may show team badges and sports names from the person's guide and TheSportsDB ([events](events.md)).
- The listing and sign-in say Tuned includes no content and needs the person's own playlist.

**Play Console sign-in details** (Melvin, 2026-11-23: reviewers need a playlist without a real provider). Declare the app restricted (**Yes**), then point reviewers at the public review M3U at `https://www.tunedplayer.com/review/playlist.m3u` (`devices/api/review/playlist.mjs`, body in `devices/lib/review-playlist.mjs`): Welcome → Playlist link → that URL. `/review/playlist` and `/review/playlist.m3u8` serve the same file, so a dropped suffix or a typed `.m3u8` is not a 404 (2026-12-25, after a Play lab Link playlist answered 404 and left the catalogue empty). It lists a few open demo clips only (Apple BipBop, Mux's test HLS, W3C's Sintel trailer, Tears of Steel), no login, not in the sitemap or robots, and never linked from the landing page. Premium still needs Play license testing (reviewers can't buy or use the trial).

## Free and Premium

Free: one playlist with its guide; Live TV, Movies, Shows, search, favourites, Continue Watching; the whole player (captions, audio, picture-in-picture, casting); the grid guide, channel numbers and flip back; TMDB details; backup copies; auto-tune and the Live Events page; Android TV; locking individual channels or Live TV groups behind the parental PIN ([profiles](profiles.md)), like hiding groups and adult categories.

Premium: more than one playlist; your own lists beside Favourites, renaming channels and changing their logos, tidying channel names from playlist tags (rules only, no AI), and merging duplicate Live TV groups ([lists](lists.md), [playlist](playlist.md#merge-live-tv-groups-2026-12-12-uhf-style-content-management)); more than one profile (with kids profiles and PINs); the Premium profile pictures ([profiles](profiles.md)); pause and rewind live TV; recording; more than 3 downloads at a time; following events and their alerts; the backup in a Tuned account that keeps devices the same ([accounts](accounts.md)); Trakt; Simkl; themes and accent colours other than the default; the website's Watch page (Live TV in the browser, behind the `web_player` flag; [web](web.md)).

How the locks work (`premium/`):

- `Premium` holds one `unlocked` state. The `github` build is always unlocked (`BuildConfig.PREMIUM_ALWAYS`). The `play` build remembers the last answer on the device and asks Play again in the background each time the app comes to the front, so Premium works offline and nothing waits on Play.
- A locked setting (live rewind, Back up now, Trakt or Simkl sign-in) shows "Premium" and a lock (`LockedRow`). Signing in to the Tuned account is never locked, on Play or Fire TV: a Premium bought on the website arrives only after that sign-in (2026-12-22; GitHub copies used to keep everything unlocked). A locked action (adding a second playlist or profile, a fourth download, following an event, turning an alert on, recording, a non-default accent, a Premium profile picture, Add to list, Rename channel, Change logo, Tidy channel names, Merge groups) opens the Premium screen instead (`Premium.allow`). Turning things off, browsing and Tune always work.
- Pause and rewind live TV is off in the player while locked, whatever the setting says.
- `PremiumActivity` is the one Premium screen: what's included, the two prices as Play writes them, the trial, Restore purchase, and Sign in to your Tuned account so a purchase already on that account (the website included) turns on here. Buying stays in Google Play; the screen never points at another way to pay. It opens only from a locked feature or Settings › About › Tuned Premium (store build only). No pop-ups, banners, nags or countdowns.
- Billing lives only in the `play` build (`app/src/play/kotlin/com/tunedplayer/app/premium/StoreFor.kt`, Play Billing 7); the `github` build has no billing library at all. Purchases are acknowledged when Play reports them, since Play refunds unacknowledged ones after three days.

## Three devices per purchase

Accounts carry these rules over per account, with extra seats bought once or yearly up to 10 ([accounts](accounts.md)); what follows is how a purchase without an account works.

Melvin, 2026-11-19: "for the paid version, it should limit the number of devices they can activate. like a phone, a tv, and maybe one more. beyond that, it should stop them", and a blocked device stays blocked "until they uninstall a version and deactivate it". Play itself puts a purchase on every device signed in to the Google account, so the count lives in a small device list on the Cloudflare Worker (`devices/`).

- **The rule** (`core/DeviceSeats`, `devices/lib/seats.mjs`, both tested). Three devices per purchase. A device that already has a seat keeps it; a device with no seat takes a free one or hears "full" and stays locked, with Your devices on the Premium screen saying which devices hold the seats. A device that hasn't been used for 60 days gives its seat back on its own, so a lost or broken phone never holds one for good.
- **Never wrongly locked out** (Melvin's priority: reliability). Only a clear "full" answer locks a device. Offline, the list down, Play unreachable or a server error keep what the device last heard, and a device that has never heard anything is let in and asked again later. That leaves a way round the limit for someone who blocks the address; a paying person losing Premium to an outage would be worse.
- **Reinstalling reuses the seat.** The device id is Android's per-app id (`ANDROID_ID`), which survives an uninstall, hashed on the device before it is sent.
- **Deactivate** is on Settings › About › Tuned Premium › Your devices, for every device, from any device that holds a seat (so a lost phone can be removed from the TV). A locked-out device can't free someone else's seat, or the limit would mean nothing. A device that frees its own seat stays off until Use Premium on this device.
- **The website, for someone who lost every device** (Melvin, 2026-11-19: "The user should login on the website and be able deregister a device if they lost all their devices"). Play never says which Google account bought something, so a Google sign-in can't find a purchase; Melvin picked the order number from Google Play's receipt email (GPA.…) over linking a Google account in the app. The page is at `/devices` on the website (`devices/public/devices/index.html`; it was at the site's root until the landing page took it, 2026-11-19): the order number lists the devices, and removes one or all of them once every 30 days per purchase, with 10 lookups an hour per visitor. A locked-out device's Your devices list points to it.
- **What's stored** (the Redis Durable Object on the Worker): a SHA-256 of the purchase token, the hashed device id, the device's name ("Pixel 8"), when it was last used, and a hash of the order number for the website. No email, no Google account, no IP address, nothing watched.
- **Purchases are checked with Play** (`devices/lib/play.mjs`, the Play Developer API as a service account with "View financial data"), at most every six hours per purchase, so a made-up token can't take seats.
- **Builds.** The address comes from the repository variable `PREMIUM_DEVICES_URL` into `BuildConfig.DEVICES_URL`; a store build without it has no limit, and the `github` build never has one. The Worker is `tuned` (root `devices/`, production from `main`, deployed when `devices/` changes). It needs the Worker secret `GOOGLE_PLAY_SERVICE_ACCOUNT`. Seats live in the Durable Object.

## Apple App Store (Melvin, 2026-12-05)

iPhone, iPad and Apple TV sell Premium through **StoreKit 2**, and also honour an existing Tuned-account Premium without a second purchase (guideline 3.1.3(b) multiplatform). Same free/Premium split as Play. Product ids and prices should match Play's (`premium_yearly`, `premium_lifetime`) once App Store Connect has them. Detail: [Apple](apple.md).

## Price

Sold through Google Play Billing on Android, checked on the device and cached, so Premium works offline and opening the app never waits on Play. On Apple, StoreKit returns the localised prices.

- US$9.99 a year (an auto-renewing subscription, `premium_yearly`) with a 7-day free trial.
- US$24.99 once for life (`premium_lifetime`), US$14.99 for the first 30 days after launch.
- Prices, the trial and the launch discount are set in Play Console on those two product ids; the app shows whatever Play returns.
- No ads, ever: they slow the first screen and add trackers.
- **Trial-ending email** (Melvin, 2026-12-09): Stripe yearly checkouts that include a trial get a two-day warning by email ([emails](emails.md)); the app still has no countdowns or nags (`PremiumActivity` only). Play's 7-day trial has no server-side end date yet, so that email is Stripe-only until Play purchases report trial end on the account.
