// The app's log (diagnostics.md): the last few hundred lines in memory, shown in Settings › About. Callers pass
// text that already went through `redact`; anything that looks like a login in a link is scrubbed again here.
import type { ReportOptions } from "@tuned/shared/errors";

// The Sentry reporter loads only when something fails, so it stays out of the first-paint chunk (docs/decisions/diagnostics.md).
let reporter: Promise<typeof import("./errors.ts")> | null = null;
function reportError(error: unknown, options: ReportOptions): void {
    if (!reporter) reporter = import("./errors.ts");
    reporter.then(
        (m) => m.errors.report(error, options),
        () => undefined,
    );
}

const MAX = 300;
const lines: string[] = [];

const scrub = (text: string) =>
    text
        .replace(/(username|password|token|mac)=[^&\s]*/gi, "$1=•••")
        .replace(/(\/(?:live|movie|series|timeshift))\/[^/\s]+\/[^/\s]+\//gi, "$1/•••/•••/");

export function log(tag: string, message: string): void {
    const line = `${new Date().toISOString().slice(11, 19)} ${tag}: ${scrub(message)}`;
    lines.push(line);
    if (lines.length > MAX) lines.shift();
    console.info(line);
}

export const logLines = (): readonly string[] => lines;

/** Runs `work`, logging and swallowing any failure, so a background job can never take the app down. */
export async function safely<T>(tag: string, work: () => Promise<T>, fallback: T): Promise<T> {
    try {
        return await work();
    } catch (error) {
        log(tag, `Failed: ${String((error as Error)?.message ?? error)}`);
        reportError(error, { where: tag });
        return fallback;
    }
}

window.addEventListener?.("error", (e) => log("Crash", String(e.message)));
window.addEventListener?.("error", (e) =>
    reportError(e.error ?? new Error(String(e.message)), { handled: false, kind: "crash", where: "window" }),
);
window.addEventListener?.("unhandledrejection", (e) =>
    reportError((e as PromiseRejectionEvent).reason, { handled: false, where: "promise" }),
);
window.addEventListener?.("unhandledrejection", (e) =>
    log("Crash", String((e as PromiseRejectionEvent).reason?.message ?? (e as PromiseRejectionEvent).reason)),
);
