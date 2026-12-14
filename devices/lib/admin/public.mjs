// The endpoints the app and the website call for the admin's numbers (docs/decisions/admin.md). Each limits how often
// one address may call it (the address kept only hashed, for the hour) and answers 503 on any failure of ours, which
// the app takes as "try later". Over `deps`: { data, redis, env, auth }.
import { cleanBatch, cleanPageView, cleanReport, countryOf, visitorHash } from "./analytics.mjs";
import { flagsFor } from "./flags.mjs";
import { normalizeCode } from "./codes.mjs";
import { cleanReport as cleanError, dsnFor, send } from "../sentry.mjs";
import { guarded as httpGuarded, json, readJsonBody as body, sameOrigin } from "../http.mjs";
import { clientIp as ipOf, overIpLimit } from "../rate-limit.mjs";

const LIMITS = { collect: 120, report: 10, pv: 300, flags: 120, redeem: 10, errors: 60 };

export function publicApi({ data, redis, env = process.env, auth, fetcher = fetch }) {
    const overLimit = (request, what) => overIpLimit(request, `rl:admin-${what}`, LIMITS[what], { redis });
    const guarded = (work) => (request) => httpGuarded(() => work(request), { scope: "public", env, fetcher });

    return {
        /** POST /api/collect from the app: one install's details and a batch of allow-listed events. */
        collect: guarded(async (request) => {
            const batch = cleanBatch(await body(request));
            if (!batch) return json({ status: "bad request" }, 400);
            if (await overLimit(request, "collect")) return json({ status: "too many" }, 429);
            await data.saveBatch(batch, countryOf(request));
            return json({ status: "ok", saved: batch.events.length });
        }),

        /** GET /api/flags?install=<id>: every flag's value for this install. */
        flags: guarded(async (request) => {
            if (await overLimit(request, "flags")) return json({ status: "too many" }, 429);
            const install = new URL(request.url).searchParams.get("install");
            const flags = flagsFor(await data.flagRows(), /^[0-9a-f]{32}$/.test(install ?? "") ? install : null);
            return json({ status: "ok", flags }, 200, { "Cache-Control": "private, max-age=300" });
        }),

        /** POST /api/report from Settings › Report a problem. */
        report: guarded(async (request) => {
            const report = cleanReport(await body(request));
            if (!report) return json({ status: "bad request" }, 400);
            if (await overLimit(request, "report")) return json({ status: "too many" }, 429);
            const id = await data.saveReport(report);
            return json({ status: "ok", id: String(id) });
        }),

        /** POST /api/pv from /beacon.js on the website's pages. Answers 204 either way, so a page never waits on it. */
        pv: guarded(async (request) => {
            const view = cleanPageView(await body(request), request);
            if (!view || !env.ANALYTICS_SECRET) return new Response(null, { status: 204 });
            if (await overLimit(request, "pv")) return new Response(null, { status: 204 });
            const day = new Date().toISOString().slice(0, 10);
            const visitor = visitorHash(ipOf(request), request.headers.get("user-agent") ?? "", day, env.ANALYTICS_SECRET);
            await data.savePageView(view, visitor, countryOf(request));
            return new Response(null, { status: 204 });
        }),

        /**
         * POST /api/errors from the apps and the website's pages: one failure, cleaned and sent on to Sentry
         * (lib/sentry.mjs). Answers 204 either way, so nothing ever waits on it or retries it.
         */
        errors: guarded(async (request) => {
            const report = cleanError(await body(request));
            const dsn = report && dsnFor(report.platform, env);
            if (!dsn || (await overLimit(request, "errors"))) return new Response(null, { status: 204 });
            await send(dsn, report.event, fetcher);
            return new Response(null, { status: 204 });
        }),

        /** POST /api/codes/redeem { code } from the signed-in account page. */
        redeem: guarded(async (request) => {
            if (!sameOrigin(request)) return json({ status: "bad request" }, 400);
            const accountId = await auth.webAccount(request);
            if (!accountId) return json({ status: "signed out" }, 401);
            const code = normalizeCode((await body(request))?.code);
            if (!code) return json({ status: "not found" }, 404);
            if (await overLimit(request, "redeem")) return json({ status: "too many" }, 429);
            const result = await data.redeem(code, accountId);
            return json(result, result.status === "ok" ? 200 : 409);
        }),
    };
}
