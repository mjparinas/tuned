---
name: Tuned
description: Quiet, fast IPTV UI for Android TV and phones — Material 3 with violet/teal brand, pill buttons, soft cards.
colors:
  tuned-violet: "#6D4AFF"
  primary-light: "#5A35F0"
  primary-dark: "#C9BEFF"
  violet-deep: "#3B1FB8"
  signal-teal: "#00C2A8"
  teal-light: "#006B5C"
  teal-dark: "#5FDCC3"
  living-room-ink: "#121018"
  splash-ink: "#1A1726"
  soft-lavender-paper: "#FCFAFF"
  on-surface-light: "#1B1A21"
  on-surface-dark: "#E6E1EA"
  muted-light: "#48454F"
  muted-dark: "#CAC4D0"
  surface-container-dark: "#1E1C25"
  surface-container-high-dark: "#29262F"
  outline-light: "#79757F"
  outline-dark: "#938F99"
  danger-light: "#BA1A1A"
  danger-dark: "#FFB4AB"
  primary-soft-light: "#E6DEFF"
  primary-soft-dark: "#4325D6"
typography:
  display:
    fontFamily: "Roboto, system-ui, sans-serif"
    fontWeight: 400
    lineHeight: 1.2
  headline:
    fontFamily: "Roboto, system-ui, sans-serif"
    fontWeight: 700
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Roboto, system-ui, sans-serif"
    fontWeight: 600
  body:
    fontFamily: "Roboto, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Roboto, system-ui, sans-serif"
    fontWeight: 600
    letterSpacing: "0.2sp"
rounded:
  field: "14px"
  chip: "999px"
  card: "20px"
  sheet: "24px"
  dialog: "28px"
  brand-icon: "11px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  tv-side: "12px"
  tv-vertical: "16px"
  dialog-edge: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary-light}"
    textColor: "#FFFFFF"
    rounded: "{rounded.pill}"
    padding: "10px 24px"
    height: "48px"
  button-primary-dark:
    backgroundColor: "{colors.primary-dark}"
    textColor: "{colors.violet-deep}"
    rounded: "{rounded.pill}"
    padding: "10px 24px"
    height: "48px"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.primary-light}"
    rounded: "{rounded.pill}"
    padding: "10px 24px"
    height: "48px"
  card:
    backgroundColor: "#FFFFFF"
    textColor: "{colors.on-surface-light}"
    rounded: "{rounded.card}"
    padding: "20px"
  card-dark:
    backgroundColor: "{colors.surface-container-dark}"
    textColor: "{colors.on-surface-dark}"
    rounded: "{rounded.card}"
    padding: "20px"
  input:
    backgroundColor: "#F0ECF6"
    textColor: "{colors.on-surface-light}"
    rounded: "{rounded.field}"
    padding: "12px 16px"
    height: "52px"
  input-dark:
    backgroundColor: "{colors.surface-container-high-dark}"
    textColor: "{colors.on-surface-dark}"
    rounded: "{rounded.field}"
    padding: "12px 16px"
    height: "52px"
  dialog:
    backgroundColor: "#FFFFFF"
    textColor: "{colors.on-surface-light}"
    rounded: "{rounded.dialog}"
    width: "560px"
  focus-ring:
    backgroundColor: "transparent"
    textColor: "{colors.primary-light}"
    rounded: "{rounded.card}"
    size: "3px"
---

# Design System: Tuned

<!-- impeccable:design-map -->

Name: Tuned
Colors: primary: tuned-violet #6D4AFF; secondary: signal-teal #00C2A8; neutral: living-room-ink #121018; error: danger-light #BA1A1A; primary: primary-light #5A35F0; primary: primary-dark #C9BEFF (+16 more in the sidecar)
Fonts: Roboto (display, headline, title, body, label)
Type sizes: body 16px
Spacing: xs 4px, sm 8px, md 16px, lg 24px, xl 32px, tv-side 12px, tv-vertical 16px, dialog-edge 24px
Radius: field 14px, chip 999px, card 20px, sheet 24px, dialog 28px, brand-icon 11px, pill 999px
North Star: "The Living-Room Remote"
Rules:

- The Sparing Accent Rule. Primary violet/teal marks focus, primary actions, and brand moments — never wallpaper a whole browse screen in brand colour.
- The Contrast-Everywhere Rule. Accent and status colours must stay ≥4.5:1 on every surface/card in light, dark, and pure black (`ThemeContrastTest`).
- The System Face Rule. Do not introduce a display webfont or custom typeface for product UI.
- The Grow-With-Settings Rule. Type is in `sp` / relative sizes so system font scale works; text containers use minimum heights, never fixed heights that clip large text.
- The Overscan Rule. On TV, interactive content stays inside `TvSafeArea`; only intentional backdrops bleed.
- The Centred Dialog Rule. Pop-ups never stretch edge-to-edge; they sit centred with edge margin.
- The Flat-App Rule. Do not invent Compose drop shadows for ordinary lists and settings; use surface containers.
- The Glow-Is-Atmosphere Rule. The violet page glow is background mood only — never a substitute for hierarchy or focus.
- The Pill Button Rule. Primary and quiet buttons are fully round; do not square them off for “dashboard” fashion.
  Elevation:
- Web card: 0 1px 2px rgba(27,26,33,0.05), 0 6px 20px rgba(27,26,33,0.05)
- Brand icon: 0 4px 14px rgba(11,10,16,0.35)
- App: Prefer tonal containers over shadows.
  Don't:
- Don't build loud IPTV clutter (neon overload, dense ornamental chrome, competing status jewellery).
- Don't add a second video inset, multi-view, or live preview chrome — one stream only.
- Don't ship full-bleed / edge-to-edge pop-ups for ordinary dialogs.
- Don't replace Roboto with a novelty display face or load third-party webfonts on the product site.
- Don't put player tools behind a three-dot menu — top-row buttons only.
- Don't invent Compose drop shadows where tonal surfaces already carry depth.
  Components (15): Buttons, Chips, Navigation, Dialogs & Sheets, Focus ring (signature), Primary Button, Quiet Button, Card, Text Field, Brand Nav, Site Header Links, Filter Chip, Loading Bone, Dialog Card, Focus Ring
  Map: Theme.kt, colors.xml, devices/public/site.css
  Full: .impeccable/design-full.md (read a section when you need its detail)
