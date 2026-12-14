// Shared browser helpers for the account, playlists, channels, watch and provider-check pages.
import { access, isMixed } from "../check/verdict.mjs";
import { parseWholeIds } from "./channels/core.mjs";

/** Common refusal messages returned by `/api/account/library` across Playlists, Channels, and Watch. */
export const LIBRARY_REFUSALS = {
    "too many": "Too many changes this hour. Try again later.",
    "too large": "Your backup is too large to change here.",
    busy: "Another device was saving at the same moment. Try again.",
    "signed out": "You're signed out. Sign in again on your account page.",
    unavailable: "Couldn't reach Tuned. Check your connection and try again.",
};

/**
 * Writes a status message into `#id` with `data-tone`. Optionally marks/focuses an invalid field, clears prior
 * invalid markers in a container, or hides the element when empty.
 */
export function tell(id, text, tone = "error", { field = null, clearInvalidIn = null, focusField = false, hideWhenEmpty = false } = {}) {
    const line = document.getElementById(id);
    if (!line) return;
    line.textContent = text ?? "";
    line.dataset.tone = tone;
    if (hideWhenEmpty) line.hidden = !text;
    if (clearInvalidIn) {
        document.querySelectorAll(`${clearInvalidIn} [aria-invalid]`).forEach((el) => el.removeAttribute("aria-invalid"));
    }
    if (field) {
        const target = document.getElementById(field);
        if (!target) return;
        const invalid = Boolean(text) && tone === "error";
        if (clearInvalidIn) {
            if (invalid) {
                target.setAttribute("aria-invalid", "true");
                if (focusField) target.focus();
            }
        } else {
            target.setAttribute("aria-invalid", String(invalid));
            if (invalid && focusField) target.focus();
        }
    }
}

/** Fetches JSON from our own origin, returning `{ http, ...body }` or `{ http: 0, status: "unavailable" }`. */
export async function getJson(url, init) {
    try {
        const res = await fetch(url, { cache: "no-store", credentials: "same-origin", ...init });
        const body = await res.json().catch(() => ({}));
        return { http: res.status, ...body };
    } catch {
        return { http: 0, status: "unavailable" };
    }
}

/** Calls one of our JSON endpoints, returning the parsed body or `{ status: "unavailable" }`. */
export async function callApi(method, path, body) {
    try {
        const res = await fetch(path, {
            method,
            credentials: "same-origin",
            headers: body ? { "Content-Type": "application/json" } : {},
            body: body ? JSON.stringify(body) : undefined,
        });
        return await res.json().catch(() => ({ status: "unavailable" }));
    } catch {
        return { status: "unavailable" };
    }
}

/** Calls `/api/account/library` (POST by default) to read or update the account's backup library. */
export const callLibrary = (body, method = "POST") => callApi(method, "/api/account/library", body);

/**
 * The channel-list copy the Tuned app keeps in the account (`{ body, by }`), or `{ missing }` ("none", "too many",
 * or "error"). Channel ids are 64-bit, so they are read as strings with `parseWholeIds`.
 */
export async function appCopy(playlistId) {
    try {
        const res = await fetch(`/api/account/channels?playlist=${encodeURIComponent(playlistId)}`, {
            cache: "no-store",
            credentials: "same-origin",
        });
        if (!res.ok) {
            const status = (await res.json().catch(() => null))?.status;
            return { missing: res.status === 404 && status === "none" ? "none" : status === "too many" ? "too many" : "error" };
        }
        return { body: parseWholeIds(await res.text()), by: decodeURIComponent(res.headers.get("x-saved-by") ?? "") };
    } catch {
        return { missing: "error" };
    }
}

/** Triggers a browser download of an M3U playlist file. */
export function downloadM3u(name, text) {
    const blob = new Blob([text], { type: "audio/x-mpegurl" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** Fetches a third-party provider URL with a timeout, optional parent AbortSignal, no cookies and no referrer. */
export async function timed(url, init = {}, { ms = 12_000, signal = null } = {}) {
    const ctrl = new AbortController();
    const stop = () => ctrl.abort();
    signal?.addEventListener("abort", stop);
    const timer = setTimeout(stop, ms);
    try {
        return await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", stop);
    }
}

let cachedInsecureOk = null;

/** Whether this browser lets this https page load http (an opaque request to our own http address). */
export async function insecureAllowed({ cache = false, ms = 5000, signal = null } = {}) {
    if (location.protocol !== "https:") return true;
    if (cache && cachedInsecureOk != null) return cachedInsecureOk;
    let ok = false;
    try {
        await timed(`http://${location.host}/check/ping.txt`, { mode: "no-cors" }, { ms, signal });
        ok = true;
    } catch {
        ok = false;
    }
    if (cache) cachedInsecureOk = ok;
    return ok;
}

/**
 * Fetches `url` and, on failure, tries an opaque request to distinguish a missing CORS header from an unreachable
 * server or blocked mixed content.
 */
export async function probe(
    url,
    { ms = 12_000, opaqueMs = ms, signal = null, insecure = null, cacheInsecure = false, checkStatus = false } = {},
) {
    try {
        const res = await timed(url, {}, { ms, signal });
        if (checkStatus && !res.ok) return { how: res.status === 401 || res.status === 403 ? "refused" : "unreachable" };
        return { how: "ok", res };
    } catch {
        if (signal?.aborted) return { how: "stopped" };
        let opaque = false;
        try {
            await timed(url, { mode: "no-cors" }, { ms: opaqueMs, signal });
            opaque = true;
        } catch {
            opaque = false;
        }
        const mixed = isMixed(url, location.protocol);
        const allowHttp = insecure != null ? insecure : mixed ? await insecureAllowed({ cache: cacheInsecure, signal }) : true;
        return { how: access({ cors: false, opaque, mixed, insecureAllowed: allowHttp }), mixed };
    }
}
