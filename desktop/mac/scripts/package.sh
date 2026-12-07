#!/usr/bin/env bash
# Builds Tuned Helper.app (Apple silicon and Intel) and TunedHelper.dmg in desktop/mac/dist/.
# With SIGN_IDENTITY set ("Developer ID Application: …"), signs with the hardened runtime; with APPLE_ID,
# APPLE_TEAM_ID and APPLE_APP_PASSWORD as well, notarizes and staples. Without them the .dmg is unsigned (CI's check).
set -euo pipefail
cd "$(dirname "$0")/.."

version=$(tr -d '[:space:]' < VERSION)
app="dist/Tuned Helper.app"
rm -rf dist
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"

swift build -c release --arch arm64 --arch x86_64
cp "$(swift build -c release --arch arm64 --arch x86_64 --show-bin-path)/TunedHelper" "$app/Contents/MacOS/TunedHelper"
sed "s/VERSION/$version/g" Resources/Info.plist > "$app/Contents/Info.plist"
plutil -lint "$app/Contents/Info.plist"
for dir in Resources/*.lproj; do
    mkdir -p "$app/Contents/Resources/$(basename "$dir")"
    plutil -convert binary1 -o "$app/Contents/Resources/$(basename "$dir")/Localizable.strings" "$dir/Localizable.strings"
done

if [ -n "${SIGN_IDENTITY:-}" ]; then
    codesign --force --options runtime --timestamp --sign "$SIGN_IDENTITY" "$app"
    codesign --verify --strict --verbose=2 "$app"
fi

hdiutil create -volname "Tuned Helper" -srcfolder "$app" -ov -format UDZO dist/TunedHelper.dmg

if [ -n "${SIGN_IDENTITY:-}" ]; then
    codesign --force --timestamp --sign "$SIGN_IDENTITY" dist/TunedHelper.dmg
    if [ -n "${APPLE_ID:-}" ] && [ -n "${APPLE_TEAM_ID:-}" ] && [ -n "${APPLE_APP_PASSWORD:-}" ]; then
        xcrun notarytool submit dist/TunedHelper.dmg --apple-id "$APPLE_ID" --team-id "$APPLE_TEAM_ID" \
            --password "$APPLE_APP_PASSWORD" --wait
        xcrun stapler staple dist/TunedHelper.dmg
    fi
fi
echo "Built dist/TunedHelper.dmg ($version)"
