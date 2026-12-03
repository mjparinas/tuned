// Recent channels: cap, newest-first order, merge, and matching items (Android's Live TV Recent chip).
import assert from "node:assert/strict";
import { test } from "node:test";
import { MemoryStore } from "./platform.ts";
import { mergeRecent, recentKey, recentOf, rememberRecent, RecentChannels, RECENT_KEEP } from "./recent.ts";

test("rememberRecent puts the channel first and caps the list", () => {
    const a = rememberRecent([], "c1", 10);
    assert.deepEqual(a, [{ id: "c1", watchedAt: 10 }]);
    const b = rememberRecent(a, "c2", 20);
    assert.deepEqual(
        b.map((w) => w.id),
        ["c2", "c1"],
    );
    const again = rememberRecent(b, "c1", 30);
    assert.deepEqual(
        again.map((w) => [w.id, w.watchedAt]),
        [
            ["c1", 30],
            ["c2", 20],
        ],
    );
    const many = Array.from({ length: RECENT_KEEP + 5 }, (_, i) => ({ id: `c${i}`, watchedAt: i }));
    assert.equal(rememberRecent(many, "new", 999, 3).length, 3);
    assert.deepEqual(
        rememberRecent(many, "new", 999, 3).map((w) => w.id),
        ["new", "c0", "c1"],
    );
});

test("mergeRecent keeps the newer watch time per id", () => {
    const local = [
        { id: "a", watchedAt: 5 },
        { id: "b", watchedAt: 3 },
    ];
    const remote = [
        { id: "b", watchedAt: 8 },
        { id: "c", watchedAt: 1 },
        { id: "a", watchedAt: 4 },
    ];
    assert.deepEqual(
        mergeRecent(local, remote).map((w) => [w.id, w.watchedAt]),
        [
            ["b", 8],
            ["a", 5],
            ["c", 1],
        ],
    );
});

test("recentOf returns matching items newest first", () => {
    const items = [
        { id: "a", name: "A" },
        { id: "b", name: "B" },
        { id: "c", name: "C" },
    ];
    const watches = [
        { id: "c", watchedAt: 3 },
        { id: "gone", watchedAt: 2 },
        { id: "a", watchedAt: 1 },
    ];
    assert.deepEqual(
        recentOf(items, watches).map((i) => i.id),
        ["c", "a"],
    );
    assert.deepEqual(recentOf(items, []), []);
});

test("RecentChannels persists per key and survives a restart", async () => {
    const store = new MemoryStore();
    let clock = 1000;
    const recent = new RecentChannels(store, recentKey("p1", "me"), () => clock++);
    await recent.load();
    await recent.remember("c1");
    clock = 2000;
    await recent.remember("c2");
    assert.deepEqual(
        recent.all.map((w) => w.id),
        ["c2", "c1"],
    );
    const again = new RecentChannels(store, recentKey("p1", "me"));
    await again.load();
    assert.deepEqual(
        again.all.map((w) => w.id),
        ["c2", "c1"],
    );
    assert.equal((await new RecentChannels(store, recentKey("p2")).load()).length, 0);
    await again.merge([
        { id: "c1", watchedAt: 5000 },
        { id: "c3", watchedAt: 4000 },
    ]);
    assert.deepEqual(
        again.all.map((w) => [w.id, w.watchedAt]),
        [
            ["c1", 5000],
            ["c3", 4000],
            ["c2", 2000],
        ],
    );
});
