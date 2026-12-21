// Error reports to Sentry (docs/decisions/diagnostics.md#sentry-melvin-2026-12-11), with no Sentry SDK: the server's
// own failures, and the Android app's, the TV apps' and the website's through POST /api/errors, which cleans each one
// and sends it on with that platform's key. The keys live only on the Worker (SENTRY_DSN_WEB, SENTRY_DSN_ANDROID,
// SENTRY_DSN_TV); without one, that platform's reports are dropped. Nothing personal goes: no addresses (an
// address can carry a login or name a provider), no login-shaped text, no quoted names, no IP and no account.

const PLATFORMS = {
    web: "SENTRY_DSN_WEB",
    server: "SENTRY_DSN_WEB",
    android: "SENTRY_DSN_ANDROID",
    tizen: "SENTRY_DSN_TV",
    vega: "SENTRY_DSN_TV",
};
const MAX_EXCEPTIONS = 5;
const MAX_FRAMES = 60;
const MAX_TEXT = 300;
const SEND_TIMEOUT_MS = 2500;

/** The parts of a DSN (`https://<key>@<host>/<project>`) needed to send, or null. */
export function parseDsn(dsn) {
    try {
        const url = new URL(String(dsn ?? "").trim());
        const project = url.pathname.replace(/^\/+|\/+$/g, "");
        if (!url.username || !/^\d+$/.test(project) || url.protocol !== "https:") return null;
        return { key: url.username, endpoint: `https://${url.host}/api/${project}/envelope/`, dsn: url.href.replace(/\/$/, "") };
    } catch {
        return null;
    }
}

/**
 * Takes anything personal out of a line of error text: every address becomes `<url>` (keeping nothing of it), then
 * e-mail addresses, Xtream-style `username=`/`password=`/`token=` pairs, long hex or base64 runs, and anything in quotes
 * (where channel, film and playlist names end up) are masked.
 */
export function scrub(text, max = MAX_TEXT) {
    if (text == null) return "";
    return String(text)
        .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>)]+/gi, "<url>")
        .replace(/\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?::\d+)?\/[^\s"'<>)]*/gi, "<url>")
        .replace(/[^\s@"'<>]+@[^\s@"'<>]+\.[a-z]{2,}/gi, "<email>")
        .replace(/\b(user(?:name)?|pass(?:word)?|token|key|mac|auth|secret|code)\s*[=:]\s*[^\s&,;]+/gi, "$1=•••")
        .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "<ip>")
        .replace(/\b[0-9a-f]{24,}\b/gi, "•••")
        .replace(/\b[A-Za-z0-9+/_-]{32,}={0,2}/g, "•••")
        .replace(/"[^"\n]{1,200}"|“[^”\n]{1,200}”|‘[^’\n]{1,200}’|«[^»\n]{1,200}»/g, '"…"')
        .replace(/'[^'\n]{2,200}'(?=[\s.,;:)\]]|$)/g, "'…'")
        .slice(0, max);
}

const word = (value, max = 80) => {
    const text = String(value ?? "").trim();
    return /^[\w .:/@+()-]{1,200}$/.test(text) ? text.slice(0, max) : undefined;
};
const whole = (value) => (Number.isInteger(value) && value >= 0 && value < 1e7 ? value : undefined);
const hex = (value, length) =>
    typeof value === "string" && new RegExp(`^[0-9a-f-]{${length}}$`, "i").test(value) ? value.toLowerCase() : undefined;

/** A file name without the path or query that could carry an address; module and function names are kept. */
function fileOf(value) {
    const text = String(value ?? "");
    if (!text) return undefined;
    const name = text.split(/[?#]/)[0].split(/[\\/]/).pop();
    return word(name, 120);
}

function cleanFrame(frame) {
    if (!frame || typeof frame !== "object") return null;
    const out = {
        function: word(frame.function, 160),
        module: word(frame.module, 160),
        filename: fileOf(frame.filename),
        lineno: whole(frame.lineno),
        colno: whole(frame.colno),
        in_app: frame.in_app === true ? true : frame.in_app === false ? false : undefined,
    };
    return out.function || out.module || out.filename ? out : null;
}

function cleanException(exception) {
    if (!exception || typeof exception !== "object") return null;
    const type = word(exception.type, 160) ?? "Error";
    const frames = (Array.isArray(exception.frames) ? exception.frames : []).slice(-MAX_FRAMES).map(cleanFrame).filter(Boolean);
    return {
        type,
        value: scrub(exception.value),
        module: word(exception.module, 160),
        stacktrace: frames.length ? { frames } : undefined,
    };
}

/**
 * A report from an app or a page, checked and cleaned into a Sentry event, or null when it isn't one. Frames run
 * oldest call first, as Sentry wants them. Only the fields listed here are read; anything else is dropped.
 */
export function cleanReport(body, now = Date.now()) {
    if (!body || typeof body !== "object") return null;
    const platform = word(body.platform, 20);
    if (!platform || !(platform in PLATFORMS) || platform === "server") return null;
    const exceptions = (Array.isArray(body.exceptions) ? body.exceptions : []).slice(0, MAX_EXCEPTIONS).map(cleanException).filter(Boolean);
    if (!exceptions.length) return null;
    const kind = ["crash", "error", "freeze"].includes(body.kind) ? body.kind : "error";
    const device = body.device && typeof body.device === "object" ? body.device : {};
    const release = word(body.release, 40);
    const proguard = hex(body.proguardUuid, 36);
    const event = {
        event_id: crypto.randomUUID().replaceAll("-", ""),
        timestamp: Math.round((Number.isFinite(body.time) && Math.abs(body.time - now) < 7 * 864e5 ? body.time : now) / 1000),
        platform: platform === "android" ? "java" : "javascript",
        level: kind === "crash" ? "fatal" : "error",
        release: release ? `tuned-${platform}@${release}` : undefined,
        dist: word(body.dist, 20),
        environment: word(body.environment, 20) ?? "production",
        tags: {
            kind,
            where: word(body.where, 40),
            store: word(body.store, 20),
            handled: body.handled === false ? "no" : "yes",
        },
        contexts: {
            device: { model: word(device.model, 60), manufacturer: word(device.manufacturer, 40), family: word(device.family, 20) },
            os: { name: word(device.os, 30), version: word(device.osVersion, 30) },
        },
        exception: {
            // Sentry reads the list oldest first: the cause before what wrapped it.
            values: exceptions
                .map((e, i) => ({ ...e, mechanism: i === 0 ? { type: kind, handled: body.handled !== false } : undefined }))
                .reverse(),
        },
        debug_meta: proguard ? { images: [{ type: "proguard", uuid: proguard }] } : undefined,
    };
    return { platform, event };
}

/** The server's own failure as a Sentry event, the same shape as [cleanReport]'s. */
export function serverEvent(error, where, now = Date.now()) {
    const chain = [];
    for (let e = error, depth = 0; e && depth < MAX_EXCEPTIONS; e = e.cause, depth++) {
        chain.push(
            cleanException({
                type: e?.name ?? typeof e,
                value: e?.message ?? String(e),
                frames: framesFromStack(e?.stack),
            }),
        );
    }
    return {
        event_id: crypto.randomUUID().replaceAll("-", ""),
        timestamp: Math.round(now / 1000),
        platform: "node",
        level: "error",
        release:
            (process.env.TUNED_COMMIT ?? process.env.VERCEL_GIT_COMMIT_SHA)
                ? `tuned-web@${String(process.env.TUNED_COMMIT ?? process.env.VERCEL_GIT_COMMIT_SHA).slice(0, 7)}`
                : undefined,
        environment: process.env.TUNED_ENV ?? process.env.VERCEL_ENV ?? "development",
        tags: { kind: "error", where: word(where, 40), handled: "yes" },
        exception: { values: chain.filter(Boolean).reverse() },
    };
}

/**
 * Frames from a V8 or WebKit stack, oldest call first. Lines that aren't frames are skipped. Used for the server's own
 * errors; the browser and TV apps parse theirs the same way before sending ([framesFromStack] in public/beacon.js and
 * `@tuned/shared/errors`).
 */
export function framesFromStack(stack) {
    const frames = [];
    for (const line of String(stack ?? "").split("\n")) {
        const v8 = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?\s*$/.exec(line);
        const webkit = !v8 && /^\s*([^@\s]*)@(.+?):(\d+):(\d+)\s*$/.exec(line);
        const m = v8 || webkit;
        if (!m) continue;
        const file = m[2];
        frames.push({
            function: m[1] || "?",
            filename: file,
            lineno: Number(m[3]),
            colno: Number(m[4]),
            in_app: !/node_modules|node:|internal\//.test(file),
        });
    }
    return frames.reverse();
}

/** Sends one event to the project behind [dsn]. Never throws; false when it didn't arrive. */
export async function send(dsn, event, fetcher = fetch) {
    const target = parseDsn(dsn);
    if (!target || !event) return false;
    const header = JSON.stringify({ event_id: event.event_id, sent_at: new Date().toISOString(), dsn: target.dsn });
    const body = `${header}\n${JSON.stringify({ type: "event" })}\n${JSON.stringify(event)}\n`;
    try {
        const answer = await fetcher(target.endpoint, {
            method: "POST",
            headers: {
                "Content-Type": "application/x-sentry-envelope",
                "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${target.key}, sentry_client=tuned/1.0`,
            },
            body,
            signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        });
        return answer.ok;
    } catch {
        return false;
    }
}

/** The key for a platform's reports, or "" when that platform has none. */
export const dsnFor = (platform, env = process.env) => env[PLATFORMS[platform]] ?? "";

/**
 * Logs a failure of the server's own and sends it to Sentry, waiting at most a moment, so a function that ends
 * right after still sends it. Never throws.
 */
export async function reportError(error, where, env = process.env, fetcher = fetch) {
    console.error(error);
    try {
        const dsn = dsnFor("server", env);
        if (dsn) await send(dsn, serverEvent(error, where), fetcher);
    } catch {
        // Reporting must never be why a request fails.
    }
}
