# TV parity (Samsung Tizen and Vega beside Android)

**What.** Where the Samsung (`tv/tizen/`) and Vega (`tv/vega/`) apps stand beside the Android TV app, and any hard OS or data gaps. The feature-by-feature table lives in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27); this file records decisions and gaps that don't fit a Yes/No cell. Update both in the same pull request.

## Whole-guide programme-title search (2026-12-02)

Android's Search everything has an **In the guide** section ([playlist](playlist.md) › Whole-guide search): titles on now or in the next 7 days, every typed word by its start, soonest first, up to 40, each on its best channel. A hit on now plays the channel; a later one opens that channel's guide.

**Built on both TV apps** (Melvin, 2026-11-27: feature complete with Android). Search uses `@tuned/shared/guide`'s `searchGuideProgrammes` over the guide already on the device — nothing waits on the network for the query. Matching is the same word-start rules as `@tuned/shared/search`. Results sit in an **In the guide** section under channels; on now plays through the one connection, a later hit opens Live TV as the guide grid focused on that programme (All channels), where the reminder bell and catch-up already are. Strings are in every TV language in the same pull request.

**Gap on Vega with an Xtream login.** Android indexes the whole guide in Room. Vega's Xtream guide is read a channel at a time for rows on screen ([vega](vega.md)), so Search only finds programmes already loaded into the grid (and a link's full guide file once it has been read). That is the closest workable subset: same matching and navigation, over whatever guide the stick already holds. Tizen keeps the full guide in IndexedDB, so its search window matches Android's.

## Related

- [playlist](playlist.md) › Whole-guide search, Grid guide
- [tizen](tizen.md), [vega](vega.md)
- [AGENTS.md](../../AGENTS.md) › The TV apps beside Android
