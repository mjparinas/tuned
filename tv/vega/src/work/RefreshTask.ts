// Headless entry for Task Manager. Imported only from task.js — keep imports headless-safe.

import { bestHttp } from "../core/http";
import { getPeriodicTasks } from "../platform/periodicTasks";
import { runBackgroundRefresh } from "./backgroundRefresh";
import { headlessStore } from "./headlessStore";

/**
 * Task Manager launches this whether or not the UI is open. Never reject — OS 2.0 leaves a
 * rejected run stuck in RUNNING.
 */
export async function doRefreshTask(): Promise<void> {
    try {
        const tasks = getPeriodicTasks();
        if (!tasks) {
            console.warn("[Tuned] refresh task: PeriodicTasks unavailable");
            return;
        }
        const status = await runBackgroundRefresh({
            store: headlessStore(tasks),
            http: bestHttp(),
            tasks,
        });
        console.log(`[Tuned] refresh task finished: ${status}`);
    } catch (error) {
        console.error(`[Tuned] refresh task failed: ${error instanceof Error ? error.message : String(error)}`);
    }
}
