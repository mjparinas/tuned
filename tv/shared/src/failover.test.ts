// Live reconnect and backup copies, with core/ChannelCopiesTest.kt's cases and Android's retry rules.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BackupSearch, afterRetries, copyKey, findCopies, MAX_LIVE_RETRIES, reconnectDelayMs, retryLimit, sameRegion } from "./failover.ts";

test("copies of one channel share a key", () => {
    const espn = copyKey("ESPN");
    assert.equal(espn, "espn");
    for (const name of [
        "US| ESPN HD",
        "US| ESPN FHD",
        "|US| ESPN 4K",
        "[US] ESPN (Backup)",
        "ESPN ᴴᴰ",
        "US: ESPN 1080p 60fps",
        "ESPN (B)",
        "ESPN HEVC",
        "US| ESPN 1080 [LIVEEVENT]",
    ]) {
        assert.equal(copyKey(name), espn, name);
    }
});

test("different channels stay apart", () => {
    const espn = copyKey("US| ESPN HD");
    assert.notEqual(espn, copyKey("US| ESPN 2 HD"));
    assert.notEqual(espn, copyKey("US| ESPN News"));
    assert.notEqual(copyKey("UK| Sky Sports Main Event"), copyKey("UK| Sky Sports F1"));
    assert.equal(copyKey("UK| Sky Sports F1 FHD"), "sky sports f1");
    assert.notEqual(copyKey("ABC - News"), copyKey("CBS - News"));
});

test("names with nothing left have no key", () => {
    assert.equal(copyKey("US| HD"), null);
    assert.equal(copyKey("4K"), null);
    assert.equal(copyKey(""), null);
});

test("hq is part of a name", () => {
    assert.equal(copyKey("UK| SKY SPORTS NEWS HQ"), "sky sports news hq");
    assert.notEqual(copyKey("UK| SKY SPORTS NEWS"), copyKey("UK| SKY SPORTS NEWS HQ"));
});

test("copies come from the same country", () => {
    assert.equal(sameRegion("US", "US"), true);
    assert.equal(sameRegion(null, "US"), true);
    assert.equal(sameRegion("UK", "IE"), false);
});

test("retry limit leaves a fresh dead channel quickly when backups are on", () => {
    assert.equal(retryLimit(true, true), 1);
    assert.equal(retryLimit(false, true), MAX_LIVE_RETRIES);
    assert.equal(retryLimit(true, false), MAX_LIVE_RETRIES);
    assert.equal(reconnectDelayMs(1), 1500);
    assert.equal(reconnectDelayMs(5), 7500);
    assert.equal(afterRetries(true, true), "backups");
    assert.equal(afterRetries(true, false), "error");
    assert.equal(afterRetries(false, true), "error");
});

test("findCopies ranks matching channels and skips other regions and names", () => {
    const failed = { id: "1", name: "US| ESPN HD", region: "US" };
    const all = [
        failed,
        { id: "2", name: "US| ESPN FHD", region: "US" },
        { id: "3", name: "US| ESPN 4K", region: "US" },
        { id: "4", name: "UK| ESPN HD", region: "UK" },
        { id: "5", name: "US| ESPN News HD", region: "US" },
        { id: "6", name: "US| ESPN (Backup)", region: "US" },
    ];
    const ids = findCopies(failed, all, {
        now: 1_000_000,
        health: (id) => (id === "6" ? { okAt: 0, deadAt: 999_000 } : { okAt: 0, deadAt: 0 }),
    });
    assert.deepEqual(ids.slice(0, 2).sort(), ["2", "3"].sort());
    assert.ok(ids.includes("6"));
    assert.equal(ids.indexOf("6") > ids.indexOf("2"), true);
    assert.ok(!ids.includes("1"));
    assert.ok(!ids.includes("4"));
    assert.ok(!ids.includes("5"));
    assert.deepEqual(findCopies(failed, all, { backupCopies: false }), []);
});

test("BackupSearch tries each copy once, then gives up", async () => {
    const tried: string[] = [];
    const statuses: ({ at: number; of: number } | null)[] = [];
    let found: string | null = null;
    let gaveUp = false;
    const search = new BackupSearch({
        swapTo: (id) => {
            tried.push(id);
        },
        onStatus: (at) => statuses.push(at),
        onFound: (id) => {
            found = id;
        },
        onGiveUp: () => {
            gaveUp = true;
        },
        timeoutMs: () => 50,
        schedule: (ms, fn) => {
            const t = setTimeout(fn, ms);
            return () => clearTimeout(t);
        },
    });
    assert.equal(search.begin(["a", "b"]), true);
    assert.deepEqual(tried, ["a"]);
    assert.deepEqual(statuses.at(-1), { at: 1, of: 2 });
    search.failCurrent();
    assert.deepEqual(tried, ["a", "b"]);
    search.pictured();
    assert.equal(found, "b");
    assert.equal(search.searching, false);
    assert.equal(statuses.at(-1), null);

    found = null;
    gaveUp = false;
    assert.equal(search.begin(["x"]), true);
    search.failCurrent();
    assert.equal(gaveUp, true);
    assert.equal(search.begin([]), false);
});
