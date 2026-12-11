// The thank-you email when someone buys Premium (docs/decisions/emails.md). One per purchase, from the Stripe webhook
// or when a device reports a Play purchase the server hasn't seen. It isn't a receipt: no amounts, no invoice; the
// store that took the payment sends that. It is transactional (it answers a purchase), so it goes out even when the
// daily tips are switched off, and it still carries tunedMail's footer: no content provided, unsubscribe from the
// tips, and the postal address.
import { createHash } from "node:crypto";
import { PREMIUM_LIFETIME, PREMIUM_YEARLY } from "./accounts.mjs";
import { SITE, mailReady, sendBatch, tunedMail, unsubscribeUrl } from "./emails.mjs";

const PREMIUM = [PREMIUM_YEARLY, PREMIUM_LIFETIME];
/** Stripe retries an event for three days; a purchase first saved longer ago than this is never thanked for. */
export const THANKS_WINDOW_MS = 3 * 86_400_000;

/**
 * Whether a saved entitlement earns a thank-you: Premium (not extra seats), active, and first saved within the
 * window. The window keeps a renewal or a six-hourly Play recheck of an old purchase from thanking anyone after
 * this ships; the sent marker keeps a retried event from thanking twice.
 */
export function thanksDue({ product, status, createdAt }, now = Date.now()) {
    return PREMIUM.includes(product) && status === "active" && Number.isFinite(createdAt) && now - createdAt < THANKS_WINDOW_MS;
}

/** The email. `source` is "stripe" or "play", which only changes where Premium is managed. */
export function thanksMail({ source, product }, footer) {
    const manage =
        source === "play"
            ? product === PREMIUM_YEARLY
                ? "Your yearly plan renews and is cancelled in the Play Store. Your Tuned account page shows your devices and lets you swap one out."
                : "Your Tuned account page shows your devices and lets you swap one out."
            : product === PREMIUM_YEARLY
              ? "Your Tuned account page shows your devices, your receipts and your yearly plan, where you can change your card or cancel."
              : "Your Tuned account page shows your devices and your receipts, and lets you swap a device out.";
    return tunedMail({
        tier: "premium",
        kicker: "Tuned Premium",
        badge: "premium",
        title: "Thanks for supporting Tuned",
        intro: "You've got Tuned Premium. It keeps Tuned independent, fast and free of ads, and we're grateful. Here's what's yours now:",
        points: [
            "Pause, rewind and record live TV.",
            "Up to six profiles, kids profiles and PINs.",
            "More than one playlist, your own lists and renamed channels.",
            "Follow teams and get alerts before they're on.",
            "Trakt, Simkl, themes and as many downloads as you like.",
        ],
        note: `On every device: open Tuned, go to Settings › Playlists and account › Tuned account and sign in with this account. Premium covers up to 3 devices and turns on by itself on each one. ${manage}`,
        cta: { label: "Open your Tuned account", url: `${SITE}/account` },
        image: { url: `${SITE}/email/premium.jpg`, alt: "Everything Tuned Premium adds", href: `${SITE}/blog/guides/premium/` },
        why: "You're getting this once because this account bought Tuned Premium. It isn't a receipt; the store you paid through sends that.",
        footer,
    });
}

const refKey = (source, ref) => `premium-thanks:${source}:${createHash("sha256").update(String(ref)).digest("hex").slice(0, 24)}`;

/**
 * Sends the thank-you for one saved entitlement, at most once. `store` { createdAt(source, ref), email(account),
 * claim(account, key), release(key) }: claim inserts the sent marker and says whether this call made it, so two
 * deliveries of the same event can't both send. A send that fails gives the marker back and throws, so Stripe's retry
 * tries again. Returns "sent", "skipped" or "not set up".
 */
export async function sendThanks(entitlement, { store, env = process.env, fetcher = fetch, now = Date.now() }) {
    const { source, ref, account, product, status } = entitlement;
    if (!PREMIUM.includes(product) || status !== "active") return "skipped";
    if (!mailReady(env)) return "not set up";
    const createdAt = await store.createdAt(source, ref);
    if (!thanksDue({ product, status, createdAt }, now)) return "skipped";
    const to = await store.email(account);
    if (!to) return "skipped";
    const key = refKey(source, ref);
    if (!(await store.claim(account, key))) return "skipped";
    const unsubscribe = unsubscribeUrl(account, env.EMAIL_SECRET);
    const mail = thanksMail({ source, product }, { unsubscribeUrl: unsubscribe, postalAddress: env.MAIL_POSTAL_ADDRESS });
    let ok = false;
    try {
        ok = await sendBatch([{ account, to, key, mail, unsubscribe }], env, fetcher);
    } finally {
        if (!ok) await store.release(account, key);
    }
    if (!ok) throw new Error("Resend refused the Premium thank-you");
    return "sent";
}
