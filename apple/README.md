# Tuned for iPhone, iPad and Apple TV

Decisions: [docs/decisions/apple.md](../docs/decisions/apple.md).

Bundle id: **`com.tunedplayer.app`**.

## Layout

| Path              | What                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------- |
| `TunedCore/`      | Swift package: playlist rules ported from `:core`. `swift test` on Linux in CI (or Docker). |
| `TunedApp/`       | SwiftUI sources, strings (11 languages), Sign in with Apple entitlements.                   |
| `project.yml`     | XcodeGen spec — regenerate with `xcodegen generate`.                                        |
| `Tuned.xcodeproj` | iOS + tvOS app targets (`Tuned-iOS`, `Tuned-tvOS`).                                         |

## Commands

```bash
# TunedCore tests (Docker, no Xcode needed):
docker run --rm -v "$PWD/apple/TunedCore:/src" -w /src swift:6.0 swift test

# Regenerate the Xcode project after editing project.yml:
cd apple && xcodegen generate

# Build (simulator; no team required with CODE_SIGNING_ALLOWED=NO):
cd apple
xcodebuild -project Tuned.xcodeproj -scheme Tuned-iOS \
  -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
xcodebuild -project Tuned.xcodeproj -scheme Tuned-tvOS \
  -destination 'generic/platform=tvOS Simulator' CODE_SIGNING_ALLOWED=NO build
```

Open `apple/Tuned.xcodeproj` in Xcode, pick an iPhone or Apple TV simulator, Run.

## Signing and App Store Connect (Melvin)

1. Xcode → Settings → Accounts → add your Apple ID (Developer Program).
2. Select the Tuned-iOS / Tuned-tvOS target → Signing & Capabilities → choose your **Team** (fills `DEVELOPMENT_TEAM`).
3. In [App Store Connect](https://appstoreconnect.apple.com): **My Apps → + → New App**
   - Platforms: iOS and tvOS
   - Name: Tuned
   - Bundle ID: **com.tunedplayer.app** (register it under Certificates, Identifiers & Profiles first if needed)
   - SKU: `tunedplayer`
4. On the App ID, enable **Sign In with Apple** and **In-App Purchase**.
5. Optional: create an [App Store Connect API key](https://appstoreconnect.apple.com/access/integrations/api) so agents can create apps/products without interactive 2FA.

## What is ported in TunedCore

M3U / Xtream / StreamLink / PlaylistLink / Classifier / Episodes / StableId / OneConnection / PlaybackEngineChoice. Still to port: XMLTV, regions, catch-up, download/cache, AVPlayer + Tuned FFmpeg wrapper.
