// Channel health on the Samsung TV: scan every live channel one at a time through `@tuned/shared/channel-scan`,
// pause while the player holds the one connection, and remember what failed for Settings › Channel health.
import { Xtream, resolvePlayUrl, StalkerLinks, type Item } from "@tuned/shared";
import {
    afterFailure,
    afterOk,
    afterPlayFailure,
    blameOnPlay,
    HIDE_AFTER,
    isPlaceholder,
    keep,
    noteHideChange,
    probeUrl,
    recordHidden,
    ScanEngine,
    ScanStore,
    serverFromAccountBody,
    splitStreamLink,
    type ScanFailure,
    type ScanIo,
    type ScanLiveStats,
    type ScanOutcome,
    type ScanResult,
    type ScanServer,
    type ScanSummary,
} from "@tuned/shared/channel-scan";
import { radioChannel, sportyChannel } from "@tuned/shared/events";
import { current, kindItems, settings } from "./app.ts";
import { deadIds } from "./channel-health-filter.ts";
import { kv } from "./db.ts";
import { log, safely } from "./log.ts";
import { tvFetch } from "./net.ts";
import { playback } from "./player/controller.ts";
import { store } from "./state.ts";

export { deadIds, filterHealth } from "./channel-health-filter.ts";
export const scanStore = new ScanStore(kv);
const stalker = new StalkerLinks(tvFetch, () => {
    const login = current()?.login;
    return login?.kind === "stalker" ? { portal: login.portal, mac: login.mac } : null;
});

export type ScanProgress = ScanLiveStats | null;

export const scanProgress = store<ScanProgress>(null);
export const scanSummary = store<ScanSummary | null>(null);

let stopRequested = false;
let running: Promise<ScanResult | null> | null = null;
/** Last time any live channel drew a picture (for hide-on-play). */
let lastPictureAt = 0;

export function notePicture(): void {
    lastPictureAt = Date.now();
}

export async function loadScanSummary(): Promise<void> {
    scanSummary.set(await scanStore.summary());
}

/** Refresh the Live TV hide set from storage and the hide-dead switch. */
export async function refreshDeadIds(): Promise<void> {
    deadIds.set(await scanStore.hiddenIds(settings.get().hideDeadChannels !== false));
}

async function waitUntilIdle(): Promise<void> {
    while (playback.get().state !== "idle") {
        await new Promise((r) => setTimeout(r, 400));
        if (stopRequested) return;
    }
}

async function serverStatus(): Promise<ScanServer> {
    const login = current()?.login;
    if (!login) return "DOWN";
    if (login.kind !== "xtream") return "UNKNOWN";
    const x = new Xtream(login.server, login.username, login.password);
    try {
        const response = await tvFetch(x.accountUrl, { headers: { "User-Agent": "Tuned/TV" } });
        const body = await response.text();
        return serverFromAccountBody(body.slice(0, 64 * 1024), response.ok);
    } catch {
        return "DOWN";
    }
}

async function internetUp(): Promise<boolean> {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
    try {
        const login = current()?.login;
        if (login?.kind === "xtream") {
            const x = new Xtream(login.server, login.username, login.password);
            const response = await tvFetch(x.accountUrl, { headers: { "User-Agent": "Tuned/TV" } });
            return response.status > 0;
        }
        const response = await tvFetch("https://www.tunedplayer.com/favicon.ico");
        return response.status > 0;
    } catch {
        return false;
    }
}

async function resolveUrl(raw: string): Promise<string> {
    const login = current()?.login ?? null;
    if (raw.startsWith("stalker:")) return stalker.resolve(raw);
    return resolvePlayUrl(tvFetch, login, raw);
}

function makeIo(
    channels: Map<string, Item>,
    counts: { working: number; failed: number; hidden: number; restored: number },
    onProgress: (done: number, total: number) => void,
): ScanIo {
    return {
        now: () => Date.now(),
        cancelled: () => stopRequested,
        progress: onProgress,
        pause: (ms) => new Promise((r) => setTimeout(r, ms)),
        internetUp,
        server: serverStatus,
        async probe(id) {
            await waitUntilIdle();
            if (stopRequested) return "CONNECTION";
            const item = channels.get(id);
            if (!item?.url) return "HTTP";
            const parts = splitStreamLink(item.url);
            let url: string;
            try {
                url = await resolveUrl(parts.url);
            } catch {
                return "CONNECTION";
            }
            await waitUntilIdle();
            if (stopRequested) return "CONNECTION";
            if (playback.get().state !== "idle") {
                await waitUntilIdle();
                return this.probe(id);
            }
            const look = await probeUrl(tvFetch, url, {
                headers: { "User-Agent": "Tuned/TV", ...parts.headers },
            });
            if (playback.get().state !== "idle") {
                await waitUntilIdle();
                return this.probe(id);
            }
            return look.failure;
        },
        async recordOk(id) {
            const prev = await scanStore.get(id);
            const next = afterOk(prev, Date.now());
            noteHideChange(prev, next, counts);
            await scanStore.save(id, next);
            counts.working++;
        },
        async recordFailure(id, failure) {
            const item = channels.get(id);
            const prev = await scanStore.get(id);
            const next = afterFailure(prev, failure, Date.now());
            // Sports / PPV / event and radio channels are never hidden by a scan.
            if (item && (sportyChannel(item.name, item.group) || radioChannel(item.name, item.group))) {
                const capped = { ...next, failures: Math.min(next.failures, HIDE_AFTER - 1) };
                noteHideChange(prev, capped, counts);
                await scanStore.save(id, capped);
                counts.failed++;
                return;
            }
            noteHideChange(prev, next, counts);
            await scanStore.save(id, next);
            counts.failed++;
        },
    };
}

export async function startScan(): Promise<ScanResult | null> {
    if (running) return running;
    stopRequested = false;
    running = (async () => {
        const live = (await kindItems("live")).filter((i) => i.kind === "live");
        const hidePlaceholders = settings.get().hidePlaceholders !== false;
        const channels = live.filter((i) => !(hidePlaceholders && isPlaceholder(i.name)));
        const all = await scanStore.load();
        const release = Object.entries(all)
            .filter(
                ([id, r]) =>
                    recordHidden(r) && live.some((c) => c.id === id && (sportyChannel(c.name, c.group) || radioChannel(c.name, c.group))),
            )
            .map(([id]) => id);
        await scanStore.unhide(release);

        const byId = new Map(channels.map((c) => [c.id, c]));
        const knownGood =
            Object.entries(await scanStore.load())
                .sort((a, b) => b[1].lastOkAt - a[1].lastOkAt)
                .find(([, r]) => r.lastOkAt > 0)?.[0] ?? null;
        const startedAt = Date.now();
        const counts = { working: 0, failed: 0, hidden: 0, restored: 0 };
        scanProgress.set({ done: 0, total: channels.length, startedAt, ...counts });
        log("Scan", `Starting channel scan (${channels.length})`);
        const result = await new ScanEngine(
            makeIo(byId, counts, (done, total) => scanProgress.set({ done, total, startedAt, ...counts })),
        ).run(
            channels.map((c) => c.id),
            knownGood,
        );
        const summary = {
            finishedAt: Date.now(),
            outcome: result.outcome,
            checked: result.checked,
            working: result.working,
            failed: result.failed,
            unsure: result.unsure,
            hidden: counts.hidden,
            restored: counts.restored,
        };
        await scanStore.setSummary(summary);
        scanSummary.set(summary);
        await refreshDeadIds();
        scanProgress.set(null);
        log(
            "Scan",
            `Scan finished: ${result.outcome} · ${result.working} working · ${result.failed} failed · ${counts.hidden} hidden · ${counts.restored} restored`,
        );
        return result;
    })()
        .catch((error) => {
            log("Scan", `Scan failed: ${String((error as Error)?.message ?? error)}`);
            scanProgress.set(null);
            return null;
        })
        .finally(() => {
            running = null;
            stopRequested = false;
        });
    return running;
}

export function stopScan(): void {
    stopRequested = true;
}

export async function showAgain(itemId: string): Promise<void> {
    const prev = await scanStore.get(itemId);
    await scanStore.save(itemId, keep(prev));
    await refreshDeadIds();
}

/** After retries and backups fail: hide when internet + service + another picture say so. */
export async function maybeHideAfterPlayFailure(item: Item): Promise<void> {
    if (item.kind !== "live") return;
    if (settings.get().hideFailedOnPlay === false) return;
    if (sportyChannel(item.name, item.group) || radioChannel(item.name, item.group)) return;
    const prev = await scanStore.get(item.id);
    if (prev?.kept) return;
    const picturedRecently = lastPictureAt > 0 && Date.now() - lastPictureAt <= 10 * 60_000;
    const up = await internetUp();
    const server = await serverStatus();
    if (!blameOnPlay(up, server, picturedRecently)) return;
    await scanStore.save(item.id, afterPlayFailure(prev, Date.now()));
    await refreshDeadIds();
    log("Scan", `Hid ${item.name} after play failure`);
}

export async function forgetScanOnSignOut(): Promise<void> {
    await safely("Scan", () => scanStore.clear(), undefined);
    scanSummary.set(null);
    deadIds.set(new Set());
}

export type { ScanFailure, ScanOutcome, ScanResult, ScanSummary };
