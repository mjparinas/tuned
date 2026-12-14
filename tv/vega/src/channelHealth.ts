// Channel health on Vega: shared ScanEngine + ScanStore, probe via fetch while the player is idle.
// Subpath imports only — the @tuned/shared barrel pulls tuned-core, which Jest/Hermes cannot load.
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
    type ScanIo,
    type ScanLiveStats,
    type ScanResult,
    type ScanServer,
    type ScanSummary,
} from "@tuned/shared/channel-scan";
import { radioChannel, sportyChannel } from "@tuned/shared/events";
import { resolveMediaUrl } from "@tuned/shared/mediaserver";
import type { Fetch, KeyValueStore } from "@tuned/shared/platform";
import { log } from "./core/log";
import type { Channel, Login } from "./core/models";
import { accountUrl } from "./core/xtream";

export { isPlaceholder, scanEta } from "@tuned/shared/channel-scan";
export type { ScanSummary, ScanResult, ScanLiveStats };

export type ScanProgress = ScanLiveStats | null;

export function filterDeadChannels(
    channels: readonly Channel[],
    categories: ReadonlyMap<string, string>,
    dead: ReadonlySet<string>,
    hidePlaceholders: boolean,
): Channel[] {
    return channels.filter((c) => {
        if (hidePlaceholders && isPlaceholder(c.name)) return false;
        const group = categories.get(c.categoryId) ?? "";
        if (dead.has(c.id) && !sportyChannel(c.name, group) && !radioChannel(c.name, group)) return false;
        return true;
    });
}

export class ChannelHealthRunner {
    readonly store: ScanStore;
    private readonly fetch: Fetch;
    private stopRequested = false;
    private running: Promise<ScanResult | null> | null = null;
    private lastPictureAt = 0;
    progress: ScanProgress = null;
    summary: ScanSummary | null = null;
    dead = new Set<string>();

    constructor(
        kv: KeyValueStore,
        fetch: Fetch,
        private readonly deps: {
            login: () => Login | null;
            channels: () => Channel[];
            categoryName: (id: string) => string;
            playing: () => boolean;
            hidePlaceholders: () => boolean;
            hideDead: () => boolean;
            hideFailedOnPlay: () => boolean;
            resolveStalker?: (url: string) => Promise<string>;
        },
    ) {
        this.store = new ScanStore(kv);
        this.fetch = fetch;
    }

    notePicture(): void {
        this.lastPictureAt = Date.now();
    }

    async boot(): Promise<void> {
        this.summary = await this.store.summary();
        await this.refreshDead();
    }

    async refreshDead(): Promise<void> {
        this.dead = await this.store.hiddenIds(this.deps.hideDead());
    }

    async forget(): Promise<void> {
        await this.store.clear();
        this.summary = null;
        this.dead = new Set();
        this.progress = null;
    }

    stop(): void {
        this.stopRequested = true;
    }

    async showAgain(id: string): Promise<void> {
        await this.store.save(id, keep(await this.store.get(id)));
        await this.refreshDead();
    }

    async maybeHideAfterPlayFailure(channel: Channel): Promise<void> {
        if (!this.deps.hideFailedOnPlay()) return;
        const group = this.deps.categoryName(channel.categoryId);
        if (sportyChannel(channel.name, group) || radioChannel(channel.name, group)) return;
        const prev = await this.store.get(channel.id);
        if (prev?.kept) return;
        const pictured = this.lastPictureAt > 0 && Date.now() - this.lastPictureAt <= 10 * 60_000;
        const up = await this.internetUp();
        const server = await this.serverStatus();
        if (!blameOnPlay(up, server, pictured)) return;
        await this.store.save(channel.id, afterPlayFailure(prev, Date.now()));
        await this.refreshDead();
        log.info("Scan", `Hid ${channel.name} after play failure`);
    }

    start(onChange: () => void): Promise<ScanResult | null> {
        if (this.running) return this.running;
        this.stopRequested = false;
        this.running = this.run(onChange).finally(() => {
            this.running = null;
            this.stopRequested = false;
        });
        return this.running;
    }

    private async run(onChange: () => void): Promise<ScanResult | null> {
        try {
            const all = this.deps.channels();
            const hidePh = this.deps.hidePlaceholders();
            const channels = all.filter((c) => !(hidePh && isPlaceholder(c.name)));
            const records = await this.store.load();
            const release = Object.entries(records)
                .filter(([id, r]) => {
                    if (!recordHidden(r)) return false;
                    const channel = all.find((c) => c.id === id);
                    if (!channel) return false;
                    const group = this.deps.categoryName(channel.categoryId);
                    return sportyChannel(channel.name, group) || radioChannel(channel.name, group);
                })
                .map(([id]) => id);
            await this.store.unhide(release);

            const byId = new Map(channels.map((c) => [c.id, c]));
            const knownGood =
                Object.entries(await this.store.load())
                    .sort((a, b) => b[1].lastOkAt - a[1].lastOkAt)
                    .find(([, r]) => r.lastOkAt > 0)?.[0] ?? null;
            const startedAt = Date.now();
            const counts = { working: 0, failed: 0, hidden: 0, restored: 0 };
            this.progress = { done: 0, total: channels.length, startedAt, ...counts };
            onChange();
            log.info("Scan", `Starting channel scan (${channels.length})`);
            const result = await new ScanEngine(this.io(byId, onChange, startedAt, counts)).run(
                channels.map((c) => c.id),
                knownGood,
            );
            this.summary = {
                finishedAt: Date.now(),
                outcome: result.outcome,
                checked: result.checked,
                working: result.working,
                failed: result.failed,
                unsure: result.unsure,
                hidden: counts.hidden,
                restored: counts.restored,
            };
            await this.store.setSummary(this.summary);
            await this.refreshDead();
            this.progress = null;
            onChange();
            log.info("Scan", `Scan finished: ${result.outcome}`);
            return result;
        } catch (error) {
            log.error("Scan", "failed", error);
            this.progress = null;
            onChange();
            return null;
        }
    }

    private io(
        channels: Map<string, Channel>,
        onChange: () => void,
        startedAt: number,
        counts: { working: number; failed: number; hidden: number; restored: number },
    ): ScanIo {
        const self = this;
        const publish = (done: number, total: number) => {
            self.progress = { done, total, startedAt, ...counts };
            onChange();
        };
        return {
            now: () => Date.now(),
            cancelled: () => self.stopRequested,
            progress: publish,
            pause: (ms) => new Promise((r) => setTimeout(r, ms)),
            internetUp: () => self.internetUp(),
            server: () => self.serverStatus(),
            async probe(id) {
                await self.waitIdle();
                if (self.stopRequested) return "CONNECTION";
                const item = channels.get(id);
                if (!item?.url) return "HTTP";
                const parts = splitStreamLink(item.url);
                let url: string;
                try {
                    url = await self.resolve(parts.url);
                } catch {
                    return "CONNECTION";
                }
                await self.waitIdle();
                if (self.stopRequested) return "CONNECTION";
                if (self.deps.playing()) {
                    await self.waitIdle();
                    return this.probe(id);
                }
                const look = await probeUrl(self.fetch, url, {
                    headers: { "User-Agent": "Tuned/TV", ...parts.headers },
                });
                if (self.deps.playing()) {
                    await self.waitIdle();
                    return this.probe(id);
                }
                return look.failure;
            },
            async recordOk(id) {
                const prev = await self.store.get(id);
                const next = afterOk(prev, Date.now());
                noteHideChange(prev, next, counts);
                await self.store.save(id, next);
                counts.working++;
            },
            async recordFailure(id, failure) {
                const item = channels.get(id);
                const prev = await self.store.get(id);
                const next = afterFailure(prev, failure, Date.now());
                const group = item ? self.deps.categoryName(item.categoryId) : "";
                if (item && (sportyChannel(item.name, group) || radioChannel(item.name, group))) {
                    const capped = { ...next, failures: Math.min(next.failures, HIDE_AFTER - 1) };
                    noteHideChange(prev, capped, counts);
                    await self.store.save(id, capped);
                    counts.failed++;
                    return;
                }
                noteHideChange(prev, next, counts);
                await self.store.save(id, next);
                counts.failed++;
            },
        };
    }

    private async waitIdle(): Promise<void> {
        while (this.deps.playing()) {
            await new Promise((r) => setTimeout(r, 400));
            if (this.stopRequested) return;
        }
    }

    private async resolve(raw: string): Promise<string> {
        if (raw.startsWith("stalker:") && this.deps.resolveStalker) return this.deps.resolveStalker(raw);
        const login = this.deps.login();
        // Media-server deferred links need a session URL; everything else is already a stream URL.
        if (login?.kind === "media") {
            return resolveMediaUrl(
                this.fetch,
                {
                    kind: "media",
                    product: login.product,
                    server: login.server,
                    username: login.username,
                    password: login.password,
                    guideUrl: login.guideUrl ?? "",
                    name: login.name ?? "",
                },
                raw,
            );
        }
        return raw;
    }

    private async serverStatus(): Promise<ScanServer> {
        const login = this.deps.login();
        if (!login) return "DOWN";
        if (login.kind !== "xtream") return "UNKNOWN";
        try {
            const response = await this.fetch(accountUrl(login.server, login.username, login.password), {
                headers: { "User-Agent": "Tuned/TV" },
            });
            return serverFromAccountBody((await response.text()).slice(0, 64 * 1024), response.ok);
        } catch {
            return "DOWN";
        }
    }

    private async internetUp(): Promise<boolean> {
        try {
            const login = this.deps.login();
            if (login?.kind === "xtream") {
                const response = await this.fetch(accountUrl(login.server, login.username, login.password), {
                    headers: { "User-Agent": "Tuned/TV" },
                });
                return response.status > 0;
            }
            const response = await this.fetch("https://www.tunedplayer.com/favicon.ico");
            return response.status > 0;
        } catch {
            return false;
        }
    }
}
