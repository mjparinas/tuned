# TV feature parity (Samsung and Vega beside Android)

Melvin, 2026-11-27: the Samsung (`tv/tizen/`) and Vega (`tv/vega/`) apps are meant to match the Android TV app. The living table of what each has is in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27). This file records parity work that needs a place beyond one product topic, and any hard remote or OS gaps.

## Channel numbers and previous channel on Vega (2026-12-02)

**Decided** (from the TV parity audit): Vega matches Android TV's channel numbers and flip back ([TV](tv.md#channel-numbers-and-flip-back-2026-11-17-from-the-app-audit)).

- **Settings › Channel numbers** (on by default): numbers show beside Live TV rows and on the guide grid's channel column; the player banner shows the number when the setting is on.
- **Digit jump**: number keys (`num_0`…`num_9` from Kepler) gather up to five digits and jump 1.5 seconds after the last digit (`@tuned/shared/channel-dial`, matching Android's `RemoteKeys` / `ChannelDial`). The jump uses the filtered live list (kids, hide adult, hide 24/7), so a hidden channel can't be opened by number. Out of range flashes "No channel N". Digits still work when the setting is off; the setting only controls display.
- **Flip back**: the model remembers the last distinct live channel; the player's **Last channel** button (when controls are up) and any remote event named `last_channel` / `previous_channel` / `channel_last` flip through the one connection.

### Remote / OS gaps on Vega sticks

- Many Fire TV / Vega stick remotes have **no number pad**. Digit jump works when Kepler delivers `num_*` (a remote with digits, or the browser preview's number keys). There is no on-screen number pad for channel entry (the PIN pad stays for profiles only).
- Many stick remotes also have **no dedicated last-channel key**. Flip back is always available as the on-screen **Last channel** control while live controls show; if the OS maps Android's `KEYCODE_LAST_CHANNEL` (229) into a Kepler event, those names above are handled too.

Samsung already had channel numbers and flip back; this change is Vega-only plus the shared dial helpers.
