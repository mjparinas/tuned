// Shared HTTP helpers for Vercel endpoints (JSON responses, safe JSON body parsing, same-origin checks, error guards,
// cron authorization, and Play seat requests).
import { list, parse } from "./seats.mjs";
import { PRODUCTS } from "./play.mjs";
import { load, save, sha, valid } from "./store.mjs";
import { reportError } from "./sentry.mjs";

/** A JSON response that is never cached by default. */
export const json = (body, status = 200, headers = {}) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** Reads a JSON request body, returning `fallback` when missing or invalid JSON. */
export async function readJsonBody(request, fallback = null) {
    try {
        return (await request.json()) ?? fallback;
    } catch {
        return fallback;
    }
}

/** True when a changing request carries our own Origin header. */
export function sameOrigin(request) {
    const origin = request.headers.get("origin");
    return origin != null && origin === new URL(request.url).origin;
}

/** Runs `work`; any unexpected failure is reported and answered 503 ("try later", never signed out). */
export async function guarded(work, { scope = "http", env, fetcher } = {}) {
    try {
        return await work();
    } catch (error) {
        await reportError(error, scope, env, fetcher);
        return json({ status: "unavailable" }, 503);
    }
}

/**
 * Wraps a Vercel cron GET handler: requires `Authorization: Bearer <CRON_SECRET>`, reports unexpected errors under
 * `scope`, and answers 500 on failure.
 */
export function cronGet(scope, work) {
    return async function GET(request) {
        const secret = process.env.CRON_SECRET;
        if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
            return new Response("Not allowed", { status: 401 });
        }
        try {
            return await work(request);
        } catch (error) {
            await reportError(error, scope);
            return Response.json({ status: "failed" }, { status: 500 });
        }
    };
}

/**
 * Runs `decide(seats, ask, now)` for a checked request and saves what it returns. Any failure on our side or
 * Google's answers 503, which the app takes as "try later" and never as a lock.
 */
export async function seatRequest(request, decide) {
    const raw = await readJsonBody(request);
    const ask = raw ? parse(raw, PRODUCTS) : null;
    if (!ask) return json({ status: "bad request" }, 400);
    return guarded(async () => {
        const purchase = sha(ask.token);
        if (!(await valid(purchase, ask.product, ask.token))) return json({ status: "not purchased" }, 403);
        const outcome = decide(await load(purchase), ask, Date.now());
        if (outcome.allowed === false) return json({ status: "denied" }, 403);
        await save(purchase, outcome.seats);
        return json({ status: outcome.status, devices: list(outcome.seats) });
    });
}
