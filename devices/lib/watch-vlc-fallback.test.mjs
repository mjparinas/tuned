// Open in VLC when /watch can't play (public/watch/vlc-fallback.mjs, docs/decisions/web.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
    afterHelper,
    DIRECT_FAIL,
    HELPER_AND_DIRECT_FAIL,
    HELPER_CODEC_FAIL,
    HELPER_MISSING,
    HELPER_OPEN_FAIL,
    OFFER_HELPER,
} from "../public/watch/vlc-fallback.mjs";

test("when Helper hands over a stream the browser can't play, Open in VLC is the next step — not another direct try", () => {
    const next = afterHelper("codec");
    assert.equal(next.message, HELPER_CODEC_FAIL);
    assert.match(next.message, /Open it in VLC/);
    assert.equal(next.promoteVlc, true);
    assert.equal(next.tryDirect, false);
    assert.equal(next.retryHelper, false);
});

test("when Helper isn't running or can't open, a direct try may still help, and Open in VLC stays offered", () => {
    assert.deepEqual(afterHelper("missing"), {
        message: HELPER_MISSING,
        promoteVlc: true,
        tryDirect: true,
        retryHelper: true,
    });
    assert.deepEqual(afterHelper("open"), {
        message: HELPER_OPEN_FAIL,
        promoteVlc: true,
        tryDirect: true,
        retryHelper: true,
    });
});

test("the page's other VLC fallback lines stay ready for /watch", () => {
    assert.match(HELPER_AND_DIRECT_FAIL, /open it in VLC/i);
    assert.match(OFFER_HELPER, /open it in VLC/i);
    assert.match(DIRECT_FAIL, /Open it in VLC/);
});
