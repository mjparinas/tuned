// The app's log (diagnostics.md): backed by `@tuned/shared/log`'s AppLogger, keeping the last 300 scrubbed lines in
// memory for Settings › About.
import type { ReportOptions } from "@tuned/shared/errors";
import { AppLogger } from "@tuned/shared/log";

// The Sentry reporter loads only when something fails, so it stays out of the first-paint chunk (docs/decisions/diagnostics.md).
let reporter: Promise<typeof import("./errors.ts")> | null = null;
function reportError(error: unknown, options: ReportOptions): void {
    if (!reporter) reporter = import("./errors.ts");
    reporter.then(
        (m) => m.errors.report(error, options),
        () => undefined,
    );
}

const logger = new AppLogger({
    formatLine: (_level, tag, scrubbed, now) => `${now.toISOString().slice(11, 19)} ${tag}: ${scrubbed}`,
    onLine: (_level, line) => console.info(line),
});

export function log(tag: string, message: string): void {
    logger.info(tag, message);
}

export const logLines = (): readonly string[] => logger.lines();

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
