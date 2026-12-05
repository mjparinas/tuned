import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLogsReport, formatDetails, sendLogsToTuned } from "./diagnostics-report.ts";

test("details never include an email or playlist login", () => {
    const text = formatDetails({
        version: "2.40.0",
        build: "tizen",
        deviceName: "Samsung TV",
        accountSignedIn: true,
        premium: true,
        playlists: 2,
        liveChannels: 100,
    });
    assert.match(text, /Account signed in: yes/);
    assert.doesNotMatch(text, /@/);
    assert.doesNotMatch(text, /password/i);
});

test("buildLogsReport packs the log and details", () => {
    const body = buildLogsReport({
        logLines: ["12:00:00 Player: failed"],
        details: {
            version: "1.0.0",
            build: "vega",
            deviceName: "Fire TV",
            accountSignedIn: false,
            premium: false,
        },
        install: "0123456789abcdef0123456789abcdef",
    });
    assert.equal(body.device.kind, "tv");
    assert.equal(body.device.build, "vega");
    assert.match(body.log, /Player: failed/);
    assert.match(body.details, /Fire TV/);
});

test("sendLogsToTuned posts to /api/report", async () => {
    const posts: { url: string; body: string }[] = [];
    const ok = await sendLogsToTuned(
        async (url, init) => {
            posts.push({ url: String(url), body: String(init?.body ?? "") });
            return { ok: true, status: 200, headers: { get: () => null }, text: async () => "", json: async () => ({}) };
        },
        {
            logLines: ["a"],
            details: { version: "1", build: "tizen", deviceName: "TV", accountSignedIn: false, premium: false },
            base: "https://example.test",
        },
    );
    assert.equal(ok, true);
    assert.equal(posts[0]?.url, "https://example.test/api/report");
    assert.match(posts[0]?.body ?? "", /"log":"a"/);
});
