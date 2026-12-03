// Cache-first playlist open: paint from a local catalogue, then refresh; prune older copies (tv-parity.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import { PLAYLIST_COPIES_KEEP, copiesToDrop, copiesToKeep, playlistOpenPlan } from "./playlist-switch.ts";

test("a saved catalogue opens instantly and refreshes in the background; a new one downloads first", () => {
    assert.deepEqual(playlistOpenPlan(true), { mode: "instant", refresh: "background" });
    assert.deepEqual(playlistOpenPlan(false), { mode: "download", refresh: "first" });
});

test("only the newest KEEP playlist catalogues stay on the device", () => {
    assert.equal(PLAYLIST_COPIES_KEEP, 3);
    const keep = copiesToKeep(["b", "a", "c", "d"]);
    assert.deepEqual([...keep], ["b", "a", "c"]);
    assert.deepEqual(copiesToDrop(["a", "b", "c", "d", "e"], keep).sort(), ["d", "e"]);
    assert.deepEqual(copiesToDrop(["b", "a"], keep), []);
    assert.deepEqual([...copiesToKeep(["only"])], ["only"]);
    assert.deepEqual([...copiesToKeep([])], []);
});
