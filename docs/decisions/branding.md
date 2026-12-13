# Branding

**Name: Tuned** (Melvin, 2026-11-17).

**Mark: the channel stack** (Melvin, 2026-11-19: "swap everything over to the channel stack", picked from five drawn directions). Three rounded play buttons fanned like flipping channels: violet at the back, signal teal in the middle, white in front, on Tuned ink (a near-black gradient, `#26213A` to `#0B0A10`) so the icon sits well beside video. A thin gap separates each button so they stay apart at small sizes. It replaced the earlier mark, a play button sending out two signal arcs on violet. The adaptive icon has background, foreground and monochrome layers. The monochrome layer (the Android 13+ themed icon) keeps the gaps and draws the back two buttons at 50% and 75% opacity, so the three still read as three in one colour. The status bar icon is the same as the themed icon. The splash screen shows the mark on plain Tuned ink (`tuned_ink`, `#1A1726`) in light and dark mode, on phones and TVs and on every Android version (Melvin, 2026-11-20: on the light background "you can't see the first white arrow"); it used to be an ink circle on the theme's near-white background, and not every Android version and launcher draws that circle, which left the white button on white. `SplashThemeTest` checks the splash background against white, the Android TV banner shows the mark and the name on ink (`mipmap/tv_banner.png`; leanback uses `android:banner`), and "Who's watching?" and the welcome screen show the icon ([profiles](profiles.md)). A sideloaded Fire TV cannot show that banner full-bleed — Fire OS always letterboxes the square launcher icon — so the Appstore listing uses `docs/branding/fire-tv-app-icon-1280x720.png` instead ([TV](tv.md#fire-tv)). The mark has no letters, so it stays if the app is renamed; only the name in the TV banner would change. `docs/branding/` holds the SVG, a 512 px PNG, a 640 × 360 TV banner preview and the 1280 × 720 Fire TV Appstore icon.

**Colours.**

| Token  | Hex       | Use                                             |
| ------ | --------- | ----------------------------------------------- |
| Violet | `#6D4AFF` | Brand, back play button, primary in light theme |
| Deep   | `#3B1FB8` | Deep violet accents                             |
| Teal   | `#00C2A8` | Middle play button, secondary accents           |
| Ink    | `#121018` | Dark background; icon background `#1A1726`      |

**Themes.** Light, dark and system (default), with two options in Settings › Appearance: _Wallpaper colours_ (Material You dynamic colour, Android 12+, off by default so the brand shows) and _Pure black_ (true black in dark mode for OLED screens, so the video is the only light in the room).

## Contrast in every theme (Melvin, 2026-11-19)

"Do 6", from the Horizon Maps review: status and accent colours deep enough to read on light backgrounds. Tuned already draws them from the theme's own light and dark tones rather than fixed colours, so one fix was needed: the Blue accent's light tone was 4.4:1 on the darkest card colour and is now `#1B57C4` (5:1). `ThemeContrastTest` now checks every accent in light, dark and pure black: primary, secondary, tertiary, error and the body text colours at 4.5:1 or better on every background and card colour, and the words on filled buttons and containers. A new accent or colour that falls short fails CI. Settings' badge and What's new colours have their own deep light and soft dark shades for the same reason ([settings](settings.md)).

## Empty lists (2026-12-05)

Favourites, Recent, or one of the person's own lists chosen as the chip on Live TV, Movies or Shows with nothing in it used to show a blank list. It now shows an empty state (`ui/common/EmptyState.kt`): an icon in the accent colour and one line saying what the list is for and how to fill it, such as "No favourite channels yet. Tap the heart on a channel to keep it here." Downloads' empty screen uses the same composable. It shows only once the list has loaded empty, and a search or Live TV's quick filters keep their own empty states (no matches, with Search everything or Clear filters), so the three never stack.

## Dialogs and the accent row fit the screen (Melvin, 2026-11-19)

"These pop ups shouldn't take the full width." Every pop-up is `TunedDialog` (`ui/common/TunedDialog.kt`), Material 3's alert dialog with at least 24 dp between the card and each edge of the screen, no wider than 560 dp, and centred, on a phone, tablet or TV. Material's own dialog fills whatever width its window gives it, and where that window is the whole screen (some devices, and the JVM screenshots) a long message stretched it edge to edge with its rounded corners cut off. detekt's `ForbiddenImport` rule stops Material's `AlertDialog` being used directly, so a new dialog gets the margins too. The player's few platform dialogs (`android.app.AlertDialog`) already have the system's margins.

### Sign-in codes stay on one line (Melvin, 2026-11-20)

"Can you make the pop-up wider? I don't ever want to see the code text wrapped to the next line." On his TV, Restore from your Tuned account showed "ECUZ-KH4X" broken after the dash and the address broken after "www.tunedplayer.". So:

- **A TV's sign-in code dialog is wider**: the Tuned account dialog (Restore from your Tuned account on the welcome screen, and Settings › Tuned account) asks `TunedDialog` for `maxWidth = DialogWideMaxWidth` (720 dp) on a TV, which draws the same Material card without Material's own 560 dp cap. It still keeps 24 dp off each edge and sits in the centre; on a phone it is the usual dialog.
- **A code never wraps** (`OneLineCode`, `ui/common/OneLineCode.kt`): the Tuned account, Trakt and Simkl codes and the TV's Sign in with your phone code are one line at full size when there is room, and shrink a step at a time (down to 12 sp) when there isn't, in any language, at any text size, on a phone or a TV. Any new code shown to be typed elsewhere uses it.
- **An address isn't split mid-word**: the web address in those steps is passed through `unbreakable`, which puts a word joiner between its characters, so the whole address moves to the next line rather than breaking after a dot or slash.

"The red is cut off on the right, either remove a colour, or push them closer together." All seven accent colours stay; the swatches in Settings › Appearance share the row's width (up to 40 dp each, 8 dp apart) instead of scrolling sideways, so the last one is never cut off on a narrow phone.

## Moving between screens is instant (Melvin, 2026-11-29)

The cross-fade chosen on 2026-11-28 is removed. Melvin: "can you remove all those fades, transitions should be instant". Opening any screen, Back, and Android's predictive back gesture now switch immediately, without fading or shrinking. `ScreenTransitions` (`ui/ScreenTransitions.kt`) sets all six `NavHost` transitions to `EnterTransition.None` or `ExitTransition.None`, overriding Navigation Compose's defaults.

## Acknowledging a tap (2026-12-05)

**TV kinetic polish** (2026-12-12). Focus ease-out at 110 ms, For you shelf scroll that keeps its place when QuietStart fills rows, and no fling thrash on a TV remote — feel first, no new chrome ([TV](tv.md), [home](home.md)).

A delight audit found the phone app rarely acknowledged what the person had just done. Three small answers, all quiet and none blocking:

- **The heart and the bell pop.** The favourite heart and the guide's reminder bell used to swap icons instantly. They now shrink and spring back past full size in about 200 ms when tapped (`ui/common/PopIcon.kt`), with a light tick ([accessibility](accessibility.md)). Only a change animates, never the first draw, and the scale is read in the draw phase, so a long list of hearts costs nothing until one is tapped. Lighter mode swaps the icon without the pop, like its still skeletons and picture fades ([speed](speed.md)). This is not a screen transition; screens still open instantly.
- **Setting a reminder says so.** A snackbar at the foot of the channel's guide, "We'll remind you 5 min before Hockey Night" (the lead from Settings › Guide and refresh), or "when it starts" with no lead. It goes by itself, like the hide-category Undo on Home; no toast or dialog.
- **Logo-less channels show initials.** A channel with no logo, or one whose logo won't load, used to be an empty grey box. It now shows up to two letters of its name on a colour worked out from the name (`ui/common/ChannelInitials.kt`), like the Samsung app and the website: the country tag and the picture quality come off first (`ChannelNames.initials` and `ChannelNames.hue` in `:core`, with tests), so "|UK| Thames One" is "TO" and "CA| CP24" is "CP", and the same channel has the same colour everywhere. It is drawn in one pass with no extra layout, and a screen reader skips it, since the name is beside it. It shows in Live TV, search results, the guide grid, a channel's page, Order favourites and the player's channel card (`InitialsDrawable`, also Coil's placeholder and error picture there). A film or show poster that fails to load shows its title's initials the same way. The home screen widget keeps its own look for now.
- **Live TV rows carry a soft colour from each logo** (Melvin, 2026-12-12: the UHF guide's per-channel muted cells "our app needs a little more colour"). Live TV list cards, the phone timeline and the guide grid pick a darkened, desaturated tone from the channel's logo through Android Palette (`ui/common/ChannelTint.kt`), falling back to a hue from the name (`ChannelColour` in `:core`, with contrast tests) when there is no logo or Lighter mode is on. What's on now is a touch brighter than upcoming; past programmes stay quieter. Titles keep WCAG AA on those fills. Extraction is capped at two logos at a time (same idea as BrowseWarm's art slots) and remembered by URL, so a fast fling keeps the name colour until a slot frees. **Settings › Channels and lists › Colour channels from logos** (on by default, `channel_colours`) turns it off for a flat list. Samsung and Vega keep the preference in the account backup and will draw the same tint when their Live lists land it.

## The website (Melvin, 2026-11-19)

"Can you style the website similar to the app, add the logo, colours, etc." The public pages of the server's website (`/account`, `/tv`, the order-number page at `/` and `/app/signed-in`) share one stylesheet, `devices/public/site.css`, built from the app's own theme (`ui/theme/Theme.kt`): its Material 3 light and dark colours, picked by the device's setting as the app's System theme does; cards rounded 20, text fields 14 and buttons fully round, as `TunedShapes` sets; semibold titles; and a soft violet glow behind the top of the page. Every page opens with the channel stack on ink and the name, linking to the account page, and the card that sells Premium or seats has the mark's violet to teal edge. The favicon, Apple touch icon and SVG icon are the same mark (`favicon.ico`, `apple-touch-icon.png`, `icon.svg`, from `docs/branding/`), and the browser's bar takes the page's background colour. Fonts are the device's own (Roboto on Android, like the app), so nothing loads from another site and the content security policy stays `'self'`. The admin keeps its own look ([admin](admin.md)).
