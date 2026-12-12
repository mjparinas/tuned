// Uncaught errors on the stick go to Sentry through Tuned's server (@tuned/shared/errors;
// docs/decisions/diagnostics.md#sentry-melvin-2026-12-11), then on to React Native's own handler. Off in development.
import type { Fetch } from "@tuned/shared/platform";
import { createErrorReporter, type ErrorReporter } from "@tuned/shared/errors";
import { BUNDLED_WHATS_NEW } from "./releaseNotes";

type GlobalHandler = (error: unknown, isFatal?: boolean) => void;
interface ErrorUtilsLike {
    getGlobalHandler(): GlobalHandler;
    setGlobalHandler(handler: GlobalHandler): void;
}

export function watchErrors(fetch: Fetch): ErrorReporter {
    const reporter = createErrorReporter({
        fetch,
        platform: "vega",
        release: BUNDLED_WHATS_NEW.version,
        device: { model: "Fire TV (Vega OS)", manufacturer: "Amazon", os: "Vega OS" },
        enabled: () => !(globalThis as { __DEV__?: boolean }).__DEV__,
    });
    const utils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
    const previous = utils?.getGlobalHandler();
    utils?.setGlobalHandler((error, isFatal) => {
        reporter.report(error, { handled: false, kind: isFatal ? "crash" : "error", where: "global" });
        previous?.(error, isFatal);
    });
    return reporter;
}
