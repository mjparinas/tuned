// Error reports from the TV apps to Sentry through Tuned's server (docs/decisions/diagnostics.md#sentry-melvin-2026-12-11):
// POST /api/errors with the error's type, message and stack, which the server cleans (no addresses, logins or names)
// and sends on with the TV project's key. Nothing waits on it: a send failing is dropped. At most MAX_PER_SESSION a
// run, and the same failure only once. Off when Send crash and error reports automatically is off.
// `@tuned/shared/errors`.
import { ACCOUNT_BASE } from "./account.ts";
import type { Fetch } from "./platform.ts";

const MAX_PER_SESSION = 10;
const MAX_FRAMES = 60;

export interface StackFrame {
    readonly function: string;
    readonly filename: string;
    readonly lineno: number;
    readonly colno: number;
    readonly in_app: boolean;
}

export interface ErrorReporterDeps {
    readonly fetch: Fetch;
    readonly platform: "tizen" | "vega";
    /** Tuned version, such as "2.41.0". */
    readonly release: string;
    readonly device?: { readonly model?: string; readonly manufacturer?: string; readonly os?: string; readonly osVersion?: string };
    readonly base?: string;
    /** Whether reports may go (the privacy setting); read at each report. */
    readonly enabled?: () => boolean;
}

export interface ReportOptions {
    readonly where?: string;
    readonly handled?: boolean;
    readonly kind?: "crash" | "error";
}

/** Frames from a JavaScriptCore, V8 or Hermes stack, oldest call first. Lines that aren't frames are skipped. */
export function framesFromStack(stack: unknown): StackFrame[] {
    const frames: StackFrame[] = [];
    for (const line of String(stack ?? "").split("\n")) {
        const m = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?\s*$/.exec(line) ?? /^\s*([^@\s]*)@(.+?):(\d+):(\d+)\s*$/.exec(line);
        const file = m?.[2] ?? "";
        if (!m || file.includes("[native code]")) continue;
        frames.push({
            function: m[1] || "?",
            filename: file,
            lineno: Number(m[3]),
            colno: Number(m[4]),
            in_app: !/node_modules/.test(file),
        });
    }
    return frames.slice(0, MAX_FRAMES).reverse();
}

/** The causes of [error], the error itself first, as the server's `exceptions`. */
export function exceptionsOf(error: unknown): { type: string; value: string; frames: StackFrame[] }[] {
    const out: { type: string; value: string; frames: StackFrame[] }[] = [];
    let current: unknown = error;
    for (let depth = 0; current != null && depth < 5; depth++) {
        const e = current as { name?: unknown; message?: unknown; stack?: unknown; cause?: unknown };
        const isError = typeof e === "object";
        out.push({
            type: isError && typeof e.name === "string" && e.name ? e.name : "Error",
            value: String(isError ? (e.message ?? "") : current).slice(0, 500),
            frames: isError ? framesFromStack(e.stack) : [],
        });
        current = isError ? e.cause : null;
    }
    return out;
}

export interface ErrorReporter {
    /** Sends [error] once, in the background. Never throws. */
    report(error: unknown, options?: ReportOptions): void;
    /** Reports uncaught errors and rejected promises on [target] (`window` on Samsung; not used by Vega). */
    watch(target: { addEventListener?: (type: string, listener: (event: unknown) => void) => void } | undefined): void;
}

export function createErrorReporter(deps: ErrorReporterDeps): ErrorReporter {
    const site = (deps.base ?? ACCOUNT_BASE).replace(/\/+$/, "");
    const seen = new Set<string>();
    let left = MAX_PER_SESSION;

    function report(error: unknown, options: ReportOptions = {}): void {
        try {
            if (!site || left <= 0 || error == null) return;
            if (deps.enabled && !deps.enabled()) return;
            const exceptions = exceptionsOf(error);
            const first = exceptions[0];
            if (!first) return;
            const top = first.frames[first.frames.length - 1];
            const key = `${first.type}|${first.value}|${top?.filename ?? ""}:${top?.lineno ?? ""}`;
            if (seen.has(key)) return;
            seen.add(key);
            left--;
            const body = JSON.stringify({
                platform: deps.platform,
                release: deps.release,
                kind: options.kind ?? "error",
                handled: options.handled ?? true,
                where: options.where,
                device: deps.device,
                time: Date.now(),
                exceptions,
            });
            deps.fetch(`${site}/api/errors`, { method: "POST", headers: { "Content-Type": "application/json" }, body }).then(
                () => undefined,
                () => undefined,
            );
        } catch {
            // A report must never be why something else fails.
        }
    }

    return {
        report,
        watch(target) {
            target?.addEventListener?.("error", (event) => {
                const e = event as { error?: unknown; message?: unknown };
                report(e.error ?? (e.message ? new Error(String(e.message)) : null), { handled: false, kind: "crash", where: "window" });
            });
            target?.addEventListener?.("unhandledrejection", (event) => {
                report((event as { reason?: unknown }).reason, { handled: false, where: "promise" });
            });
        },
    };
}
