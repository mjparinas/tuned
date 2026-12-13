# Accessibility

This file is the Android app. The website's WCAG 2.2 AA rules and its automated check are in [website](website.md#accessibility-and-standards-melvin-2026-11-20).

**What** (Melvin, 2026-11-18: "can you audit the app for any accessibility issues"). Tuned works with TalkBack, Switch Access, a keyboard or remote, large text and Android's "Time to take action" setting, without adding anything to the screen for people who don't use them. "Get out of the way" holds here too: the fixes are what a screen reader hears and how big a target is, not new buttons or pop-ups.

**The player's controls stay up for a screen reader** (2026-11-18, `player/AccessibleControls.kt`, with a test). The controls hide after the time set in Settings › Playback (3 seconds by default). With TalkBack on, that hid them before a swipe could reach the second button, so while a screen reader is on they stay until the video is tapped again. Without one, Android's "Time to take action" setting can lengthen the chosen time, never shorten it. The playing channel in the mini guide says "Playing" as well as being coloured.

**Rules for every screen** (2026-11-18):

- Every icon that is the only thing on a button has a label in `strings.xml`. An icon beside text that says the same thing has none (`contentDescription = null`), so it isn't read twice. Labels that repeat down a list name their row ("Guide for BBC One", not "Guide" a hundred times).
- A state shown only by colour or a mark (the programme on now, the playing channel, the current profile, a favourite, a picked swatch) is also given in words: a `stateDescription`, a label, or `selectable` with a role.
- On and off settings use `toggleable` with `Role.Switch`, so TalkBack says "on" or "off"; choices from a set use `selectable` with `Role.RadioButton`. Section titles are headings (`SectionHeader`), so a screen reader can jump between them.
- What a tap or long press does is named when it isn't obvious (`onClickLabel`, `onLongClickLabel`: "Play", "Details", "More options", "Edit").
- Something small inside something else that can be tapped (the hide eye inside a group chip) is also a custom accessibility action on the outer thing.
- Anything tappable is at least 48dp to a finger, with `minimumInteractiveComponentSize()` when it draws smaller.
- Text is in `sp` and grows with the system font size. A field or button that holds text has a minimum height (`heightIn(min = …)`), never a fixed one, so large text isn't cut off.
- Colours come from the theme (Material 3 roles meet contrast in light and dark). Captions keep the FCC palette, and each colour has a name.
- A screen drawn on a see-through container (like "Who's watching?" over its accent glow) sets its text colour to `onBackground` itself, since Compose otherwise falls back to black, which vanished on the dark theme (Melvin, 2026-11-19: "hard to read, not enough contrast"). `ProfilesContrastTest` checks 4.5:1 in every theme and accent. The names on its tiles and the other text there are coloured `onBackground` directly too, not left to the surrounding content colour, after the names still showed near-black on Melvin's phone (2026-11-19: "Names are still hard to read"); `ProfileTileContrastTest` draws a tile with nothing around it and checks the name's pixels against the backdrop.

The semantics of shared Settings widgets are checked by `SettingsSemanticsTest` (Compose UI test on Robolectric).

**Guide rows grow with the font** (2026-12-02). The grid guide's rows were a fixed 64dp, so a programme's time was cut off at the largest font sizes. A row is now at least 64dp and as tall as the title and time at the current font scale, and the time header grows the same way from 36dp. At the default font both stay at those heights, so the grid stays as dense as before. `GuideGridFontScaleTest` draws a programme at twice the font size and checks the time sits inside the row.

**Haptics** (2026-12-05, delight audit: the phone app rarely acknowledged what the person just did). A light tick under the finger when a tap changes something: the favourite heart (channel rows, search results, a channel's guide page, a poster's menu), a long-press menu opening, setting a reminder, moving a favourite in Order favourites, pulling to refresh, and in the player a double-tap seek or a channel change (remote, buttons or swipe — Settings › Playback › **Vibrate when changing channel**, on by default). It is Compose's `LocalHapticFeedback` in the screens and the View's `performHapticFeedback` in the player, through `ui/common/Haptics.kt` (`rememberTick`, `hapticsOn`, `View.tick`), so the system's own touch-feedback setting still applies on top. Settings › Appearance › **Vibrate on taps** (on by default) turns all of it off, long-press menus included (`combinedClickable(hapticFeedbackEnabled = …)`); the channel-change row can still be turned off on its own. A TV has nothing to vibrate, so both switches are hidden there (`SettingsPhoneOnlyTvTest`). A tick never replaces what the screen shows: the heart still fills and the reminder still says so in words.

**Reduced motion** (2026-12-12). Focus ring fade and poster grow snap when Lighter mode is on or when Android's animator duration scale is 0 (what "Remove animations" sets), through `stillMotion` beside the focus helpers ([TV](tv.md)). The hero on For you snaps between pages the same way. Samsung already honours `prefers-reduced-motion`; Vega's focus motion snaps when `AccessibilityInfo.isReduceMotionEnabled` is true.

**Known gaps, not fixed yet** (2026-11-18 audit): brightness and volume are drag gestures only in the player (the device's own volume keys and brightness still work).
