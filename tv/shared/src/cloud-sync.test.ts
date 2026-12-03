import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { test } from "node:test";
import { backupVersion, decide, fingerprint } from "./cloud-sync.ts";
import type { CryptoLike } from "./platform.ts";

const crypto = webcrypto as unknown as CryptoLike;

test("an empty backup gets this device's copy", () => {
    assert.equal(decide("a", null, null), "push");
});

test("the same copy everywhere does nothing", () => {
    assert.equal(decide("a", "b", "a"), "nothing");
});

test("a new device takes what is already in the backup", () => {
    assert.equal(decide("fresh", null, "phone"), "pull");
});

test("only this device changed so it sends", () => {
    assert.equal(decide("new", "old", "old"), "push");
});

test("only the other device changed so this one takes", () => {
    assert.equal(decide("old", "old", "new"), "pull");
});

test("both changed and the newer wins", () => {
    assert.equal(decide("mine", "old", "theirs", 200, 100), "pull");
    assert.equal(decide("mine", "old", "theirs", 100, 200), "push");
});

test("the fingerprint changes with the copy", async () => {
    const one = await fingerprint("same", crypto);
    assert.equal(one, await fingerprint("same", crypto));
    assert.notEqual(one, await fingerprint("other", crypto));
    assert.equal(one, createHash("sha256").update("same").digest("hex"));
});

test("a weak ETag still gives the backup's version", () => {
    assert.equal(backupVersion(null, 'W/"5"'), 5);
    assert.equal(backupVersion(null, '"5"'), 5);
    assert.equal(backupVersion("7", 'W/"5"'), 7);
    assert.equal(backupVersion("", 'W/"5"'), 5);
    assert.equal(backupVersion(null, 'W/"619e04087f"'), null);
    assert.equal(backupVersion(null, null), null);
});
