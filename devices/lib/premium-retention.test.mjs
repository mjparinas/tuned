import { test } from "node:test";
import assert from "node:assert/strict";
import { PREMIUM_PRICE } from "./email-series.mjs";
import {
    COMEBACK_CODE,
    TRIAL_NOTICE_DAYS,
    afterEntitlementSaved,
    cancelComebackMail,
    comebackDue,
    daysUntilTrialEnd,
    greeting,
    trialEndingDue,
    trialEndingMail,
} from "./premium-retention.mjs";

const footer = { unsubscribeUrl: "https://www.tunedplayer.com/api/email/unsubscribe?a=x&t=y", postalAddress: "1 Example St, Vancouver BC" };
const env = {
    RESEND_API_KEY: "re_test",
    MAIL_FROM: "Tuned <hello@example.com>",
    MAIL_POSTAL_ADDRESS: "1 Example St",
    EMAIL_SECRET: "s".repeat(40),
};
const now = Date.parse("2026-12-09T12:00:00Z");
const trialEnd = now + TRIAL_NOTICE_DAYS * 86_400_000 - 3_600_000;

function memoryStore({ email = "person@example.com", name = "Melvin Parinas", otherPremium = false } = {}) {
    const sent = new Set();
    return {
        sent,
        email: async () => email,
        name: async () => name,
        claim: async (_account, key) => (sent.has(key) ? false : (sent.add(key), true)),
        release: async (_account, key) => void sent.delete(key),
        hasOtherLivePremium: async () => otherPremium,
        trialsInNoticeWindow: async () => [],
    };
}

test("the trial-ending email is empathy, prices and Get Tuned Premium", () => {
    const mail = trialEndingMail({ who: "Melvin", daysLeft: 2 }, footer);
    assert.equal(mail.subject, "Your Premium trial ends in 2 days");
    for (const part of [mail.text, mail.html]) {
        assert.match(part, /not alone/i);
        assert.match(part, /playlists and profiles stay put/i);
        assert.match(part, new RegExp(PREMIUM_PRICE.replace(/\$/g, "\\$")));
        assert.match(part, /3 devices/);
        assert.match(part, /Get Tuned Premium/);
        assert.match(part, /Team Tuned/);
        assert.match(part, /doesn(?:'|&#39;)t provide any channels or content/);
    }
    assert.match(mail.html, /&#9733; Premium/);
    assert.match(mail.html, /\/email\/premium\.jpg/);
});

test("the comeback email apologizes, offers COMEBACK and signs off from the team", () => {
    const mail = cancelComebackMail({ who: "Sam" }, footer);
    assert.equal(mail.subject, "We're sorry to see you go");
    for (const part of [mail.text, mail.html]) {
        assert.match(part, /sorry to see you go/i);
        assert.match(part, /stays out of the way/i);
        assert.match(part, /COMEBACK/);
        assert.match(part, /Have a code/i);
        assert.match(part, /Redeem offer/);
        assert.match(part, /From Team Tuned/);
    }
});

test("trial notice timing uses real days left on a Stripe trial", () => {
    assert.equal(daysUntilTrialEnd(trialEnd, now), 2);
    assert.equal(trialEndingDue({ product: "premium_yearly", status: "active", trialEndsAt: trialEnd }, now), true);
    assert.equal(trialEndingDue({ product: "premium_yearly", status: "active", trialEndsAt: now + 5 * 86_400_000 }, now), false);
    assert.equal(trialEndingDue({ product: "premium_lifetime", status: "active", trialEndsAt: trialEnd }, now), false);
});

test("comeback goes out when yearly Premium lapses and nothing else is live", () => {
    const was = { status: "active", expiresAt: now + 86_400_000 };
    const ended = { product: "premium_yearly", status: "expired", expiresAt: now - 1 };
    assert.equal(comebackDue(ended, was, false, now), true);
    assert.equal(comebackDue(ended, was, true, now), false);
    assert.equal(comebackDue(ended, { status: "expired", expiresAt: now - 1 }, false, now), false);
});

test("greeting uses the first name when it's there", () => {
    assert.equal(greeting("Melvin Parinas"), "Melvin");
    assert.equal(greeting(""), "there");
});

test("retention sends at most once per purchase", async () => {
    const store = memoryStore();
    const fetcher = async () => ({ ok: true });
    const entitlement = {
        source: "stripe",
        ref: "sub_1",
        account: "acct-1",
        product: "premium_yearly",
        status: "active",
        trialEndsAt: trialEnd,
    };
    const first = await afterEntitlementSaved(entitlement, null, { store, env, fetcher, now });
    assert.equal(first.trial, "sent");
    const second = await afterEntitlementSaved(entitlement, null, { store, env, fetcher, now });
    assert.equal(second.trial, "skipped");
    assert.equal(store.sent.size, 1);
});

test("a comeback send gives the marker back when Resend refuses it", async () => {
    const store = memoryStore();
    const fetcher = async () => ({ ok: false });
    const was = { status: "active", expiresAt: now + 1 };
    const ended = {
        source: "stripe",
        ref: "sub_2",
        account: "acct-1",
        product: "premium_yearly",
        status: "expired",
        expiresAt: now - 1,
    };
    await assert.rejects(() => afterEntitlementSaved(ended, was, { store, env, fetcher, now }), /Resend refused/);
    assert.equal(store.sent.size, 0);
});
