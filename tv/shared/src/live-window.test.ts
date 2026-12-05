import assert from "node:assert/strict";
import { test } from "node:test";
import { clampLiveSeek, goLivePosition, isBehindLive, parseLiveDuration, windowFromSeekable } from "./live-window.ts";

test("parseLiveDuration reads AVPlay's start|end and rejects empty windows", () => {
    assert.deepEqual(parseLiveDuration("1000|61000"), { startMs: 1000, endMs: 61000 });
    assert.equal(parseLiveDuration(""), null);
    assert.equal(parseLiveDuration("0|0"), null);
    assert.equal(parseLiveDuration("abc|def"), null);
    assert.equal(parseLiveDuration("5000"), null);
    assert.equal(parseLiveDuration(undefined), null);
});

test("windowFromSeekable turns HTML5 seekable into milliseconds", () => {
    const seekable = {
        length: 1,
        start: () => 10,
        end: () => 70,
    };
    assert.deepEqual(windowFromSeekable(seekable), { startMs: 10_000, endMs: 70_000 });
    assert.equal(windowFromSeekable({ length: 0, start: () => 0, end: () => 0 }), null);
    assert.equal(windowFromSeekable(null), null);
});

test("behind, clamp and Go live stay inside the window", () => {
    const window = { startMs: 0, endMs: 60_000 };
    assert.equal(isBehindLive(10_000, window), true);
    assert.equal(isBehindLive(58_000, window), false);
    assert.equal(clampLiveSeek(-5_000, window), 0);
    assert.equal(clampLiveSeek(80_000, window), 59_000);
    assert.equal(goLivePosition(window), 59_000);
});
