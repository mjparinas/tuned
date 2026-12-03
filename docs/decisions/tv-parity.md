# TV parity (Samsung and Vega beside Android)

The living checklist of where each TV app stands beside Android is the table in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27). This file records gaps that matter for a feature, and how close the workable subset is.

## Audio and in-band CC track pickers (2026-12-02)

Android TV exposes Media3's Audio and CC buttons; they switch tracks on the same connection and grey out when there is no choice ([player](player.md)). The Samsung app does the same with AVPlay's track list ([tizen](tizen.md)).

Vega's player UI matches that shape: Audio then CC in the top row (OpenSubtitles and subtitle timing from other threads sit before Audio; playback speed after CC), cycling tracks on the open `VideoPlayer`, greying out when `audioTracks` has fewer than two entries or `textTracks` is empty, with `KeplerCaptionsView` wired for in-band cues. Selection is session-only here; remembered choices use Android's `${trackType}|${profileId}|${showKey}` key in `playback_tracks` via the hook in `tv/vega/src/platform/rememberedTracks.ts` — SavedPlaybackTrack match/save and caption styling / timing / replay land in the caption-styling thread's `@tuned/shared` helpers, not a second Settings › Captions page.

**Hard player limit:** Amazon's W3C media player in **URL mode** (what Vega uses for Xtream `.ts` live links and flat MP4/MKV; [vega](vega.md)) does not populate `audioTracks` / `textTracks` on the JS side (Amazon Developer Community, 2026-07-21). Embedded MKV text pads are not linked in that pipeline either. So on today's sticks the pickers stay greyed for URL-mode streams. MSE + Shaka would expose tracks, but stays out until someone needs HLS-only providers (same leave-out as patched hls.js). Out-of-band OpenSubtitles is a separate thread.

## Related

- [Vega OS](vega.md), [Samsung TVs](tizen.md), [TV](tv.md), [Player](player.md)
