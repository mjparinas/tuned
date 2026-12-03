import { memoryStore } from "../src/core/storage";
import { setPeriodicTasksForTest, type PeriodicTasksApi } from "../src/platform/periodicTasks";
import { runBackgroundRefresh } from "../src/work/backgroundRefresh";
import { startForegroundRefresh } from "../src/work/foregroundRefresh";
import { headlessStore, mirrorStore } from "../src/work/headlessStore";
import { bindMediaReleaseOnBackground } from "../src/work/mediaLifecycle";
import { syncOsRefreshSchedule } from "../src/work/osSchedule";
import { DEFAULT_PLAYLIST_REFRESH_HOURS, FOREGROUND_POLL_MS, intervalSeconds, isDue, nextRefreshHours } from "../src/work/refreshPolicy";
import { TASK_NAME } from "../src/work/taskConfig";

function mockTasks(): PeriodicTasksApi & { files: Map<string, string>; tasks: Map<string, number> } {
    const files = new Map<string, string>();
    const tasks = new Map<string, number>();
    const runs: string[] = [];
    return {
        files,
        tasks,
        scheduleRepeating: async ({ name, intervalSeconds: sec }) => {
            if (tasks.has(name)) throw new Error("already scheduled");
            tasks.set(name, sec);
            return "uuid";
        },
        getState: (name) => (tasks.has(name) ? "PENDING" : "NOT_FOUND"),
        cancel: (name) => tasks.delete(name),
        cancelAll: () => {
            const n = tasks.size;
            tasks.clear();
            return n;
        },
        recordRun: (t) => {
            runs.unshift(t);
        },
        writeFile: (name, contents) => void files.set(name, contents),
        readFile: (name) => files.get(name) ?? "",
        removeFile: (name) => files.delete(name),
        listFiles: (prefix = "") => [...files.keys()].filter((k) => k.startsWith(prefix)).sort(),
    };
}

describe("refresh policy", () => {
    it("matches Android's default hours and steps Off → 3 → … → 48 → Off", () => {
        expect(DEFAULT_PLAYLIST_REFRESH_HOURS).toBe(12);
        expect(nextRefreshHours(12)).toBe(24);
        expect(nextRefreshHours(48)).toBe(0);
        expect(nextRefreshHours(0)).toBe(3);
        expect(intervalSeconds(12)).toBe(12 * 3600);
        expect(intervalSeconds(0)).toBe(0);
    });

    it("treats a cache as due only after the chosen period", () => {
        const savedAt = 1_000_000;
        expect(isDue(savedAt, 12, savedAt + 11 * 3600_000)).toBe(false);
        expect(isDue(savedAt, 12, savedAt + 12 * 3600_000 + 1)).toBe(true);
        expect(isDue(savedAt, 0, savedAt + 99 * 3600_000)).toBe(false);
    });
});

describe("foreground refresh", () => {
    it("refreshes when due after a poll, and not while busy", () => {
        const timers: Array<{ ms: number; fn: () => void }> = [];
        let cleared = 0;
        const calls: string[] = [];
        let busy = false;
        let savedAt = Date.now() - 13 * 3600_000;
        const stop = startForegroundRefresh(
            {
                lineupSavedAt: () => savedAt,
                playlistRefreshHours: () => 12,
                refreshBusy: () => busy,
                refreshNow: async () => {
                    calls.push("refresh");
                },
            },
            {
                pollMs: FOREGROUND_POLL_MS,
                setIntervalFn: ((fn: () => void, ms: number) => {
                    timers.push({ ms, fn });
                    return 1 as unknown as ReturnType<typeof setInterval>;
                }) as typeof setInterval,
                clearIntervalFn: (() => {
                    cleared++;
                }) as typeof clearInterval,
            },
        );
        expect(timers).toHaveLength(1);
        expect(timers[0].ms).toBe(FOREGROUND_POLL_MS);
        busy = true;
        timers[0].fn();
        expect(calls).toEqual([]);
        busy = false;
        timers[0].fn();
        expect(calls).toEqual(["refresh"]);
        savedAt = Date.now();
        timers[0].fn();
        expect(calls).toEqual(["refresh"]);
        stop();
        expect(cleared).toBe(1);
    });
});

describe("OS schedule", () => {
    afterEach(() => setPeriodicTasksForTest(undefined));

    it("schedules, replaces, and cancels through Task Manager", async () => {
        const api = mockTasks();
        setPeriodicTasksForTest(api);
        expect(await syncOsRefreshSchedule(12)).toBe("scheduled");
        expect(api.tasks.get(TASK_NAME)).toBe(12 * 3600);
        expect(await syncOsRefreshSchedule(6)).toBe("scheduled");
        expect(api.tasks.get(TASK_NAME)).toBe(6 * 3600);
        expect(await syncOsRefreshSchedule(0)).toBe("cancelled");
        expect(api.tasks.has(TASK_NAME)).toBe(false);
    });

    it("reports unavailable when the Turbo Module is missing", async () => {
        setPeriodicTasksForTest(null);
        expect(await syncOsRefreshSchedule(12)).toBe("unavailable");
    });
});

describe("headless store mirror", () => {
    it("writes through to the secondary store", async () => {
        const api = mockTasks();
        const primary = memoryStore();
        const store = mirrorStore(primary, headlessStore(api));
        await store.set("tuned:login", '{"kind":"xtream"}');
        expect(await primary.get("tuned:login")).toContain("xtream");
        expect(api.readFile("tuned:login")).toContain("xtream");
    });
});

describe("background refresh", () => {
    it("skips when there is no login or refresh is off", async () => {
        const store = memoryStore();
        const http = {
            text: async () => {
                throw new Error("should not fetch");
            },
            postJson: async () => ({ status: 500, body: null }),
            getJson: async () => ({ status: 500, body: null }),
        };
        expect(await runBackgroundRefresh({ store, http })).toMatch(/^skip-nologin/);
        await store.set("tuned:login", JSON.stringify({ kind: "xtream", server: "http://x", username: "u", password: "p" }));
        await store.set("tuned:settings", JSON.stringify({ playlistRefreshHours: 0 }));
        expect(await runBackgroundRefresh({ store, http })).toMatch(/^skip-off/);
    });

    it("skips a fresh cache", async () => {
        const store = memoryStore();
        await store.set("tuned:login", JSON.stringify({ kind: "xtream", server: "http://x", username: "u", password: "p" }));
        await store.set("tuned:settings", JSON.stringify({ playlistRefreshHours: 12 }));
        await store.set("tuned:lineup", JSON.stringify({ categories: [], chunks: 0, savedAt: Date.now(), timezone: null, guideUrl: null }));
        const http = {
            text: async () => {
                throw new Error("should not fetch");
            },
            postJson: async () => ({ status: 500, body: null }),
            getJson: async () => ({ status: 500, body: null }),
        };
        expect(await runBackgroundRefresh({ store, http })).toMatch(/^skip-fresh/);
    });
});

describe("media release on background", () => {
    it("releases when leaving the foreground while holding media", () => {
        const released: string[] = [];
        let holding = true;
        let send: ((s: "active" | "background" | "inactive") => void) | null = null;
        const stop = bindMediaReleaseOnBackground(
            (listener) => {
                send = listener;
                return () => {
                    send = null;
                };
            },
            {
                holdingMedia: () => holding,
                releaseMedia: async () => {
                    released.push("release");
                },
            },
        );
        send!("active");
        send!("background");
        expect(released).toEqual(["release"]);
        send!("active");
        holding = false;
        send!("background");
        expect(released).toEqual(["release"]);
        stop();
    });
});
