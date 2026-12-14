// Unit tests for shared backend helpers: rate-limit, http (cronGet, readJsonBody, sameOrigin), OAuth after/then=watch,
// gzipped list unpacking, and sendOnce transactional emails.
import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { clientIp, hitLimit, overIpLimit } from "./rate-limit.mjs";
import { cronGet, readJsonBody, sameOrigin } from "./http.mjs";
import { oauthAfter } from "./auth.mjs";
import { unpackGzippedUpload } from "./shared-lists.mjs";
import { entitlementMailKey, sendOnce } from "./emails.mjs";
import { LIBRARY_REFUSALS } from "../public/account/client.mjs";

function fakeRedis() {
    const counts = new Map();
    const expiries = new Map();
    return {
        counts,
        expiries,
        async command(cmd, key, arg) {
            if (cmd === "INCR") {
                const next = (counts.get(key) ?? 0) + 1;
                counts.set(key, next);
                return next;
            }
            if (cmd === "EXPIRE") {
                expiries.set(key, arg);
                return 1;
            }
            throw new Error(`unexpected ${cmd}`);
        },
    };
}

test("hitLimit increments, sets EXPIRE only on the first hit, and trips past max", async () => {
    const redis = fakeRedis();
    assert.equal(await hitLimit("rl:test:1", 2, { windowSeconds: 900, redis }), false);
    assert.equal(redis.expiries.get("rl:test:1"), 900);
    redis.expiries.delete("rl:test:1");
    assert.equal(await hitLimit("rl:test:1", 2, { windowSeconds: 900, redis }), false);
    assert.equal(redis.expiries.has("rl:test:1"), false);
    assert.equal(await hitLimit("rl:test:1", 2, { windowSeconds: 900, redis }), true);
});

test("overIpLimit hashes the first forwarded IP and enforces the limit", async () => {
    const redis = fakeRedis();
    const req = new Request("https://tunedplayer.com/api/test", {
        headers: { "x-forwarded-for": "203.0.113.5, 10.0.0.1" },
    });
    assert.equal(clientIp(req), "203.0.113.5");
    assert.equal(await overIpLimit(req, "rl:signin", 1, { redis }), false);
    assert.equal(await overIpLimit(req, "rl:signin", 1, { redis }), true);
    const [key] = [...redis.counts.keys()];
    assert.ok(key.startsWith("rl:signin:"));
    assert.ok(!key.includes("203.0.113.5"));
});

test("readJsonBody and sameOrigin handle valid and invalid inputs", async () => {
    const good = new Request("https://tunedplayer.com/api/x", {
        method: "POST",
        headers: { origin: "https://tunedplayer.com" },
        body: JSON.stringify({ a: 1 }),
    });
    assert.equal(sameOrigin(good), true);
    assert.deepEqual(await readJsonBody(good), { a: 1 });

    const bad = new Request("https://tunedplayer.com/api/x", {
        method: "POST",
        headers: { origin: "https://evil.example" },
        body: "not-json",
    });
    assert.equal(sameOrigin(bad), false);
    assert.deepEqual(await readJsonBody(bad, {}), {});
});

test("cronGet enforces CRON_SECRET and maps thrown errors to 500", async () => {
    const prev = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "test-cron-secret";
    try {
        const okHandler = cronGet("cron/test", async () => Response.json({ status: "ok" }));
        const denied = await okHandler(new Request("https://tunedplayer.com/api/cron/test"));
        assert.equal(denied.status, 401);
        const ok = await okHandler(
            new Request("https://tunedplayer.com/api/cron/test", {
                headers: { authorization: "Bearer test-cron-secret" },
            }),
        );
        assert.equal(ok.status, 200);
        assert.deepEqual(await ok.json(), { status: "ok" });

        const failHandler = cronGet("cron/test", async () => {
            throw new Error("boom");
        });
        const failed = await failHandler(
            new Request("https://tunedplayer.com/api/cron/test", {
                headers: { authorization: "Bearer test-cron-secret" },
            }),
        );
        assert.equal(failed.status, 500);
        assert.deepEqual(await failed.json(), { status: "failed" });
    } finally {
        if (prev === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = prev;
    }
});

test("oauthAfter supports then=watch and then=check for both Google and Apple", () => {
    assert.deepEqual(oauthAfter(new URL("https://tunedplayer.com/api/auth/apple?then=watch")), {
        to: "web",
        tv: null,
        then: "watch",
    });
    assert.deepEqual(oauthAfter(new URL("https://tunedplayer.com/api/auth/apple?then=check")), {
        to: "web",
        tv: null,
        then: "check",
    });
    assert.deepEqual(oauthAfter(new URL("https://tunedplayer.com/api/auth/apple?then=evil")), {
        to: "web",
        tv: null,
        then: null,
    });
    assert.equal(oauthAfter(new URL("https://tunedplayer.com/api/auth/apple?app=short")), null);
});

test("unpackGzippedUpload validates gzip envelope and playlist id", () => {
    const valid = gzipSync(JSON.stringify({ v: 1, playlist: "0123456789abcdef", extra: true }));
    const ok = unpackGzippedUpload(valid);
    assert.equal(ok.copy.playlist, "0123456789abcdef");

    assert.deepEqual(unpackGzippedUpload(Buffer.alloc(0)), { error: "bad request" });
    const badId = gzipSync(JSON.stringify({ v: 1, playlist: "not-hex" }));
    assert.deepEqual(unpackGzippedUpload(badId), { error: "bad request" });
});

test("sendOnce claims, sends, and releases on failure", async () => {
    const env = {
        RESEND_API_KEY: "re_test",
        MAIL_FROM: "Tuned <hi@tunedplayer.com>",
        MAIL_POSTAL_ADDRESS: "123 Main St",
        EMAIL_SECRET: "secret",
    };
    const claimed = new Set();
    const store = {
        async claim(_account, key) {
            if (claimed.has(key)) return false;
            claimed.add(key);
            return true;
        },
        async release(_account, key) {
            claimed.delete(key);
        },
    };
    const key = entitlementMailKey("thanks", "stripe", "sub_123");
    assert.match(key, /^premium-thanks:stripe:[0-9a-f]{24}$/);

    // Failure releases the claim and throws.
    await assert.rejects(
        () =>
            sendOnce({
                account: "acc-1",
                to: "a@example.com",
                key,
                mail: { subject: "s", html: "<p>h</p>", text: "t" },
                store,
                env,
                fetcher: async () => new Response("nope", { status: 500 }),
                errorLabel: "test mail",
            }),
        /Resend refused the test mail/,
    );
    assert.equal(claimed.has(key), false);

    // Retry succeeds and holds the claim; second call skips.
    const first = await sendOnce({
        account: "acc-1",
        to: "a@example.com",
        key,
        mail: { subject: "s", html: "<p>h</p>", text: "t" },
        store,
        env,
        fetcher: async () => new Response("{}", { status: 200 }),
        errorLabel: "test mail",
    });
    assert.equal(first, "sent");
    const second = await sendOnce({
        account: "acc-1",
        to: "a@example.com",
        key,
        mail: { subject: "s", html: "<p>h</p>", text: "t" },
        store,
        env,
        fetcher: async () => new Response("{}", { status: 200 }),
        errorLabel: "test mail",
    });
    assert.equal(second, "skipped");
});

test("shared browser LIBRARY_REFUSALS contains common library error messages", () => {
    assert.ok(LIBRARY_REFUSALS["too many"]);
    assert.ok(LIBRARY_REFUSALS.busy);
    assert.ok(LIBRARY_REFUSALS["signed out"]);
    assert.ok(LIBRARY_REFUSALS.unavailable);
});
