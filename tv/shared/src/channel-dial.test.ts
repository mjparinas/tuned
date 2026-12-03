import assert from "node:assert/strict";
import { test } from "node:test";
import { dialNumber, findByNumber, MAX_DIGITS, rememberChannel, typeDigit } from "./channel-dial.ts";

test("digits gather to at most five, as on Android", () => {
    assert.equal(typeDigit("", 1), "1");
    assert.equal(typeDigit("1", 2), "12");
    assert.equal(typeDigit("12345", 6), "23456");
    assert.equal(typeDigit("99", 0).length, 3);
    assert.equal(MAX_DIGITS, 5);
});

test("a settled dial is a positive number; leading zeros still count", () => {
    assert.equal(dialNumber(""), null);
    assert.equal(dialNumber("0"), null);
    assert.equal(dialNumber("00"), null);
    assert.equal(dialNumber("12"), 12);
    assert.equal(dialNumber("001"), 1);
});

test("findByNumber picks the channel with that playlist number", () => {
    const channels = [
        { id: "a", number: 1 },
        { id: "b", number: 12 },
        { id: "c", number: 3 },
    ];
    assert.equal(findByNumber(channels, 12)?.id, "b");
    assert.equal(findByNumber(channels, 99), null);
});

test("rememberChannel keeps the last distinct live channel for flip back", () => {
    assert.deepEqual(rememberChannel(null, null, "a"), { current: "a", previous: null });
    assert.deepEqual(rememberChannel("a", null, "b"), { current: "b", previous: "a" });
    assert.deepEqual(rememberChannel("b", "a", "b"), { current: "b", previous: "a" });
    assert.deepEqual(rememberChannel("b", "a", "c"), { current: "c", previous: "b" });
});
