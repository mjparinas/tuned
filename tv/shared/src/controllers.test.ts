import assert from "node:assert/strict";
import test from "node:test";
import { LiveReconnectController } from "./failover.ts";
import { CAPTION_LANGUAGES, OpenSubtitlesClient, SubtitleController } from "./opensubtitles.ts";
import { MemoryStore, type Fetch } from "./platform.ts";
import { ScrobbleQueue } from "./services.ts";

test("LiveReconnectController retries before switching to backup copies", async () => {
    const notes: string[] = [];
    const replays: string[] = [];
    const swaps: string[] = [];
    let current = "ch1";
    const ctrl = new LiveReconnectController({
        autoReconnect: () => true,
        backupCopies: () => true,
        timeoutMs: () => 5_000,
        currentChannelId: () => current,
        liveChannels: () => [
            { id: "ch1", name: "US| ESPN HD", group: "Sports", region: "US" },
            { id: "ch2", name: "US| ESPN FHD", group: "Sports", region: "US" },
        ],
        replay: (id) => {
            replays.push(id);
        },
        swapTo: (id) => {
            current = id;
            swaps.push(id);
        },
        onReconnecting: (attempt, of) => notes.push(`retry:${attempt}/${of}`),
        onBackupStatus: (at) => notes.push(at ? `backup:${at.at}/${at.of}` : "backup:clear"),
        onBackupFound: (id) => notes.push(`found:${id}`),
        onBackupGiveUp: () => notes.push("giveup"),
        schedule: (ms, fn) => {
            if (ms < 5_000) {
                queueMicrotask(fn);
                return () => undefined;
            }
            const timer = setTimeout(fn, ms);
            return () => clearTimeout(timer);
        },
    });

    ctrl.reset("ch1");
    // Fresh channel with backupCopies=true gets 1 retry first.
    assert.equal(await ctrl.handleDrop({ id: "ch1", name: "US| ESPN HD", group: "Sports", region: "US" }), true);
    assert.deepEqual(replays, ["ch1"]);
    // Next drop switches to backup copy ch2.
    assert.equal(await ctrl.handleDrop({ id: "ch1", name: "US| ESPN HD", group: "Sports", region: "US" }), true);
    assert.equal(ctrl.searching, true);
    assert.deepEqual(swaps, ["ch2"]);
    ctrl.pictureShown("ch2");
    assert.equal(ctrl.searching, false);
    assert.ok(notes.includes("retry:1/1"));
    assert.ok(notes.includes("found:ch2"));
    ctrl.release();
});

test("ScrobbleQueue serializes events and notifies signed-out services", async () => {
    const order: string[] = [];
    const signedOut: string[] = [];
    const queue = new ScrobbleQueue();
    const media = { type: "movie" as const, title: "Dune", year: 2021 };
    const p1 = queue.send(
        "start",
        media,
        10_000,
        100_000,
        [
            {
                name: "Trakt",
                scrobble: async (ev) => {
                    await new Promise((r) => setTimeout(r, 10));
                    order.push(`trakt:${ev}`);
                    return "ok";
                },
            },
        ],
        (name) => void signedOut.push(name),
    );
    const p2 = queue.send(
        "stop",
        media,
        90_000,
        100_000,
        [
            {
                name: "Trakt",
                scrobble: async (ev) => {
                    order.push(`trakt:${ev}`);
                    return "signed out";
                },
            },
        ],
        (name) => void signedOut.push(name),
    );
    await Promise.all([p1, p2]);
    assert.deepEqual(order, ["trakt:start", "trakt:stop"]);
    assert.deepEqual(signedOut, ["Trakt"]);
});

test("SubtitleController exports CAPTION_LANGUAGES and deduplicates auto-find per session", async () => {
    assert.equal(CAPTION_LANGUAGES[0], "");
    assert.ok(CAPTION_LANGUAGES.includes("en"));
    let searchCalls = 0;
    const fetch: Fetch = async (url) => {
        if (url.includes("/subtitles?")) {
            searchCalls++;
            return {
                ok: true,
                status: 200,
                headers: { get: () => null },
                text: async () => JSON.stringify({ data: [] }),
            };
        }
        return { ok: false, status: 404, headers: { get: () => null }, text: async () => "" };
    };
    const client = new OpenSubtitlesClient({ fetch, store: new MemoryStore(), apiKey: "key", version: "test" });
    const ctrl = new SubtitleController(client);
    const target = { itemId: "m1", name: "Dune", year: 2021 };
    await ctrl.maybeAutoFind(target, { autoSubtitles: true, captionLanguage: "en" });
    await ctrl.maybeAutoFind(target, { autoSubtitles: true, captionLanguage: "en" });
    assert.equal(searchCalls, 1);
});
