import assert from "node:assert/strict";
import { test } from "node:test";
import {
    afterFailure,
    afterOk,
    afterPlayFailure,
    blameOnPlay,
    classify,
    firstUri,
    hideChange,
    HIDE_AFTER,
    isPlaceholder,
    isPlaylist,
    isText,
    keep,
    MIN_APART_MS,
    recordHidden,
    ScanEngine,
    type ScanFailure,
    type ScanIo,
    type ScanServer,
} from "./channel-scan.ts";

const ts = (() => {
    const bytes = new Uint8Array(376);
    for (let i = 0; i < bytes.length; i++) bytes[i] = i % 188 === 0 ? 0x47 : 0x00;
    return bytes;
})();

const enc = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));

test("a stream that sends video works", () => {
    assert.equal(classify(200, ts, false, false), null);
    assert.equal(classify(200, enc("#EXTM3U\n#EXTINF:10,\nseg1.ts\n"), false, false), null);
    assert.equal(classify(200, ts, true, false), null);
});

test("clear failures are named", () => {
    assert.equal(classify(404, new Uint8Array(0), false, false), "HTTP");
    assert.equal(classify(502, new Uint8Array(0), false, false), "HTTP");
    assert.equal(classify(200, new Uint8Array(0), false, false), "NO_DATA");
    assert.equal(classify(200, new Uint8Array(0), true, false), "TIMEOUT");
    assert.equal(classify(null, new Uint8Array(0), true, false), "TIMEOUT");
    assert.equal(classify(null, new Uint8Array(0), false, true), "CONNECTION");
    assert.equal(classify(200, enc("<html><body>Stream not found</body></html>"), false, false), "NOT_VIDEO");
});

test("login and connection limit answers are the account's", () => {
    for (const code of [401, 403, 429, 458]) {
        assert.equal(classify(code, new Uint8Array(0), false, false), "ACCOUNT");
    }
});

test("text and playlists are told", () => {
    assert.equal(isText(enc('{"error":"x"}')), true);
    assert.equal(isText(ts), false);
    assert.equal(isPlaylist(new Uint8Array([0xef, 0xbb, 0xbf, ...enc("#EXTM3U\n")])), true);
});

test("firstUri resolves against the playlist", () => {
    const base = "http://host:8080/live/u/p/123.m3u8?token=abc";
    assert.equal(firstUri("#EXTM3U\n#EXTINF:10,\nseg-1.ts\n", base), "http://host:8080/live/u/p/seg-1.ts");
    assert.equal(firstUri("#EXTM3U\n/hls/x.ts", base), "http://host:8080/hls/x.ts");
    assert.equal(firstUri("#EXTM3U\nhttps://cdn/a.ts", base), "https://cdn/a.ts");
    assert.equal(firstUri("#EXTM3U\n#EXT-X-ENDLIST\n", base), null);
});

test("a channel is hidden only after failing in two separate scans", () => {
    const hour = 60 * 60_000;
    const once = afterFailure(null, "HTTP", 0);
    assert.equal(once.failures, 1);
    assert.equal(once.kept, false);
    assert.ok(once.failures < HIDE_AFTER);
    const soon = afterFailure(once, "HTTP", hour);
    assert.equal(soon.failures, 1);
    const twice = afterFailure(soon, "TIMEOUT", 7 * hour);
    assert.equal(twice.failures, 2);
    assert.equal(twice.reason, "TIMEOUT");
    assert.ok(!twice.kept && twice.failures >= HIDE_AFTER);
});

test("playing again brings a channel back", () => {
    const hidden = { failures: 2, firstFailAt: 1, lastFailAt: 2, lastOkAt: 0, reason: "HTTP" as const, kept: false };
    const back = afterOk(hidden, 10);
    assert.equal(back.failures, 0);
    assert.equal(back.lastOkAt, 10);
    assert.equal(hideChange(hidden, back), "RESTORED");
});

test("hideChange tracks newly hidden and restored", () => {
    const once = afterFailure(null, "HTTP", 0);
    assert.equal(hideChange(null, once), "NONE");
    assert.equal(recordHidden(once), false);
    const twice = afterFailure(once, "HTTP", MIN_APART_MS);
    assert.equal(recordHidden(twice), true);
    assert.equal(hideChange(once, twice), "HIDDEN");
    assert.equal(hideChange(twice, twice), "NONE");
});

test("a channel shown again by hand is never hidden by a scan", () => {
    const kept = keep({ failures: 3, firstFailAt: 1, lastFailAt: 2, lastOkAt: 0, reason: "HTTP", kept: false });
    const later = afterFailure(afterFailure(kept, "HTTP", 0), "HTTP", MIN_APART_MS);
    assert.equal(later.failures, 2);
    assert.equal(later.kept, true);
});

test("a channel is blamed in the player only when everything else works", () => {
    assert.equal(blameOnPlay(true, "UP", true), true);
    assert.equal(blameOnPlay(true, "UNKNOWN", true), true);
    assert.equal(blameOnPlay(false, "UP", true), false);
    assert.equal(blameOnPlay(true, "DOWN", true), false);
    assert.equal(blameOnPlay(true, "BUSY", true), false);
    assert.equal(blameOnPlay(true, "UP", false), false);
});

test("a confirmed player failure hides at once unless kept", () => {
    const hid = afterPlayFailure(null, 5);
    assert.ok(hid.failures >= HIDE_AFTER);
    assert.equal(hid.reason, "PLAYBACK");
    const kept = afterPlayFailure(keep(null), 5);
    assert.equal(kept.kept, true);
});

test("empty event placeholders are named", () => {
    assert.equal(isPlaceholder("- NO EVENT STREAMING - | 8K"), true);
    assert.equal(isPlaceholder("NO LIVE EVENT | PPV 12"), true);
    assert.equal(isPlaceholder("UFC 312 Fight Night"), false);
});

class FakeIo implements ScanIo {
    clock = 0;
    internet: () => boolean = () => true;
    serverFn: () => ScanServer = () => "UP";
    streamsDown = false;
    streamsDownAfter = Number.MAX_SAFE_INTEGER;
    readonly dead = new Set<string>();
    readonly probed: string[] = [];
    readonly ok: string[] = [];
    readonly failures: string[] = [];

    constructor(dead: string[] = []) {
        for (const id of dead) this.dead.add(id);
    }

    now() {
        return this.clock;
    }

    async probe(id: string): Promise<ScanFailure | null> {
        this.clock += 1_000;
        this.probed.push(id);
        const down = this.streamsDown || this.probed.length > this.streamsDownAfter;
        return down || !this.internet() || this.dead.has(id) ? "HTTP" : null;
    }

    async internetUp() {
        return this.internet();
    }

    async server() {
        return this.serverFn();
    }

    async pause(ms: number) {
        this.clock += ms;
    }

    async recordOk(id: string) {
        this.ok.push(id);
    }

    async recordFailure(id: string, _failure: ScanFailure) {
        this.failures.push(id);
    }

    progress() {}
}

test("only the dead channel is blamed", async () => {
    const io = new FakeIo(["3"]);
    const result = await new ScanEngine(io).run(["1", "2", "3", "4"], null);
    assert.equal(result.outcome, "DONE");
    assert.deepEqual(io.failures, ["3"]);
    assert.equal(result.working, 3);
    assert.equal(result.failed, 1);
});

test("a drop in the internet blames no channel", async () => {
    const io = new FakeIo();
    let drops = 2;
    io.internet = () => {
        if (drops > 0 && io.probed.length >= 2) {
            drops--;
            return false;
        }
        return true;
    };
    const result = await new ScanEngine(io).run(["1", "2", "3"], null);
    assert.equal(result.outcome, "DONE");
    assert.deepEqual(io.failures, []);
    assert.deepEqual(io.ok, ["1", "2", "3"]);
});

test("no internet stops the scan", async () => {
    const io = new FakeIo();
    io.internet = () => io.probed.length === 0;
    const result = await new ScanEngine(io).run(["1", "2", "3"], null);
    assert.equal(result.outcome, "NO_INTERNET");
    assert.deepEqual(io.failures, []);
});

test("a server that is down from the start scans nothing", async () => {
    const io = new FakeIo();
    io.serverFn = () => "DOWN";
    const result = await new ScanEngine(io).run(["1", "2", "3"], null);
    assert.equal(result.outcome, "SERVER_DOWN");
    assert.deepEqual(io.probed, []);
});

test("a failure is confirmed by the next channel playing", async () => {
    const io = new FakeIo(["2"]);
    await new ScanEngine(io).run(["1", "2", "3"], null);
    assert.deepEqual(io.failures, ["2"]);
    assert.deepEqual(io.probed, ["1", "2", "3"]);
});

test("a failure at the end is checked against the last channel that played", async () => {
    const io = new FakeIo(["3"]);
    await new ScanEngine(io).run(["1", "2", "3"], null);
    assert.deepEqual(io.failures, ["3"]);
    assert.deepEqual(io.probed, ["1", "2", "3", "2"]);
});

test("when no stream gets through the server is blamed", async () => {
    const io = new FakeIo();
    io.streamsDown = true;
    const result = await new ScanEngine(io).run(["1", "2", "3"], "9");
    assert.equal(result.outcome, "SERVER_DOWN");
    assert.deepEqual(io.failures, []);
});

test("a full account stops the scan", async () => {
    const io = new FakeIo();
    io.serverFn = () => "BUSY";
    const result = await new ScanEngine(io).run(["1", "2"], null);
    assert.equal(result.outcome, "ACCOUNT_BUSY");
    assert.deepEqual(io.probed, []);
});

test("a failure before anything played is looked at again at the end", async () => {
    const io = new FakeIo(["1"]);
    io.serverFn = () => "UNKNOWN";
    const result = await new ScanEngine(io).run(["1", "2", "3"], null);
    assert.equal(result.outcome, "DONE");
    assert.deepEqual(io.failures, ["1"]);
    assert.equal(result.unsure, 0);
});

test("with nothing to compare against no channel is blamed", async () => {
    const io = new FakeIo(["1", "2"]);
    io.serverFn = () => "UNKNOWN";
    const result = await new ScanEngine(io).run(["1", "2"], null);
    assert.deepEqual(io.failures, []);
    assert.equal(result.unsure, 2);
});
