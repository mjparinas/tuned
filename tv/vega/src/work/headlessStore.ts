// A Store over the Turbo Module's /data/tuned files, shared by the UI process and the headless
// Task Manager run. AsyncStorage is unavailable in the RN 0.83 headless runtime.

import type { Store } from "../core/storage";
import type { PeriodicTasksApi } from "../platform/periodicTasks";

/** Maps Tuned's AsyncStorage keys to safe file names (colons stay; see C++ safeFileName). */
export function headlessStore(api: PeriodicTasksApi): Store {
    return {
        get: async (key) => {
            const value = api.readFile(key);
            return value === "" ? null : value;
        },
        set: async (key, value) => {
            api.writeFile(key, value);
        },
        remove: async (keys) => {
            for (const key of keys) api.removeFile(key);
        },
        keys: async () => api.listFiles(""),
    };
}

/**
 * Writes go to both stores; reads prefer primary. Used so the UI's AsyncStorage stay authoritative
 * on screen while the headless process can still read the same login and update the cache.
 */
export function mirrorStore(primary: Store, secondary: Store | null): Store {
    if (!secondary) return primary;
    return {
        get: (key) => primary.get(key),
        set: async (key, value) => {
            await primary.set(key, value);
            try {
                await secondary.set(key, value);
            } catch {
                // Headless mirror is best-effort; UI still has the value.
            }
        },
        remove: async (keys) => {
            await primary.remove(keys);
            try {
                await secondary.remove(keys);
            } catch {
                /* ignore */
            }
        },
        keys: () => primary.keys(),
    };
}
