# TV parity (Samsung and Vega beside Android)

The living checklist of where each TV app stands beside Android is the table in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27). This file records gaps that matter for a feature, and how close the workable subset is.

## Now and next on the Live TV list (2026-12-02)

Android TV shows the programme on now under each channel row (with a progress bar) and Now / Next with descriptions in the side pane for the focused channel ([TV](tv.md)). The Samsung app keeps Now / Next in that side pane from the device guide. Vega has no side pane: both Now and Next sit under the channel name on each list row, from `get_short_epg` (Xtream) or the link's XMLTV for visible rows only ([Vega](vega.md)). Selection is shared (`@tuned/shared/guide` `nowNext`). Gaps left on purpose: no progress bar on the list row, no programme description beside the list, and no full Room-backed guide join like Android's `NOW_JOIN` (Vega never holds a whole Xtream guide on the stick).

## Related

- [Vega OS](vega.md), [Samsung TVs](tizen.md), [TV](tv.md), [Playlist and guide](playlist.md)
