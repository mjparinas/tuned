// Last-watched live channel and in-session flip-back (docs/decisions/tv.md › Start on the last channel,
// Channel numbers and flip back). Both TV apps share one keying model so playlist and profile switches don't
// cross wires, and so Vega's older single key can be migrated without forking a second store.
import type { KeyValueStore } from "./platform.ts";

/** Storage key for the last live channel this playlist and profile watched. */
export function lastChannelKey(playlistId: string, profileId: string | null | undefined): string {
    return `lastChannel.${playlistId}.${profileId ?? "default"}`;
}

/**
 * Settings › Start on the last channel, as on Android (`StartUp.startsOnLastChannel`): off while "Who's watching?"
 * still needs an answer, so a kids profile never opens on a grown-up's channel past its PIN.
 */
export function startsOnLastChannel(options: {
    startOnLastChannel: boolean;
    /** True while more than one profile exists and none has been picked this session. */
    waitingForProfile: boolean;
}): boolean {
    return options.startOnLastChannel && !options.waitingForProfile;
}

/**
 * The channel to open: the saved id when it is still in the visible list (not hidden or filtered out), otherwise
 * the first list channel. Undefined when the list is empty.
 */
export function resolveStartChannel<T extends { id: string }>(savedId: string | null | undefined, channels: readonly T[]): T | undefined {
    if (!channels.length) return undefined;
    if (savedId) {
        const found = channels.find((c) => c.id === savedId);
        if (found) return found;
    }
    return channels[0];
}

/**
 * Persisted last-watched live channel, keyed by playlist and profile. An optional `legacyKey` (Vega's old global
 * `tuned:lastChannel`) is read once and copied into the keyed slot so an upgrade keeps the channel.
 */
export class LastChannels {
    private readonly store: KeyValueStore;
    private readonly prefix: string;
    private readonly legacyKey: string | null;

    constructor(store: KeyValueStore, options: { prefix?: string; legacyKey?: string } = {}) {
        this.store = store;
        this.prefix = options.prefix ?? "";
        this.legacyKey = options.legacyKey ?? null;
    }

    key(playlistId: string, profileId: string | null | undefined): string {
        return `${this.prefix}${lastChannelKey(playlistId, profileId)}`;
    }

    async load(playlistId: string, profileId: string | null | undefined): Promise<string | null> {
        const keyed = await this.store.get(this.key(playlistId, profileId));
        if (keyed) return keyed;
        if (!this.legacyKey) return null;
        const legacy = await this.store.get(this.legacyKey);
        if (!legacy) return null;
        // Copy once into the keyed slot and drop the global key so a later clear isn't undone by re-migration.
        await this.store.set(this.key(playlistId, profileId), legacy);
        await this.store.remove(this.legacyKey);
        return legacy;
    }

    async save(playlistId: string, profileId: string | null | undefined, channelId: string): Promise<void> {
        await this.store.set(this.key(playlistId, profileId), channelId);
        if (this.legacyKey) await this.store.remove(this.legacyKey);
    }

    async clear(playlistId: string, profileId: string | null | undefined): Promise<void> {
        await this.store.remove(this.key(playlistId, profileId));
    }
}

/**
 * In-session flip-back trail: the live channel watched immediately before the current one. Distinct from
 * [LastChannels] (which is "start on last" across launches). Never written to storage.
 */
export class ChannelTrail {
    previousId: string | null = null;
    private currentId: string | null = null;

    /** Opens a live channel; when it differs from the current one, the old current becomes previous. */
    open(id: string): string | null {
        if (this.currentId && this.currentId !== id) this.previousId = this.currentId;
        this.currentId = id;
        return this.previousId;
    }

    clear(): void {
        this.previousId = null;
        this.currentId = null;
    }
}
