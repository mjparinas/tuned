// Thin, safe access to Amazon's Task Manager Turbo Module. Missing on OS < 2.0, in the browser
// preview, and under Jest — callers treat null as "schedule in-process only".

export type PeriodicTasksApi = {
    scheduleRepeating: (opts: { componentId: string; name: string; intervalSeconds: number; requireInternet?: boolean }) => Promise<string>;
    getState: (name: string) => string;
    cancel: (name: string) => boolean;
    cancelAll: () => number;
    recordRun: (timestamp: string) => void;
    writeFile: (name: string, contents: string) => void;
    readFile: (name: string) => string;
    removeFile: (name: string) => boolean;
    listFiles: (prefix?: string) => string[];
};

let cached: PeriodicTasksApi | null | undefined;

/** The native module when the stick has Task Manager; otherwise null. */
export function getPeriodicTasks(): PeriodicTasksApi | null {
    if (cached !== undefined) return cached;
    try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mod = require("@amazon-devices/periodic-task-scheduler") as {
            PeriodicTasks: PeriodicTasksApi;
        };
        cached = mod.PeriodicTasks ?? null;
    } catch {
        cached = null;
    }
    return cached;
}

/** Tests only: replace or clear the cached module. */
export function setPeriodicTasksForTest(api: PeriodicTasksApi | null | undefined): void {
    cached = api;
}
