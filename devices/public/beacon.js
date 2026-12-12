// The website's cookieless counter (docs/decisions/admin.md): one page view per load, and a click for any element
// with data-track="name". Nothing is stored in the browser; the server counts a visitor once a day from a salted hash
// it never keeps. Global Privacy Control is honoured on both sides.
(() => {
    // Cover skeletons on blog cards (docs/decisions/website.md): stop the shimmer once the picture is on screen.
    const markThumb = (img) => img.classList.add("is-loaded");
    for (const img of document.querySelectorAll("img.thumb")) {
        if (img.complete && img.naturalWidth > 0) markThumb(img);
        else {
            img.addEventListener("load", () => markThumb(img), { once: true });
            img.addEventListener("error", () => markThumb(img), { once: true });
        }
    }

    // Script failures on this page go to Sentry through /api/errors (docs/decisions/diagnostics.md#sentry-melvin-2026-12-11):
    // the error's type, its message and where in Tuned's own scripts it happened; the server takes out anything
    // personal. Five a page at most, and only errors from Tuned's own files.
    let errorsLeft = 5;
    const framesFromStack = (stack) =>
        String(stack || "")
            .split("\n")
            .map((line) => /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?\s*$/.exec(line) || /^\s*([^@\s]*)@(.+?):(\d+):(\d+)\s*$/.exec(line))
            .filter(Boolean)
            .map((m) => ({
                function: m[1] || "?",
                filename: m[2],
                lineno: Number(m[3]),
                colno: Number(m[4]),
                in_app: m[2].startsWith(location.origin),
            }))
            .reverse();
    const reportError = (error, kind) => {
        if (errorsLeft-- <= 0 || !error) return;
        const frames = framesFromStack(error.stack);
        if (frames.length && !frames.some((f) => f.in_app)) return;
        const body = JSON.stringify({
            platform: "web",
            kind: "error",
            handled: false,
            where: location.pathname.split("/").slice(0, 3).join("/") || "/",
            environment: location.hostname === "www.tunedplayer.com" ? "production" : "preview",
            device: { family: /Mobi/.test(navigator.userAgent) ? "phone" : "desktop" },
            exceptions: [{ type: error.name || kind, value: error.message || String(error), frames }],
        });
        if (!navigator.sendBeacon?.("/api/errors", new Blob([body], { type: "application/json" })))
            fetch("/api/errors", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(
                () => {},
            );
    };
    addEventListener("error", (e) => reportError(e.error, "Error"));
    addEventListener("unhandledrejection", (e) => reportError(e.reason instanceof Error ? e.reason : null, "UnhandledRejection"));

    if (navigator.globalPrivacyControl || location.pathname.startsWith("/admin")) return;
    const q = new URLSearchParams(location.search);
    const base = {
        path: location.pathname,
        referrer: document.referrer || null,
        utmSource: q.get("utm_source"),
        utmMedium: q.get("utm_medium"),
        utmCampaign: q.get("utm_campaign"),
    };
    const send = (extra) => {
        const body = JSON.stringify({ ...base, ...extra });
        if (!navigator.sendBeacon?.("/api/pv", new Blob([body], { type: "application/json" })))
            fetch("/api/pv", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    };
    send({ kind: "view" });
    document.addEventListener("click", (e) => {
        const el = e.target.closest?.("[data-track]");
        if (el) send({ kind: "click", target: el.dataset.track });
    });
})();
