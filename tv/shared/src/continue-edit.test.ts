// Continue watching › Edit and Clear all on the TVs, and keeping them in step with the account both ways.
import assert from "node:assert/strict";
import { test } from "node:test";
import { accountSnapshotKey, dropRemovedElsewhere, removedElsewhere, vodIds } from "./continue-edit.ts";
import { applyListChange, historyFromBackup, parseKeepingIds, stringifyKeepingIds, type HistoryEntry } from "./lists.ts";
import { MemoryStore } from "./platform.ts";
import { WatchProgress } from "./progress.ts";

const big = "-7046029254386353131";

test("removing a title forgets its unfinished episodes and keeps finished ones watched", async () => {
    const wp = new WatchProgress(new MemoryStore(), "progress.t", () => 1000);
    await wp.save("e1", "show", 600, 1800);
    await wp.save("e2", "show", 1800, 1800); // finished
    await wp.save("e3", "show", 300, 1800);
    await wp.save("m1", "m1", 400, 5400);
    const gone = await wp.clearContinue((titleId) => titleId === "show");
    assert.deepEqual(gone.map((w) => w.id).sort(), ["e1", "e3"]);
    assert.deepEqual(
        wp.continueWatching().map((w) => w.titleId),
        ["m1"],
    );
    assert.equal(wp.watched("e2"), true, "a finished episode keeps its check");
});

test("Clear all takes only the tab's unfinished titles", async () => {
    const store = new MemoryStore();
    const wp = new WatchProgress(store, "progress.t", () => 1000);
    await wp.save("m1", "m1", 400, 5400);
    await wp.save("m2", "m2", 5300, 5400); // finished
    await wp.save("e1", "show", 600, 1800);
    const gone = await wp.clearContinue((titleId) => titleId.startsWith("m"));
    assert.deepEqual(
        gone.map((w) => w.id),
        ["m1"],
    );
    assert.deepEqual(
        wp.continueWatching().map((w) => w.id),
        ["e1"],
    );
    assert.equal(wp.watched("m2"), true);
    // Saved, so it stays cleared after the app opens again.
    const again = new WatchProgress(store, "progress.t");
    await again.load();
    assert.equal(again.position("m1"), 0);
    assert.equal(await again.clearContinue(() => true).then((x) => x.length), 1);
});

test("continue_remove takes the rows out of the account, leaving finished and other rows", () => {
    const copy = `{"profiles":[{"id":1,"name":"Melvin","history":[
        {"itemId":${big},"positionMs":60000,"durationMs":3600000,"watchedAt":5},
        {"itemId":12,"positionMs":3500000,"durationMs":3600000,"watchedAt":6},
        {"itemId":13,"positionMs":60000,"durationMs":3600000,"watchedAt":7}]},
        {"id":2,"name":"Kids","history":[{"itemId":${big},"positionMs":60000,"durationMs":3600000,"watchedAt":5}]}]}`;
    const root = parseKeepingIds(copy) as Record<string, unknown>;
    assert.equal(
        applyListChange(root, { op: "continue_remove", profileId: "1", itemIds: [big, "12"] }, 10, () => "1"),
        null,
    );
    const history = historyFromBackup(stringifyKeepingIds(root));
    assert.deepEqual(
        history["1"].map((h) => h.itemId),
        ["13", "12"],
        "the unfinished row goes; the finished one stays watched",
    );
    assert.deepEqual(
        history["2"].map((h) => h.itemId),
        [big],
        "another profile's Continue watching is its own",
    );
    assert.equal(
        applyListChange(root, { op: "continue_remove", profileId: "9", itemIds: [big] }, 10, () => "1"),
        "gone",
    );
});

const row = (itemId: string, positionMs = 60_000, durationMs = 3_600_000): HistoryEntry => ({
    itemId,
    positionMs,
    durationMs,
    watchedAt: 1,
});

test("vodIds leaves out live Recent rows", () => {
    assert.deepEqual(vodIds([row("1"), row("2", 0, 0), row("3", 5000, 0)]), ["1", "3"]);
});

test("removedElsewhere finds rows gone since last time, and nothing on the first look", () => {
    assert.deepEqual(removedElsewhere(null, ["1"]), []);
    assert.deepEqual(removedElsewhere({ profileId: "1", at: 50, ids: ["1", "2", "3"], pending: [{ id: "9", at: 20 }] }, ["2"]), [
        { id: "9", at: 20 },
        { id: "1", at: 50 },
        { id: "3", at: 50 },
    ]);
    // A pending removal that is back in the account (watched again elsewhere) is no longer a removal.
    assert.deepEqual(removedElsewhere({ profileId: "1", at: 50, ids: [], pending: [{ id: "9", at: 20 }] }, ["9"]), []);
});

test("a title removed on the phone leaves the TV, unless the TV watched it since", async () => {
    const store = new MemoryStore();
    let clock = 1000;
    const wp = new WatchProgress(store, "progress.p", () => clock);
    await wp.save("a", "a", 300, 3600);
    await wp.save("b", "b", 300, 3600);
    const local: Record<string, string> = { "1": "a", "2": "b" };
    const localIdOf = (id: string) => local[id] ?? null;
    const sync = (entries: HistoryEntry[]) =>
        dropRemovedElsewhere({ store, key: "progress.p", progress: wp, profileId: "1", entries, localIdOf, now: () => clock });

    // First look: remembers what the account has, removes nothing.
    clock = 2000;
    assert.equal(await sync([row("1"), row("2")]), 0);
    assert.ok(await store.get(accountSnapshotKey("progress.p")));

    // The TV plays "b" again after that look; then the phone removes both.
    clock = 3000;
    await wp.save("b", "b", 900, 3600);
    clock = 4000;
    assert.equal(await sync([]), 1);
    assert.deepEqual(
        wp.continueWatching().map((w) => w.id),
        ["b"],
        "what the TV watched since stays",
    );
});

test("a removal the TV can't match yet waits until it can", async () => {
    const store = new MemoryStore();
    const wp = new WatchProgress(store, "progress.q", () => 1000);
    await wp.save("ep", "show", 300, 1800);
    const local: Record<string, string> = {};
    const sync = (entries: HistoryEntry[], now: number) =>
        dropRemovedElsewhere({
            store,
            key: "progress.q",
            progress: wp,
            profileId: "1",
            entries,
            localIdOf: (id) => local[id] ?? null,
            now: () => now,
        });
    await sync([row("7")], 2000);
    // Removed on the phone while the show's episodes aren't loaded on the TV.
    assert.equal(await sync([], 3000), 0);
    assert.equal(wp.continueWatching().length, 1);
    // The show opens and its episodes are known: the removal lands.
    local["7"] = "ep";
    assert.equal(await sync([], 4000), 1);
    assert.equal(wp.continueWatching().length, 0);
});

test("another account's profile starts afresh rather than removing everything", async () => {
    const store = new MemoryStore();
    const wp = new WatchProgress(store, "progress.r", () => 1000);
    await wp.save("a", "a", 300, 3600);
    const args = { store, key: "progress.r", progress: wp, localIdOf: (id: string) => (id === "1" ? "a" : null), now: () => 2000 };
    await dropRemovedElsewhere({ ...args, profileId: "old", entries: [row("1")] });
    assert.equal(await dropRemovedElsewhere({ ...args, profileId: "new", entries: [] }), 0);
    assert.equal(wp.continueWatching().length, 1);
});

test("forget never touches an entry watched after the given time", async () => {
    const wp = new WatchProgress(new MemoryStore(), "progress.f", () => 500);
    await wp.save("x", "x", 300, 3600);
    assert.equal(await wp.forget(["x"], 100), 0);
    assert.equal(await wp.forget(["x"], 500), 1);
});
