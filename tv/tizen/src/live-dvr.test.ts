// Premium + provider DVR window: seek and Go live stay on one connection (docs/decisions/tizen.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import { clampLiveSeek, goLivePosition, isBehindLive, parseLiveDuration } from "@tuned/shared/live-window";

test("AVPlay GET_LIVE_DURATION windows drive seek and Go live like Android's Jump to live", () => {
    const window = parseLiveDuration("0|120000");
    assert.ok(window);
    assert.equal(clampLiveSeek(30_000, window), 30_000);
    assert.equal(clampLiveSeek(-1, window), 0);
    assert.equal(isBehindLive(10_000, window), true);
    assert.equal(goLivePosition(window), 119_000);
});

test("raw live without a provider window stays unseekable", () => {
    assert.equal(parseLiveDuration(null), null);
    assert.equal(parseLiveDuration("0|0"), null);
});
