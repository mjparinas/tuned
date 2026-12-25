# Updates

Melvin first chose **Google Play in-app updates** (2026-11-17), then GitHub releases for a while so he could install real builds before the app was on Play. Play has been live since 2026-12-02. On 2026-12-22 he asked to **deprecate GitHub releases, remove the releases already published, and check for a new release on the Play Store**. Android versions ship on Google Play only.

## Google Play (Android updates)

`release.yml` builds the `play` App Bundle and, once `PLAY_SERVICE_ACCOUNT_JSON` exists, uploads it to Play's **production** track, with in-app update priority 5. A push to `main` that only lands blog posts does not start that release (`scripts/release-needed.mjs`; 2026-12-22: merging the 3.2.0 What's new post started Release and shipped 3.2.1). A version code can be uploaded once, so `bundle_only` still goes to **internal**. Copies installed from Play ask Play on each start and update straight away (an immediate update), or, where Play allows only a flexible update, download in the background and restart into it. The very first Play upload had to be done by hand in Play Console.

The commit is tagged `v<version>` (for example `v3.2.0`) so `scripts/next-version.mjs` and the What's new post can find the release. The tag is not a GitHub release, and no APK is attached. The version name is semver, bumped from the commits since the last tag: `feat:` titles bump the minor, everything else the patch, `!` or `BREAKING CHANGE` the major, and `package.json` is a floor for a hand bump. The version code is made from the version, major × 1,000,000 + minor × 1,000 + patch (1.2.3 is 1002003).

Play App Signing's key (`1B:D7…`) is not the upload key that signed the old sideload APKs (`AD:40…`), so Play cannot update a sideloaded copy in place ([onboarding](onboarding.md)). Those copies check the Play listing, show a Home and welcome banner, and Settings › About › Get Tuned on Google Play: uninstall this copy, install from Play, restore from the Tuned account. Devices without Play (some Fire TVs until the Amazon listing is live) keep running the copy they have. The Amazon Appstore updates the `amazon` build ([TV](tv.md#fire-tv)).

## Checking the Play Store

Settings › About › **Check for updates** asks the public Play listing (`updates/PlayStoreUpdates.kt`) and says what it found: checking, up to date, a newer version on Google Play, or that Play could not be reached. A newer version opens the Play listing. The same check runs when Tuned comes to the front, at most once an hour, and after a background refresh, when a notification says a newer version is on Google Play. The listing page embeds the current version; the check reads that. The listing request runs off the screen thread: Settings and coming to the front call it from there, and Android refuses a network call on that thread, which used to show as Play being unreachable. `PlayStoreUpdatesTest` covers a newer listing, the same version, a page that names none, and that the request leaves the screen thread.

Debug builds do not check on their own. The Amazon build does not ask Play. `min_version_code` from the admin still asks Play even when Check for updates is off.

The bottom of Settings shows the version and, under it, the short commit hash the build came from ("Build 1a2b3c4"), as plain text with no link (Melvin, 2026-11-18). Release and CI builds pass `GIT_COMMIT`; a local build asks git, and a build without git hides the line.

## What's new (Melvin, 2026-11-19; bundled in-repo notes, 2026-12-03)

From Horizon Maps' screenshots, which Melvin wanted Settings to look like. Settings › Tuned › Version has a **What's new** button that opens a sheet for the installed version: a coloured header ("What's new in 1.11.0", with how many changes are new, improved and fixed), then the changes as cards under New, Improved and Fixed pills.

- **Single source of truth in git, bundled at build time.** Release posts in `devices/site/posts/whats-new/` are the single source of truth across platforms (`devices/release-post.mjs --from-git` generates a post from `git log` Conventional Commits when no hand-written post exists yet, and `node devices/build-site.mjs` also publishes a static `/releases.json` on `tunedplayer.com`). At Gradle build time, `app/build.gradle.kts` (`GenerateWhatsNewTask`) bundles the installed version's store-safe structured changes into `assets/whats_new.json` (emitting an empty list cleanly for an unreleased dev version without a post). `WhatsNewSheet` reads `BundledReleaseNotes` directly — instant, offline-first, and with no network call or failure state.
- **Shown on every build** (`github`, `play` and `amazon`).
- It never opens by itself after an update: Tuned has no pop-ups ([AGENTS.md](../../AGENTS.md), "Get out of the way").
- **On a TV it fills the screen** (Melvin, 2026-11-21). A bottom sheet opened half way with a drag handle a remote can't use, so a TV shows a full-screen page inside the overscan margin instead: the header and **Done** on the left, always in view, and every change on the right. Each change takes focus with an outline, so Up and Down step through them and the list scrolls; focus starts on the first change (Done when empty), Left reaches Done, and Back closes it. Phones and tablets keep the sheet. `WhatsNewTvTest` checks there is no drag handle, the first change has focus, and an empty list focuses Done.
- **On a phone a long list stays fully open** (Melvin, 2026-11-29). `TunedSheet` skips Material's half-height stop (`skipPartiallyExpanded`), so What's new (and Live TV's Filters) open as tall as the content needs and stay there. `WhatsNewTvTest` checks a long list's header stays near the top after the sheet settles.
- **Samsung Tizen and Vega OS** (Melvin, 2026-12-03): both TV apps open the same full-screen What's new page from Settings › Version (`tv/tizen/src/ui/whats-new.tsx`, `tv/vega/src/ui/WhatsNewScreen.tsx`), reading store-safe, TV-filtered `{ version, changes }` bundled at build time from the repo's reviewed `tv/shared/release-notes/<platform>/<version>.md` files through `@tuned/shared/release-notes` ([tv-parity](tv-parity.md#whats-new-on-samsung-tizen-and-vega-os-melvin-2026-12-03)).

## Application id (Melvin, 2026-11-19)

The application id and Kotlin package are **`com.tunedplayer.app`** (debug builds `com.tunedplayer.app.debug`), matching the website's domain. Releases up to 1.13 were `app.tuned`. It was changed before the first Play upload, because Play fixes an app's id for good once a build is uploaded.

- **Android treats a new id as a different app.** A 1.13 copy and the current app install beside each other. Nothing on the device carries over: open the new app, choose Restore from your Tuned account on the welcome screen, then uninstall the old app. A copy that never signed in to a Tuned account adds its playlist again.
- **The server accepts both.** `devices/public/.well-known/assetlinks.json` lists both ids with the same signing key, so the TV sign-in link (`/tv`) keeps opening 1.13 copies and opens the new one. Play purchase checks (`devices/lib/play.mjs`) use the new id only, since nothing was ever sold under the old one.
- Stored key names (settings, DataStore files, the database) are unchanged; they live inside each app's own storage, so the rename doesn't touch them.

## Signing secrets

- `ANDROID_KEYSTORE_B64`: the upload keystore (alias `upload`), base64.
- `ANDROID_KEYSTORE_PASSWORD`: its password, which is also the key's password.

Until both exist, `release.yml` skips with a notice.
