// Channel health on the Samsung TV: thin adapter over `@tuned/shared/channel-scan`'s ChannelHealthRunner,
// pausing while the player holds the one connection and feeding Settings › Channel health.
import { Xtream, resolvePlayUrl, StalkerLinks, type Item } from "@tuned/shared";
import {
    ChannelHealthRunner,
    serverFromAccountBody,
    type ScanFailure,
    type ScanLiveStats,
    type ScanOutcome,
    type ScanResult,
    type ScanServer,
    type ScanSummary,
} from "@tuned/shared/channel-scan";
import { current, kindItems, settings } from "./app.ts";
import { deadIds } from "./channel-health-filter.ts";
import { kv } from "./db.ts";
import { log, safely } from "./log.ts";
import { tvFetch } from "./net.ts";
import { playback } from "./player/controller.ts";
import { store } from "./state.ts";

export { deadIds, filterHealth } from "./channel-health-filter.ts";

const stalker = new StalkerLinks(tvFetch, () => {
    const login = current()?.login;
    return login?.kind === "stalker" ? { portal: login.portal, mac: login.mac } : null;
});

export type ScanProgress = ScanLiveStats | null;

export const scanProgress = store<ScanProgress>(null);
export const scanSummary = store<ScanSummary | null>(null);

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

const runner = new ChannelHealthRunner(kv, tvFetch, {
    channels: async () => (await kindItems("live")).filter((i) => i.kind === "live"),
    playing: () => playback.get().state !== "idle",
    hidePlaceholders: () => settings.get().hidePlaceholders !== false,
    hideDead: () => settings.get().hideDeadChannels !== false,
    hideFailedOnPlay: () => settings.get().hideFailedOnPlay !== false,
    resolveUrl,
    serverStatus,
    internetUp,
    logInfo: (message) => log("Scan", message),
    logError: (message, error) => log("Scan", `${message}: ${String((error as Error)?.message ?? error)}`),
    onChange: () => {
        scanProgress.set(runner.progress);
        scanSummary.set(runner.summary);
        deadIds.set(runner.dead);
    },
});

export const scanStore = runner.store;

export function notePicture(): void {
    runner.notePicture();
}

export async function loadScanSummary(): Promise<void> {
    await runner.loadSummary();
}

/** Refresh the Live TV hide set from storage and the hide-dead switch. */
export async function refreshDeadIds(): Promise<void> {
    await runner.refreshDead();
}

export function startScan(): Promise<ScanResult | null> {
    return runner.start();
}

export function stopScan(): void {
    runner.stop();
}

export async function showAgain(itemId: string): Promise<void> {
    await runner.showAgain(itemId);
}

/** After retries and backups fail: hide when internet + service + another picture say so. */
export async function maybeHideAfterPlayFailure(item: Item): Promise<void> {
    if (item.kind !== "live") return;
    await runner.maybeHideAfterPlayFailure(item);
}

export async function forgetScanOnSignOut(): Promise<void> {
    await safely("Scan", () => runner.forget(), undefined);
}

export type { ScanFailure, ScanOutcome, ScanResult, ScanSummary };
