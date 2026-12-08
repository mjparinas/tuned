// When /watch can't play a channel in the browser (directly or through Tuned Helper), Open in VLC is the last
// fallback (docs/decisions/web.md). Helper can hand the stream over and the browser still refuse its sound or
// picture; that is not "Helper isn't running", so the page must say so and promote Open in VLC.

/** Tuned Helper opened the stream, but this browser still couldn't play it. */
export const HELPER_CODEC_FAIL =
    "That channel didn't play through Tuned Helper either. The browser may not support its sound or picture. Open it in VLC.";

export const HELPER_MISSING = "Tuned Helper isn't running. Open it from Applications, then try again.";

export const HELPER_OPEN_FAIL = "Tuned Helper couldn't open that channel. Try again, or open it in VLC.";

export const HELPER_AND_DIRECT_FAIL =
    "This browser couldn't play that stream, and neither could Tuned Helper. Check that Tuned Helper is open, or open it in VLC.";

export const OFFER_HELPER = "Your provider blocks web players. Tuned Helper for Mac can play it from your own computer, or open it in VLC.";

export const DIRECT_FAIL =
    "This browser couldn't play that stream. Open it in VLC, or try Channels and guide. Some providers block web players.";

/**
 * What to do after Tuned Helper was tried. `codec` means the helper handed over a stream this browser can't play —
 * skip another direct try (same codecs) and promote Open in VLC. `missing` / `open` may still fall through to a
 * direct try when Helper was first.
 */
export function afterHelper(why) {
    if (why === "codec") return { message: HELPER_CODEC_FAIL, promoteVlc: true, tryDirect: false, retryHelper: false };
    if (why === "missing") return { message: HELPER_MISSING, promoteVlc: true, tryDirect: true, retryHelper: true };
    if (why === "open") return { message: HELPER_OPEN_FAIL, promoteVlc: true, tryDirect: true, retryHelper: true };
    return { message: "", promoteVlc: false, tryDirect: false, retryHelper: false };
}
