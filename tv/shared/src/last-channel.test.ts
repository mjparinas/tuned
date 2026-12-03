import assert from "node:assert/strict";
import { test } from "node:test";
import { ChannelTrail, LastChannels, lastChannelKey, resolveStartChannel, startsOnLastChannel } from "./last-channel.ts";
import { MemoryStore } from "./platform.ts";

test("last-channel keys are per playlist and profile", () => {
    assert.equal(lastChannelKey("p1", null), "lastChannel.p1.default");
    assert.equal(lastChannelKey("p1", "kids"), "lastChannel.p1.kids");
    assert.notEqual(lastChannelKey("p1", "a"), lastChannelKey("p2", "a"));
});

test("start on last channel waits for Who's watching", () => {
    assert.equal(startsOnLastChannel({ startOnLastChannel: true, waitingForProfile: false }), true);
    assert.equal(startsOnLastChannel({ startOnLastChannel: true, waitingForProfile: true }), false);
    assert.equal(startsOnLastChannel({ startOnLastChannel: false, waitingForProfile: false }), false);
});

test("resolveStartChannel prefers the saved id when it is still listed", () => {
    const channels = [{ id: "a" }, { id: "b" }, { id: "c" }];
    assert.equal(resolveStartChannel("b", channels)?.id, "b");
    assert.equal(resolveStartChannel("gone", channels)?.id, "a");
    assert.equal(resolveStartChannel(null, channels)?.id, "a");
    assert.equal(resolveStartChannel("a", []), undefined);
});

test("LastChannels remembers per playlist and profile, and migrates a legacy key once", async () => {
    const store = new MemoryStore();
    const last = new LastChannels(store, { prefix: "tuned:", legacyKey: "tuned:lastChannel" });
    await store.set("tuned:lastChannel", "legacy-ch");
    assert.equal(await last.load("current", null), "legacy-ch");
    assert.equal(await store.get("tuned:lastChannel.current.default"), "legacy-ch");
    assert.equal(await store.get("tuned:lastChannel"), null);

    await last.save("current", "kids", "kids-ch");
    assert.equal(await last.load("current", "kids"), "kids-ch");
    assert.equal(await last.load("current", null), "legacy-ch");

    await last.clear("current", "kids");
    assert.equal(await last.load("current", "kids"), null);
    assert.equal(await last.load("current", null), "legacy-ch");
});

test("ChannelTrail keeps previous distinct from current for flip-back", () => {
    const trail = new ChannelTrail();
    assert.equal(trail.open("1"), null);
    assert.equal(trail.open("2"), "1");
    assert.equal(trail.previousId, "1");
    assert.equal(trail.open("2"), "1");
    assert.equal(trail.open("3"), "2");
    trail.clear();
    assert.equal(trail.previousId, null);
    assert.equal(trail.open("4"), null);
});
