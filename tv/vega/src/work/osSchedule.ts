// Schedules Vega Task Manager's repeating headless refresh (Amazon's supported path when the app
// is closed). No-ops when the Turbo Module is missing (OS < 2.0, preview, tests).

import { getPeriodicTasks } from "../platform/periodicTasks";
import { intervalSeconds } from "./refreshPolicy";
import { TASK_COMPONENT_ID, TASK_NAME } from "./taskConfig";

export type ScheduleResult = "scheduled" | "cancelled" | "unavailable" | "unchanged" | "failed";

/**
 * Aligns the OS schedule with Settings › Refresh every. Hours 0 cancels. Re-scheduling an existing
 * name requires cancel first (Task Manager has no update() in SDK 2.0).
 */
export async function syncOsRefreshSchedule(hours: number): Promise<ScheduleResult> {
    const api = getPeriodicTasks();
    if (!api) return "unavailable";
    const seconds = intervalSeconds(hours);
    try {
        if (seconds <= 0) {
            return api.cancel(TASK_NAME) ? "cancelled" : "unchanged";
        }
        const state = api.getState(TASK_NAME);
        if (state !== "NOT_FOUND") {
            api.cancel(TASK_NAME);
        }
        await api.scheduleRepeating({
            componentId: TASK_COMPONENT_ID,
            name: TASK_NAME,
            intervalSeconds: seconds,
            requireInternet: true,
        });
        return "scheduled";
    } catch {
        return "failed";
    }
}

/** Sign-out: drop every Task Manager registration for this package. */
export function cancelOsRefreshSchedule(): void {
    const api = getPeriodicTasks();
    if (!api) return;
    try {
        api.cancelAll();
    } catch {
        /* ignore */
    }
}
