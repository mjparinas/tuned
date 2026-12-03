// New-episode detection and seen-episode store (Android's seen_episodes / SHOW_SUMMARY newEpisodes).
import assert from "node:assert/strict";
import { test } from "node:test";
import { MemoryStore } from "./platform.ts";
import { episodesWithNew, freshEpisodeIds, newEpisodeCount, SeenEpisodes, seenKey, withShowOpened, type SeenEpisode } from "./seen.ts";

test("a show never opened has nothing new; after opening, only later episodes count", () => {
    const empty: SeenEpisode[] = [];
    assert.equal(newEpisodeCount("show-a", ["1", "2", "3"], empty), 0);
    assert.deepEqual(freshEpisodeIds("show-a", ["1", "2", "3"], empty), []);

    const opened = withShowOpened("show-a", ["1", "2", "3"], empty);
    assert.equal(opened.length, 3);
    assert.equal(newEpisodeCount("show-a", ["1", "2", "3"], opened), 0);
    assert.equal(newEpisodeCount("show-a", ["1", "2", "3", "4", "5"], opened), 2);
    assert.deepEqual(freshEpisodeIds("show-a", ["1", "2", "3", "4", "5"], opened), ["4", "5"]);
    // Another show stays independent.
    assert.equal(newEpisodeCount("show-b", ["9"], opened), 0);
});

test("opening again only adds missing episode ids", () => {
    const first = withShowOpened("s", ["1", "2"], []);
    const again = withShowOpened("s", ["1", "2", "3"], first);
    assert.equal(again.length, 3);
    assert.deepEqual(
        again.map((r) => r.itemId),
        ["1", "2", "3"],
    );
    assert.equal(withShowOpened("s", ["1", "2", "3"], again), again);
});

test("episodesWithNew joins the count and the new line like Android", () => {
    assert.equal(episodesWithNew("12 episodes", "2 new"), "12 episodes · 2 new");
});

test("SeenEpisodes keeps local state, merges remote rows, and maps Android ids", async () => {
    const store = new MemoryStore();
    const box = new SeenEpisodes(store, seenKey("current"));
    await box.load();
    assert.equal(await box.markOpened("harbour", ["e1", "e2"]), true);
    assert.equal(await box.markOpened("harbour", ["e1", "e2"]), false);
    assert.equal(box.newCount("harbour", ["e1", "e2", "e3"]), 1);

    const again = new SeenEpisodes(store, seenKey("current"));
    await again.load();
    assert.equal(again.newCount("harbour", ["e1", "e2", "e3"]), 1);

    assert.equal(
        await again.merge(
            [
                { itemId: "99", showKey: "harbour" },
                { itemId: "e1", showKey: "harbour" },
                { itemId: "42", showKey: "other" },
            ],
            (id) => (id === "99" ? "e3" : id === "42" ? "x1" : null),
        ),
        true,
    );
    assert.equal(again.newCount("harbour", ["e1", "e2", "e3"]), 0);
    assert.equal(again.newCount("other", ["x1", "x2"]), 1);
});
