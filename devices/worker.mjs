// Tuned's website and API on Cloudflare Workers (docs/decisions/website.md › Cloudflare). Static files come from
// `public/`; this script runs first for `/api/*`, `/review/*` and `/download`, and Cron Triggers call the hourly jobs.
import { bindWorkerEnv } from "./lib/runtime.mjs";
import { importKeys } from "./lib/redis.mjs";
import { RedisStore } from "./redis-do.mjs";
import * as sportsLookup from "./api/sports/lookup.mjs";
import * as sportsContribute from "./api/sports/contribute.mjs";
import * as metadataLookup from "./api/metadata/lookup.mjs";
import * as metadataContribute from "./api/metadata/contribute.mjs";
import * as cronRetention from "./api/cron/retention.mjs";
import * as cronEmails from "./api/cron/emails.mjs";
import * as cronAdmin from "./api/cron/admin.mjs";
import * as backup from "./api/backup.mjs";
import * as authGoogle from "./api/auth/google.mjs";
import * as authApple from "./api/auth/apple.mjs";
import * as authCallback from "./api/auth/callback.mjs";
import * as authToken from "./api/auth/token.mjs";
import * as authSignout from "./api/auth/signout.mjs";
import * as authLink from "./api/auth/link.mjs";
import * as accountWatch from "./api/account/watch.mjs";
import * as accountLogo from "./api/account/logo.mjs";
import * as accountLibrary from "./api/account/library.mjs";
import * as accountCheck from "./api/account/check.mjs";
import * as accountChannels from "./api/account/channels.mjs";
import * as accountCatalog from "./api/account/catalog.mjs";
import * as accountTv from "./api/account/tv.mjs";
import * as accountSeat from "./api/account/seat.mjs";
import * as accountMe from "./api/account/me.mjs";
import * as accountEmail from "./api/account/email.mjs";
import * as accountDevices from "./api/account/devices.mjs";
import * as accountDelete from "./api/account/delete.mjs";
import * as stripeWebhook from "./api/stripe/webhook.mjs";
import * as stripePortal from "./api/stripe/portal.mjs";
import * as stripeCheckout from "./api/stripe/checkout.mjs";
import * as errors from "./api/errors.mjs";
import * as unsubscribe from "./api/email/unsubscribe.mjs";
import * as tvTake from "./api/tv/take.mjs";
import * as tvSend from "./api/tv/send.mjs";
import * as tvKey from "./api/tv/key.mjs";
import * as tvCode from "./api/tv/code.mjs";
import * as seatsDeactivate from "./api/seats/deactivate.mjs";
import * as seatsActivate from "./api/seats/activate.mjs";
import * as reviewPlaylist from "./api/review/playlist.mjs";
import { isReviewPlaylistPath } from "./lib/review-playlist.mjs";
import { pageAssets } from "./lib/canonical-pages.mjs";
import * as report from "./api/report.mjs";
import * as pv from "./api/pv.mjs";
import * as orderRemove from "./api/order/remove.mjs";
import * as orderDevices from "./api/order/devices.mjs";
import * as flags from "./api/flags.mjs";
import * as collect from "./api/collect.mjs";
import * as codesRedeem from "./api/codes/redeem.mjs";
import * as adminAction from "./api/admin/[action].mjs";

export { RedisStore };

const ROUTES = {
    "/api/sports/lookup": sportsLookup,
    "/api/sports/contribute": sportsContribute,
    "/api/metadata/lookup": metadataLookup,
    "/api/metadata/contribute": metadataContribute,
    "/api/cron/retention": cronRetention,
    "/api/cron/emails": cronEmails,
    "/api/cron/admin": cronAdmin,
    "/api/backup": backup,
    "/api/auth/google": authGoogle,
    "/api/auth/apple": authApple,
    "/api/auth/callback": authCallback,
    "/api/auth/token": authToken,
    "/api/auth/signout": authSignout,
    "/api/auth/link": authLink,
    "/api/account/watch": accountWatch,
    "/api/account/logo": accountLogo,
    "/api/account/library": accountLibrary,
    "/api/account/check": accountCheck,
    "/api/account/channels": accountChannels,
    "/api/account/catalog": accountCatalog,
    "/api/account/tv": accountTv,
    "/api/account/seat": accountSeat,
    "/api/account/me": accountMe,
    "/api/account/email": accountEmail,
    "/api/account/devices": accountDevices,
    "/api/account/delete": accountDelete,
    "/api/stripe/webhook": stripeWebhook,
    "/api/stripe/portal": stripePortal,
    "/api/stripe/checkout": stripeCheckout,
    "/api/errors": errors,
    "/api/email/unsubscribe": unsubscribe,
    "/api/tv/take": tvTake,
    "/api/tv/send": tvSend,
    "/api/tv/key": tvKey,
    "/api/tv/code": tvCode,
    "/api/seats/deactivate": seatsDeactivate,
    "/api/seats/activate": seatsActivate,
    "/api/review/playlist": reviewPlaylist,
    "/api/report": report,
    "/api/pv": pv,
    "/api/order/remove": orderRemove,
    "/api/order/devices": orderDevices,
    "/api/flags": flags,
    "/api/collect": collect,
    "/api/codes/redeem": codesRedeem,
};

const CRONS = {
    "5 * * * *": cronAdmin,
    "20 * * * *": cronEmails,
    "35 * * * *": cronRetention,
};

const API_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Strict-Transport-Security": "max-age=63072000",
    "Cache-Control": "no-store",
};

function withApiHeaders(response) {
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(API_HEADERS)) {
        if (!headers.has(key)) headers.set(key, value);
    }
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

const BASE_PAGE = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Strict-Transport-Security": "max-age=63072000",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
};

// Cloudflare Web Analytics injects static.cloudflareinsights.com on the custom domain; Tuned's own /api/pv counter
// stays first. script-src must name the host or the browser blocks it (docs/decisions/security.md).
const SCRIPT_SRC = "script-src 'self' https://static.cloudflareinsights.com";
const CONNECT_CF = "https://cloudflareinsights.com";

/** Same headers `_headers` sets, because `run_worker_first` skips that file. */
function withPageHeaders(pathname, response) {
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(BASE_PAGE)) headers.set(key, value);
    if (pathname.startsWith("/check")) {
        headers.set("X-Robots-Tag", "noindex, nofollow");
        headers.set(
            "Content-Security-Policy",
            `default-src 'self'; ${SCRIPT_SRC}; style-src 'self'; img-src 'self' data:; connect-src 'self' ${CONNECT_CF} * http: https:; media-src 'self' * http: https: blob: data:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
        );
    } else if (pathname.startsWith("/watch")) {
        headers.set("X-Robots-Tag", "noindex, nofollow");
        headers.set(
            "Content-Security-Policy",
            `default-src 'self'; ${SCRIPT_SRC}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: http: https:; connect-src 'self' ${CONNECT_CF} * http: https: https://127.0.0.1:* http://127.0.0.1:*; media-src 'self' * http: https: blob: data: https://127.0.0.1:* http://127.0.0.1:*; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
        );
    } else if (pathname.startsWith("/account/channels")) {
        headers.set(
            "Content-Security-Policy",
            `default-src 'self'; ${SCRIPT_SRC}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: http: https:; connect-src 'self' ${CONNECT_CF} http: https:; media-src 'none'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
        );
    } else {
        headers.set(
            "Content-Security-Policy",
            `default-src 'self'; style-src 'self' 'unsafe-inline'; ${SCRIPT_SRC}; connect-src 'self' ${CONNECT_CF}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`,
        );
    }
    if (pathname.startsWith("/admin")) headers.set("X-Robots-Tag", "noindex, nofollow");
    else if (
        pathname.startsWith("/account") ||
        pathname.startsWith("/tv") ||
        pathname.startsWith("/devices") ||
        pathname.startsWith("/app/") ||
        pathname === "/404.html"
    ) {
        headers.set("X-Robots-Tag", headers.get("X-Robots-Tag") ?? "noindex");
    }
    if (pathname.startsWith("/img/")) headers.set("Cache-Control", "public, max-age=604800");
    // llmstxt.org: agents find /llms.txt from any page, including non-HTML files.
    const describedBy = '</llms.txt>; rel="describedby"';
    const link = headers.get("Link");
    headers.set("Link", link ? `${link}, ${describedBy}` : describedBy);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function redisImport(request) {
    const secret = process.env.CRON_SECRET;
    if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
        return new Response("Not allowed", { status: 401 });
    }
    const body = await request.json().catch(() => null);
    const rows = Array.isArray(body?.rows) ? body.rows : null;
    if (!rows) return Response.json({ status: "bad request" }, { status: 400 });
    const imported = await importKeys(rows);
    return Response.json({ status: "ok", imported });
}

async function dispatch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/download") {
        return Response.redirect("https://play.google.com/store/apps/details?id=com.tunedplayer.app", 302);
    }
    if (isReviewPlaylistPath(url.pathname)) {
        return withApiHeaders(await reviewPlaylist.GET());
    }
    if (url.pathname === "/api/cron/redis-import" && request.method === "POST") {
        return withApiHeaders(await redisImport(request));
    }
    const module = ROUTES[url.pathname] ?? (url.pathname.startsWith("/api/admin/") || url.pathname === "/api/admin" ? adminAction : null);
    if (!module) return null;
    const handler = module[request.method];
    if (typeof handler !== "function") return withApiHeaders(new Response("Method not allowed", { status: 405 }));
    return withApiHeaders(await handler(request));
}

export default {
    async fetch(request, env) {
        bindWorkerEnv(env);
        const incoming = new URL(request.url);
        if (incoming.hostname === "tunedplayer.com") {
            incoming.hostname = "www.tunedplayer.com";
            return Response.redirect(incoming.toString(), 308);
        }
        const handled = await dispatch(request);
        if (handled) return handled;
        const path = new URL(request.url).pathname;
        if (path.startsWith("/api/") || path.startsWith("/review/")) {
            return withApiHeaders(new Response("Not found", { status: 404 }));
        }
        if (env.ASSETS) return withPageHeaders(path, await pageAssets(request, env.ASSETS));
        return new Response("Not found", { status: 404 });
    },

    async scheduled(event, env) {
        bindWorkerEnv(env);
        const job = CRONS[event.cron];
        if (!job?.GET) return;
        const path =
            event.cron === "5 * * * *" ? "/api/cron/admin" : event.cron === "20 * * * *" ? "/api/cron/emails" : "/api/cron/retention";
        const request = new Request(`https://www.tunedplayer.com${path}`, {
            headers: { authorization: `Bearer ${env.CRON_SECRET ?? ""}` },
        });
        await job.GET(request);
    },
};
