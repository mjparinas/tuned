import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PREMIUM_PRICE } from "./email-series.mjs";
import { THANKS_WINDOW_MS, sendThanks, thanksDue, thanksMail } from "./premium-thanks.mjs";

const footer = { unsubscribeUrl: "https://www.tunedplayer.com/api/email/unsubscribe?a=x&t=y", postalAddress: "1 Example St, Vancouver BC" };
const env = {
    RESEND_API_KEY: "re_test",
    MAIL_FROM: "Tuned <hello@example.com>",
    MAIL_POSTAL_ADDRESS: "1 Example St",
    EMAIL_SECRET: "s".repeat(40),
};
const now = Date.parse("2026-12-05T12:00:00Z");
const bought = { source: "stripe", ref: "pi_123", account: "acct-1", product: "premium_lifetime", status: "active" };

/** An in-memory stand-in for thanksStore: the sent markers as a set, like the table's primary key. */
function memoryStore({ createdAt = now - 1000, email = "person@example.com" } = {}) {
    const sent = new Set();
    return {
        sent,
        createdAt: async () => createdAt,
        email: async () => email,
        claim: async (_account, key) => (sent.has(key) ? false : (sent.add(key), true)),
        release: async (_account, key) => void sent.delete(key),
    };
}

function resend(ok = true) {
    const calls = [];
    const fetcher = async (url, init) => {
        calls.push({ url, init, body: JSON.parse(init.body) });
        return { ok };
    };
    return { calls, fetcher };
}

for (const [source, product] of [
    ["stripe", "premium_lifetime"],
    ["stripe", "premium_yearly"],
    ["play", "premium_lifetime"],
    ["play", "premium_yearly"],
]) {
    test(`the thank-you has every part (${source}, ${product})`, () => {
        const mail = thanksMail({ source, product }, footer);
        assert.equal(mail.subject, "Thanks for supporting Tuned");
        for (const part of [mail.text, mail.html]) {
            assert.match(part, /Thanks for supporting Tuned/);
            assert.match(part, /Pause, rewind and record live TV/);
            assert.match(part, /Settings › Playlists and account › Tuned account/);
            assert.match(part, /Tuned account page/);
            assert.match(part, /doesn(?:'|&#39;)t provide any channels or content/);
            assert.match(part, /1 Example St, Vancouver BC/);
            assert.match(part, /https:\/\/www\.tunedplayer\.com\/account/);
        }
        assert.match(mail.html, /&#9733; Premium/, "the Premium pill");
        assert.match(mail.html, /\/email\/premium\.jpg/);
        assert.match(mail.html, /Unsubscribe from these emails/);
        assert.match(mail.text, /Unsubscribe: https:/);
    });

    test(`the thank-you is not a receipt and names no brand (${source}, ${product})`, () => {
        const { text, html } = thanksMail({ source, product }, footer);
        assert.doesNotMatch(text, /\d+\.\d\d/, "no amount");
        assert.doesNotMatch(text, /github|\bcolor|\bfavorite|\bcenter\b/i, "the word rules");
        for (const part of [text, html]) {
            assert.doesNotMatch(part, /US\$|\$\s?\d|\bUSD\b|\bCAD\b|€|£|a year or|once, for/, "no amount or price");
            assert.ok(!part.includes(PREMIUM_PRICE));
            assert.doesNotMatch(part, /invoice|order number|pi_|sub_|receipt #/i);
            assert.doesNotMatch(part, /\b(ESPN|DAZN|Sky|NHL|NBA|NFL|UFC|CBC|CTV|TSN|BBC|HBO|Netflix|TiviMate|IPTV Smarters)\b/);
        }
    });
}

test("where to manage it follows where it was bought", () => {
    assert.match(thanksMail({ source: "play", product: "premium_yearly" }, footer).text, /Play Store/);
    assert.match(thanksMail({ source: "stripe", product: "premium_yearly" }, footer).text, /cancel/);
    assert.doesNotMatch(thanksMail({ source: "stripe", product: "premium_lifetime" }, footer).text, /Play Store|cancel/);
});

test("its picture exists", () => {
    assert.ok(existsSync(fileURLToPath(new URL("../public/email/premium.jpg", import.meta.url))));
});

test("only a new, active Premium purchase is due", () => {
    assert.ok(thanksDue({ product: "premium_yearly", status: "active", createdAt: now - 1000 }, now));
    assert.ok(!thanksDue({ product: "seat_once", status: "active", createdAt: now - 1000 }, now), "extra seats aren't Premium");
    assert.ok(!thanksDue({ product: "premium_yearly", status: "expired", createdAt: now - 1000 }, now));
    assert.ok(!thanksDue({ product: "premium_yearly", status: "refunded", createdAt: now - 1000 }, now));
    assert.ok(
        !thanksDue({ product: "premium_yearly", status: "active", createdAt: now - THANKS_WINDOW_MS - 1 }, now),
        "an old purchase renewing",
    );
    assert.ok(!thanksDue({ product: "premium_yearly", status: "active", createdAt: null }, now));
});

test("a webhook delivered twice sends once", async () => {
    const store = memoryStore();
    const { calls, fetcher } = resend();
    assert.equal(await sendThanks(bought, { store, env, fetcher, now }), "sent");
    assert.equal(await sendThanks(bought, { store, env, fetcher, now }), "skipped");
    assert.equal(calls.length, 1);
    const [email] = calls[0].body;
    assert.deepEqual(email.to, ["person@example.com"]);
    assert.equal(email.subject, "Thanks for supporting Tuned");
    assert.match(calls[0].init.headers["Idempotency-Key"], /^tuned-series-[0-9a-f]{64}$/);
    assert.ok(email.headers["List-Unsubscribe"]);
    // A different purchase is thanked for on its own.
    assert.equal(await sendThanks({ ...bought, ref: "pi_456" }, { store, env, fetcher, now }), "sent");
    assert.equal(calls.length, 2);
});

test("two deliveries at once send once", async () => {
    const store = memoryStore();
    const { calls, fetcher } = resend();
    const results = await Promise.all([sendThanks(bought, { store, env, fetcher, now }), sendThanks(bought, { store, env, fetcher, now })]);
    assert.deepEqual(results.sort(), ["sent", "skipped"]);
    assert.equal(calls.length, 1);
});

test("a failed send gives the marker back, so the retry sends", async () => {
    const store = memoryStore();
    await assert.rejects(sendThanks(bought, { store, env, fetcher: resend(false).fetcher, now }));
    assert.equal(store.sent.size, 0);
    const { calls, fetcher } = resend();
    assert.equal(await sendThanks(bought, { store, env, fetcher, now }), "sent");
    assert.equal(calls.length, 1);
});

test("nothing is sent for seats, old purchases, no email, or before mail is set up", async () => {
    const { calls, fetcher } = resend();
    assert.equal(await sendThanks({ ...bought, product: "seat_yearly" }, { store: memoryStore(), env, fetcher, now }), "skipped");
    assert.equal(await sendThanks({ ...bought, status: "expired" }, { store: memoryStore(), env, fetcher, now }), "skipped");
    assert.equal(await sendThanks(bought, { store: memoryStore({ createdAt: now - 30 * 86_400_000 }), env, fetcher, now }), "skipped");
    assert.equal(await sendThanks(bought, { store: memoryStore({ email: "" }), env, fetcher, now }), "skipped");
    assert.equal(await sendThanks(bought, { store: memoryStore(), env: { ...env, RESEND_API_KEY: "" }, fetcher, now }), "not set up");
    assert.equal(calls.length, 0);
});

test("the daily-tips switch doesn't stop it (it answers a purchase)", async () => {
    // sendThanks never reads email_prefs: the store it's given has no tips lookup at all.
    const store = memoryStore();
    assert.ok(!("tipsOn" in store));
    const { calls, fetcher } = resend();
    assert.equal(await sendThanks(bought, { store, env, fetcher, now }), "sent");
    assert.equal(calls.length, 1);
});
