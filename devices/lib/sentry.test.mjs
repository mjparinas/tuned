import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanReport, dsnFor, framesFromStack, parseDsn, reportError, scrub, send, serverEvent } from "./sentry.mjs";
import { publicApi } from "./admin/public.mjs";

const DSN = "https://abc123@o1.ingest.us.sentry.io/42";

test("a DSN gives the envelope endpoint and key", () => {
    assert.deepEqual(parseDsn(DSN), { key: "abc123", endpoint: "https://o1.ingest.us.sentry.io/api/42/envelope/", dsn: DSN });
    assert.equal(parseDsn(""), null);
    assert.equal(parseDsn("http://abc@host/42"), null);
    assert.equal(parseDsn("https://host/42"), null);
});

test("scrub takes out addresses, logins, emails, IPs and quoted names", () => {
    const out = scrub(
        'Failed http://prov.example:8080/live/bob/s3cret/123.ts for "Sky Sports 1" user=bob password=hunter2 me@mail.com 10.0.0.2 ' +
            "prov.example.com/get.php?username=x",
    );
    for (const gone of ["prov.example", "bob", "s3cret", "Sky Sports", "hunter2", "me@mail.com", "10.0.0.2"])
        assert.ok(!out.includes(gone), `${gone} in ${out}`);
    assert.match(out, /^Failed <url> for "…"/);
    assert.equal(scrub("ab ".repeat(200)).length, 300);
    assert.equal(scrub(null), "");
});

test("a report becomes a clean Sentry event; unknown fields and platforms are dropped", () => {
    const report = cleanReport(
        {
            platform: "android",
            release: "2.41.0",
            dist: "2041000",
            environment: "github",
            kind: "crash",
            handled: false,
            where: "Player",
            proguardUuid: "0f8c1f2e-1111-4222-8333-944455556666",
            playlist: "http://secret.example/get.php",
            device: { model: "SHIELD Android TV", manufacturer: "NVIDIA", os: "Android", osVersion: "11" },
            exceptions: [
                {
                    type: "java.lang.IllegalStateException",
                    value: "Bad channel 'Fox News' at http://a.example/x",
                    frames: [
                        {
                            module: "com.tunedplayer.app.Player",
                            function: "play",
                            filename: "/data/app/Player.kt?x=1",
                            lineno: 10,
                            in_app: true,
                        },
                    ],
                },
                { type: "java.io.IOException", value: "boom" },
            ],
        },
        1_000_000,
    );
    assert.equal(report.platform, "android");
    const e = report.event;
    assert.equal(e.platform, "java");
    assert.equal(e.level, "fatal");
    assert.equal(e.release, "tuned-android@2.41.0");
    assert.equal(e.tags.handled, "no");
    assert.deepEqual(e.debug_meta, { images: [{ type: "proguard", uuid: "0f8c1f2e-1111-4222-8333-944455556666" }] });
    // Cause first, the thrown one last with the mechanism.
    assert.equal(e.exception.values[0].type, "java.io.IOException");
    const top = e.exception.values[1];
    assert.equal(top.mechanism.handled, false);
    assert.equal(top.stacktrace.frames[0].filename, "Player.kt");
    assert.ok(!JSON.stringify(e).includes("Fox News"));
    assert.ok(!JSON.stringify(e).includes("example"));
    assert.equal(cleanReport({ platform: "server", exceptions: [{ type: "E" }] }), null);
    assert.equal(cleanReport({ platform: "ios", exceptions: [{ type: "E" }] }), null);
    assert.equal(cleanReport({ platform: "web", exceptions: [] }), null);
    assert.equal(cleanReport("nope"), null);
});

test("stacks from V8 and WebKit become frames, oldest first", () => {
    const v8 =
        "TypeError: x\n    at inner (/var/task/lib/a.mjs:3:9)\n    at async outer (file:///var/task/api/b.mjs:7:2)\n    at node:internal/x:1:1";
    const frames = framesFromStack(v8);
    assert.equal(frames.length, 3);
    assert.equal(frames[2].function, "inner");
    assert.equal(frames[0].in_app, false);
    assert.deepEqual(
        framesFromStack("play@http://localhost/app.js:10:5\n@http://localhost/app.js:1:1").map((f) => f.lineno),
        [1, 10],
    );
});

test("a server error keeps its cause chain", () => {
    const error = new Error("outer", { cause: new TypeError("inner from http://x.example/y") });
    const event = serverEvent(error, "auth/google");
    assert.deepEqual(
        event.exception.values.map((v) => v.type),
        ["TypeError", "Error"],
    );
    assert.equal(event.exception.values[0].value, "inner from <url>");
    assert.equal(event.tags.where, "auth/google");
});

test("send posts one envelope and never throws", async () => {
    const calls = [];
    const ok = await send(DSN, { event_id: "e1" }, async (url, init) => {
        calls.push({ url, init });
        return { ok: true };
    });
    assert.equal(ok, true);
    assert.equal(calls[0].url, "https://o1.ingest.us.sentry.io/api/42/envelope/");
    assert.match(calls[0].init.headers["X-Sentry-Auth"], /sentry_key=abc123/);
    const lines = calls[0].init.body.trim().split("\n");
    assert.equal(lines.length, 3);
    assert.equal(JSON.parse(lines[1]).type, "event");
    assert.equal(
        await send(DSN, { event_id: "e2" }, async () => {
            throw new Error("offline");
        }),
        false,
    );
    assert.equal(await send("", { event_id: "e3" }), false);
});

test("reportError sends only with a key, and never throws", async () => {
    const sent = [];
    const fetcher = async (url) => {
        sent.push(url);
        return { ok: true };
    };
    const quiet = console.error;
    console.error = () => {};
    try {
        await reportError(new Error("a"), "x", {}, fetcher);
        assert.equal(sent.length, 0);
        await reportError(new Error("b"), "x", { SENTRY_DSN_WEB: DSN }, fetcher);
        assert.equal(sent.length, 1);
        await reportError(new Error("c"), "x", { SENTRY_DSN_WEB: DSN }, async () => {
            throw new Error("down");
        });
    } finally {
        console.error = quiet;
    }
    assert.equal(dsnFor("tizen", { SENTRY_DSN_TV: DSN }), DSN);
    assert.equal(dsnFor("android", {}), "");
});

test("POST /api/errors forwards a clean report with the platform's key and answers 204", async () => {
    const sent = [];
    let count = 0;
    const redis = { command: async (cmd) => (cmd === "INCR" ? ++count : 1) };
    const api = publicApi({
        data: {},
        redis,
        env: { SENTRY_DSN_TV: DSN },
        auth: {},
        fetcher: async (url, init) => {
            sent.push(JSON.parse(init.body.trim().split("\n")[2]));
            return { ok: true };
        },
    });
    const post = (body) => new Request("https://www.tunedplayer.com/api/errors", { method: "POST", body: JSON.stringify(body) });
    const tv = { platform: "vega", release: "1.2.0", exceptions: [{ type: "TypeError", value: "x is undefined" }] };
    assert.equal((await api.errors(post(tv))).status, 204);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].release, "tuned-vega@1.2.0");
    // No key for Android here: dropped quietly.
    assert.equal((await api.errors(post({ ...tv, platform: "android" }))).status, 204);
    assert.equal((await api.errors(post({ junk: true }))).status, 204);
    assert.equal(sent.length, 1);
    // Over the hourly limit: dropped quietly.
    count = 1000;
    assert.equal((await api.errors(post(tv))).status, 204);
    assert.equal(sent.length, 1);
});
