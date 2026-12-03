# TV parity (Samsung Tizen and Vega beside Android TV)

Where the Samsung (`tv/tizen/`) and Vega (`tv/vega/`) apps match Android TV, and where a remote or OS forces a smaller subset. The living feature table stays in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27); this file holds the gaps that need a sentence, not a Yes/No cell.

## In-player mini guide and start on the last channel (2026-12-02)

Ported from Android TV's `MiniGuide` and Settings › Start on the last channel ([player](player.md), [tv](tv.md)).

| Behaviour                           | Android TV                                       | Samsung Tizen                                                    | Vega OS                                                                                                    |
| ----------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Open mini guide while live TV plays | Guide or Menu; Channels tool                     | Guide key (`458`); Channels in the top row                       | Menu key (Fire remotes have no Guide or Info); Channels when controls show                                 |
| Overlay                             | Category queue, logos, now from Room             | Current play list, logos, now from cached XMLTV                  | Visible category list, logos, now from session guide cache                                                 |
| OK / Back                           | OK tunes (one connection); Back dismisses        | Same                                                             | Same                                                                                                       |
| Start on last channel               | Setting off by default; waits for Who's watching | Same; `@tuned/shared/last-channel` keyed by playlist and profile | Same; migrates the older global `tuned:lastChannel` once into the keyed slot                               |
| Flip back (previous channel)        | Last-channel remote key / tool                   | Samsung `previousChannel` key (session `previous` on the player) | Session `ChannelTrail` in the model (no dedicated Fire remote key; trail is ready for a later key or tool) |

**Hard gaps**

- **Fire / Vega remotes have no Guide key.** Menu opens the mini guide on live TV (same choice as Android's Fire TV build in [tv](tv.md#fire-tv)). Info still shows the controls only.
- **No picture-in-picture or mini player outside the overlay** on either TV port (ruled out or platform-limited; [scope](scope.md)).
- **Guide titles in the overlay never block on the network.** Samsung reads programmes already on the TV; Vega uses what the session has already fetched for the playing category. Empty "now" lines are fine until a later guide fill.

Persistence helpers live in `@tuned/shared/last-channel` (`LastChannels`, `ChannelTrail`, `resolveStartChannel`, `startsOnLastChannel`) so playlist and profile switches stay coherent and channel-numbers / previous-channel work does not fork a second store.
