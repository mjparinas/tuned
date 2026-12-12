// POST /api/stripe/webhook: Stripe's events, checked against STRIPE_WEBHOOK_SECRET. Every change is a save keyed
// by Stripe's own ids, so an event Stripe sends twice changes nothing the second time. A new Premium purchase also
// gets the thank-you email, once.
// Subscribe the endpoint to checkout.session.completed, customer.subscription.created, .updated, .deleted and
// charge.refunded.
import { eventChange, signatureValid } from "../../lib/stripe.mjs";
import { entitlement, recordEvent, markRefunded, saveEntitlement, setStripeCustomer } from "../../lib/account-store.mjs";
import { retentionStore, thanksStore } from "../../lib/email-store.mjs";
import { afterEntitlementSaved } from "../../lib/premium-retention.mjs";
import { sendThanks } from "../../lib/premium-thanks.mjs";
import { reportError } from "../../lib/sentry.mjs";

export async function POST(request) {
    const payload = await request.text();
    const ok = signatureValid(
        payload,
        request.headers.get("stripe-signature"),
        process.env.STRIPE_WEBHOOK_SECRET,
        Math.floor(Date.now() / 1000),
    );
    if (!ok) return new Response("bad signature", { status: 400 });
    try {
        const event = JSON.parse(payload);
        const change = eventChange(event);
        if (change) {
            if (change.customer) await setStripeCustomer(change.customer.account, change.customer.id);
            if (change.entitlement) {
                const was = await entitlement(change.entitlement.source, change.entitlement.ref);
                await saveEntitlement(change.entitlement);
                // Once per purchase (lib/premium-thanks.mjs); a failed send throws, so Stripe's retry tries again.
                await sendThanks(change.entitlement, { store: thanksStore });
                // Trial-ending and comeback (lib/premium-retention.mjs); a failed send throws, so Stripe's retry tries again.
                await afterEntitlementSaved(change.entitlement, was, { store: retentionStore });
            }
            if (change.refund) await markRefunded(change.refund.source, change.refund.ref);
            await recordEvent(event.id);
        }
        return new Response("ok");
    } catch (error) {
        // Stripe retries a failed event for three days, so a short outage loses nothing.
        await reportError(error, "stripe/webhook");
        return new Response("try again", { status: 500 });
    }
}
