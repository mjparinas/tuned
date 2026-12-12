// Error reports from the TV apps: stack parsing, the once-per-failure and per-session caps, and the privacy switch.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Fetch, HttpInit } from "./platform.ts";
import { createErrorReporter, exceptionsOf, framesFromStack } from "./errors.ts";

function recorder() {
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    const fetch: Fetch = async (url: string, init?: HttpInit) => {
        sent.push({ url, body: JSON.parse(String(init?.body)) });
        return { ok: true, status: 204, headers: { get: () => null }, text: async () => "", json: async () => ({}) };
    };
    return { sent, fetch };
}

test("framesFromStack reads V8 and JavaScriptCore/Hermes stacks, oldest call first", () => {
    const v8 = framesFromStack("TypeError: x\n    at play (file:///app/main.js:10:4)\n    at file:///app/main.js:1:1");
    assert.deepEqual(
        v8.map((f) => [f.function, f.lineno]),
        [
            ["?", 1],
            ["play", 10],
        ],
    );
    const hermes = framesFromStack("play@index.android.bundle:5:9\nnative@[native code]:0:0");
    assert.equal(hermes.length, 1);
    assert.equal(hermes[0]?.in_app, true);
});

test("exceptionsOf follows causes and copes with thrown non-errors", () => {
    const chain = exceptionsOf(new Error("outer", { cause: new TypeError("inner") }));
    assert.deepEqual(
        chain.map((e) => e.type),
        ["Error", "TypeError"],
    );
    assert.deepEqual(exceptionsOf("just text"), [{ type: "Error", value: "just text", frames: [] }]);
});

test("a reporter posts each failure once to /api/errors, at most ten a session", async () => {
    const { sent, fetch } = recorder();
    const reporter = createErrorReporter({ fetch, platform: "tizen", release: "2.41.0", base: "https://t.example/" });
    const error = new Error("boom");
    reporter.report(error, { where: "Guide" });
    reporter.report(error, { where: "Guide" });
    await Promise.resolve();
    assert.equal(sent.length, 1);
    assert.equal(sent[0]?.url, "https://t.example/api/errors");
    assert.equal(sent[0]?.body.platform, "tizen");
    assert.equal(sent[0]?.body.where, "Guide");
    for (let i = 0; i < 20; i++) reporter.report(new Error(`e${i}`));
    assert.equal(sent.length, 10);
});

test("nothing is sent while reports are switched off, and a failed send is dropped", async () => {
    let on = false;
    const { sent, fetch } = recorder();
    const reporter = createErrorReporter({ fetch, platform: "vega", release: "1", enabled: () => on });
    reporter.report(new Error("a"));
    assert.equal(sent.length, 0);
    on = true;
    reporter.report(new Error("a"));
    assert.equal(sent.length, 1);
    const failing = createErrorReporter({ fetch: () => Promise.reject(new Error("offline")), platform: "vega", release: "1" });
    assert.doesNotThrow(() => failing.report(new Error("b")));
});

test("watch reports uncaught errors and rejections from a window", () => {
    const { sent, fetch } = recorder();
    const listeners = new Map<string, (e: unknown) => void>();
    const reporter = createErrorReporter({ fetch, platform: "tizen", release: "1" });
    reporter.watch({ addEventListener: (type, listener) => listeners.set(type, listener) });
    listeners.get("error")?.({ error: new RangeError("deep") });
    listeners.get("unhandledrejection")?.({ reason: new Error("rejected") });
    assert.deepEqual(
        sent.map((s) => [s.body.kind, s.body.handled]),
        [
            ["crash", false],
            ["error", false],
        ],
    );
});
