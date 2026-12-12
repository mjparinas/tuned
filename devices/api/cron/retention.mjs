// GET /api/cron/retention, hourly from Vercel: Premium trial-ending emails Stripe trials in the notice window
// (docs/decisions/emails.md). Stripe webhooks usually send them too; this catches any the webhook missed when
// sending wasn't set up yet. Play's 7-day trial isn't here yet — the server doesn't record trial end dates from Play.
import { retentionStore } from "../../lib/email-store.mjs";
import { mailReady, sendDueTrialEndings } from "../../lib/premium-retention.mjs";
import { reportError } from "../../lib/sentry.mjs";

export async function GET(request) {
    const secret = process.env.CRON_SECRET;
    if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Not allowed", { status: 401 });
    const env = process.env;
    if (!mailReady(env)) return Response.json({ status: "not set up" });
    try {
        const results = await sendDueTrialEndings({ store: retentionStore, env });
        const sent = results.filter((r) => r.trial === "sent").length;
        return Response.json({ status: "ok", checked: results.length, trialSent: sent });
    } catch (error) {
        await reportError(error, "cron/retention");
        return Response.json({ status: "failed" }, { status: 500 });
    }
}
