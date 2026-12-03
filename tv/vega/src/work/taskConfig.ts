// Shared by the UI and the headless Task Manager run. Keep this free of React Native UI imports:
// the headless runtime crashes on them (docs/decisions/vega.md).

/** Task component id declared in manifest.toml ([[components.task]]). */
export const TASK_COMPONENT_ID = "com.tunedplayer.app.refreshTask";

/** Unique within the app package (at most 32 bytes). */
export const TASK_NAME = "tunedRefresh";

/** Task Manager's minimum repeat interval. */
export const TASK_MIN_INTERVAL_SECONDS = 60;

/**
 * How long a headless run may work before we abandon it. Task Manager allows 5 minutes;
 * leave a little headroom so doTask can finish cleanly.
 */
export const HEADLESS_BUDGET_MS = 4.5 * 60_000;
