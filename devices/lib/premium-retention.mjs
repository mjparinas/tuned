// Premium trial-ending and cancel-comeback emails (docs/decisions/emails.md). Fitbod-style empathy before a Stripe
// yearly trial ends; Math Makers-style soft hope and a COMEBACK redeem after Premium lapses. No in-app nags; store
// trials on Play aren't visible to the server yet (premium.md). Transactional like the thank-you: they go out even
// when Daily tips is off, with tunedMail's footer.
import { PREMIUM_YEARLY } from "./accounts.mjs";
import { PREMIUM_PRICE } from "./email-series.mjs";
import { SITE, entitlementMailKey, mailReady, sendOnce, tunedMail, unsubscribeUrl } from "./emails.mjs";

export { mailReady };

/** Redeem under Have a code? on the account page (`lib/comeback-code.mjs`, `seed-comeback-code.sql`). */
export const COMEBACK_CODE = "COMEBACK";
/** Send once when this many whole days are left on a Stripe trial (Melvin, 2026-12-09: Fitbod-style "ends in 2 days"). */
export const TRIAL_NOTICE_DAYS = 2;
const DAY = 86_400_000;

/** Whole days left until `trialEndsAt`, or null when it already ended. */
export function daysUntilTrialEnd(trialEndsAt, now = Date.now()) {
    if (!Number.isFinite(trialEndsAt)) return null;
    const left = trialEndsAt - now;
    if (left <= 0) return null;
    return Math.ceil(left / DAY);
}

/** True when a Stripe yearly trial is in the two-day notice window. */
export function trialEndingDue({ product, status, trialEndsAt }, now = Date.now()) {
    if (product !== PREMIUM_YEARLY || status !== "active" || !trialEndsAt) return false;
    const left = trialEndsAt - now;
    if (left <= 0) return false;
    const lower = (TRIAL_NOTICE_DAYS - 1) * DAY;
    return left <= TRIAL_NOTICE_DAYS * DAY && left > lower;
}

/** True when yearly Premium just lapsed and the account has no other live Premium. */
export function comebackDue(entitlement, was, hasOtherLivePremium, now = Date.now()) {
    if (entitlement.product !== PREMIUM_YEARLY || hasOtherLivePremium) return false;
    const wasLive = was?.status === "active" && (was.expiresAt == null || was.expiresAt > now);
    const lapsed = entitlement.status === "expired" || entitlement.status === "refunded";
    return Boolean(wasLive && lapsed);
}

/** A short greeting from the account name, or "there". */
export function greeting(name) {
    const bit = String(name ?? "")
        .trim()
        .split(/\s+/)[0];
    return bit ? bit.replace(/[^\p{L}\p{N}'-]/gu, "") || "there" : "there";
}

export function trialEndingMail({ who, daysLeft }, footer) {
    const dayWord = daysLeft === 1 ? "day" : "days";
    return tunedMail({
        tier: "premium",
        kicker: "Tuned Premium",
        badge: "premium",
        title: `Your Premium trial ends in ${daysLeft} ${dayWord}`,
        intro: `Hey ${who}, if you haven't explored every Premium tool yet, you're not alone. Tuned makes it easy to pick back up — your playlists and profiles stay put; Premium just unlocks pause and rewind, record, more than one playlist, sync and more.`,
        points: [
            "Pause and rewind live TV, and record from the player or the guide.",
            "More than one playlist, your own lists and renamed channels.",
            "Up to six profiles, kids profiles and PINs.",
            "Follow teams and get alerts, Trakt, Simkl and themes.",
        ],
        note: `Premium is ${PREMIUM_PRICE}, for up to 3 devices. No ads either way.`,
        cta: { label: "Get Tuned Premium", url: `${SITE}/account` },
        image: { url: `${SITE}/email/premium.jpg`, alt: "Everything Tuned Premium adds", href: `${SITE}/account` },
        closing: "— Team Tuned",
        why: `You're getting this because your Tuned Premium yearly trial ends in ${daysLeft} ${dayWord}. Manage the trial in your Tuned account or, on a Play purchase, in the Play Store.`,
        footer,
    });
}

export function cancelComebackMail({ who }, footer) {
    return tunedMail({
        tier: "premium",
        kicker: "Tuned Premium",
        title: "We're sorry to see you go",
        intro: `Hey ${who}, secretly, we hope Tuned still felt like the player that stays out of the way. Would you give Premium another try?`,
        points: [
            "Same seats, same playlists — unlock Premium again when you're ready.",
            `Use code ${COMEBACK_CODE} under Have a code? on your Tuned account, or buy yearly or lifetime there.`,
            `Premium is ${PREMIUM_PRICE}, for up to 3 devices.`,
        ],
        note: `Your comeback code: ${COMEBACK_CODE}`,
        cta: { label: "Redeem offer", url: `${SITE}/account` },
        image: { url: `${SITE}/email/premium.jpg`, alt: "Everything Tuned Premium adds", href: `${SITE}/account` },
        closing: "Cheers!\nFrom Team Tuned",
        why: "You're getting this because Premium on this account recently ended.",
        footer,
    });
}

const sendRetention = ({ account, to, key, mail, env, store, fetcher, errorLabel }) =>
    sendOnce({ account, to, key, mail, env, store, fetcher, batchPrefix: "tuned-retention", errorLabel });

/** After an entitlement row changed: trial-ending and comeback sends, at most once each per purchase. */
export async function afterEntitlementSaved(entitlement, was, { store, env = process.env, fetcher = fetch, now = Date.now() }) {
    const { source, ref, account, product, status, trialEndsAt } = entitlement;
    const to = await store.email(account);
    const name = await store.name(account);
    const who = greeting(name);
    const footer = { unsubscribeUrl: unsubscribeUrl(account, env.EMAIL_SECRET), postalAddress: env.MAIL_POSTAL_ADDRESS };
    const hasOther = await store.hasOtherLivePremium(account, source, ref, now);
    const out = { trial: "skipped", comeback: "skipped" };

    if (trialEndingDue({ product, status, trialEndsAt }, now)) {
        const daysLeft = daysUntilTrialEnd(trialEndsAt, now) ?? TRIAL_NOTICE_DAYS;
        out.trial = await sendRetention({
            account,
            to,
            key: entitlementMailKey("trial-ending", source, ref),
            mail: trialEndingMail({ who, daysLeft }, footer),
            env,
            store,
            fetcher,
            errorLabel: "Premium trial-ending email",
        });
    }
    if (comebackDue(entitlement, was, hasOther, now)) {
        out.comeback = await sendRetention({
            account,
            to,
            key: entitlementMailKey("comeback", source, ref),
            mail: cancelComebackMail({ who }, footer),
            env,
            store,
            fetcher,
            errorLabel: "Premium comeback email",
        });
    }
    return out;
}

/** Cron hook: trial-ending for rows already in the notice window (Stripe trials). */
export async function sendDueTrialEndings({ store, env = process.env, fetcher = fetch, now = Date.now(), limit = 100 }) {
    const rows = await store.trialsInNoticeWindow(now, limit);
    const results = [];
    for (const row of rows) {
        const was = { status: row.status, expiresAt: row.expiresAt, trialEndsAt: row.trialEndsAt };
        const entitlement = {
            source: row.source,
            ref: row.ref,
            account: row.account,
            product: row.product,
            status: row.status,
            trialEndsAt: row.trialEndsAt,
            expiresAt: row.expiresAt,
        };
        results.push({ account: row.account, ...(await afterEntitlementSaved(entitlement, was, { store, env, fetcher, now })) });
    }
    return results;
}
