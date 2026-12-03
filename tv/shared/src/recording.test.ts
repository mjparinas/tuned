import assert from "node:assert/strict";
import { test } from "node:test";
import { MemoryStore } from "./platform.ts";
import {
    captureLiveTs,
    DEFAULT_RECORDING_PADDING_MINUTES,
    recordingClash,
    recordingKey,
    recordingSlot,
    RecordingsIndex,
    ScheduledRecordings,
    scheduledRecordingsKey,
    slotOf,
    tsFirstPacket,
    TS_PACKET,
} from "./recording.ts";

test("recording windows pad each side and refuse overlaps", () => {
    const a = recordingSlot("1@100", 100_000, 200_000, 2);
    assert.equal(a.from, 100_000 - 2 * 60_000);
    assert.equal(a.until, 200_000 + 2 * 60_000);
    const unknown = recordingSlot("1@0", 0, 0, 0);
    assert.equal(unknown.until - unknown.from, 2 * 60 * 60_000);
    const long = recordingSlot("1@0", 0, 24 * 60 * 60_000, 0);
    assert.equal(long.until - long.from, 6 * 60 * 60_000);
    const b = recordingSlot("2@150", 150_000, 250_000, 0);
    assert.equal(recordingClash([a], b)?.key, a.key);
    assert.equal(recordingClash([a], recordingSlot("2@500_000", 500_000, 600_000, 0)), null);
    assert.equal(DEFAULT_RECORDING_PADDING_MINUTES, 2);
});

test("scheduled recordings persist, clash and surface due windows", async () => {
    const store = new MemoryStore();
    const box = new ScheduledRecordings(store, scheduledRecordingsKey("p1"));
    await box.load(0);
    const news = {
        channelId: "5",
        channelName: "Harbour News",
        channelUrl: "http://tv.example/live/5.ts",
        title: "Evening News",
        start: 60_000,
        stop: 1_860_000,
        paddingMinutes: 0,
    };
    assert.equal(await box.set(news, 0), null);
    assert.equal(box.has("5", 60_000), true);
    assert.equal(recordingKey("5", 60_000), "5@60000");
    const clash = await box.set({ ...news, channelId: "9", title: "Other", start: 90_000, stop: 120_000 }, 0);
    assert.equal(clash?.key, slotOf(news).key);
    assert.equal(box.due(50_000), null);
    assert.equal(box.due(70_000)?.title, "Evening News");
    assert.equal(box.nextFrom(0), 60_000);
    await box.cancel("5", 60_000);
    assert.equal(box.all.length, 0);
    const again = new ScheduledRecordings(store, scheduledRecordingsKey("p1"));
    await again.load(0);
    assert.equal(again.all.length, 0);
});

test("recordings index keeps newest first", async () => {
    const index = new RecordingsIndex(new MemoryStore());
    await index.load();
    await index.upsert({
        id: 1,
        channelId: "1",
        channel: "One",
        title: "A",
        logo: null,
        uri: "rec:1",
        durationMs: 1000,
        bytes: 10,
    });
    await index.upsert({
        id: 2,
        channelId: "2",
        channel: "Two",
        title: null,
        logo: null,
        uri: "rec:2",
        durationMs: 2000,
        bytes: 20,
    });
    assert.deepEqual(
        index.all.map((r) => r.id),
        [2, 1],
    );
    await index.remove(2);
    assert.equal(index.all[0]?.id, 1);
});

test("tsFirstPacket finds a sync-aligned start", () => {
    const packet = (n: number) => {
        const p = new Uint8Array(TS_PACKET);
        p[0] = 0x47;
        p[1] = n;
        return p;
    };
    const junk = new Uint8Array([1, 2, 3, 4, 0x47, 9]);
    const data = new Uint8Array([...junk, ...packet(1), ...packet(2), ...packet(3), ...packet(4)]);
    assert.equal(tsFirstPacket(data), junk.length);
    assert.equal(tsFirstPacket(new Uint8Array(40).fill(0x11)), -1);
});

test("captureLiveTs writes from the first TS packet and stops on abort", async () => {
    const packet = new Uint8Array(TS_PACKET * 4);
    for (let i = 0; i < 4; i++) packet[i * TS_PACKET] = 0x47;
    const prefix = new Uint8Array([1, 2, 3]);
    const body = new Uint8Array([...prefix, ...packet]);
    const written: number[] = [];
    let closed = false;
    const sink = {
        write(chunk: Uint8Array) {
            written.push(chunk.length);
        },
        close() {
            closed = true;
        },
        bytesWritten() {
            return written.reduce((a, b) => a + b, 0);
        },
    };
    const end = await captureLiveTs({
        url: "http://tv.example/live/1.ts",
        until: Date.now() + 60_000,
        sink,
        fetch: async () => ({
            ok: true,
            status: 200,
            headers: { get: () => "video/mp2t" },
            body: null,
            text: async () => "",
            arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
        }),
    });
    assert.equal(end, "stopped");
    assert.equal(closed, true);
    assert.equal(sink.bytesWritten(), body.length - prefix.length);

    const hls = await captureLiveTs({
        url: "http://tv.example/live/1.m3u8",
        until: Date.now() + 60_000,
        sink: {
            write() {},
            close() {},
            bytesWritten: () => 0,
        },
        fetch: async () => ({
            ok: true,
            status: 200,
            headers: { get: () => "application/vnd.apple.mpegurl" },
            body: null,
            text: async () => "#EXTM3U",
            arrayBuffer: async () => new ArrayBuffer(0),
        }),
    });
    assert.equal(hls, "unsupported");
});
