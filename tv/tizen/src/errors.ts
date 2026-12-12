// Uncaught errors and failures `safely` catches go to Sentry through Tuned's server (@tuned/shared/errors;
// docs/decisions/diagnostics.md#sentry-melvin-2026-12-11). Only on a real TV, so development and the e2e run send nothing.
import { createErrorReporter } from "@tuned/shared/errors";
import { tvFetch } from "./net.ts";
import { deviceName, onTv } from "./tizen.ts";

export const errors = createErrorReporter({
    fetch: tvFetch,
    platform: "tizen",
    release: typeof __VERSION__ === "string" ? __VERSION__ : "dev",
    device: { model: deviceName(), manufacturer: "Samsung", os: "Tizen" },
    enabled: onTv,
});
