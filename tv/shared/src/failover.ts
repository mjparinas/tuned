// Live reconnect and backup copies for the TV apps (docs/decisions/player.md › Reconnect, Backup copies).
// Android's PlayerActivity retries, then Failover / TuneRepository.copies / ChannelCopies; this is the TypeScript
// twin both Samsung and Vega drive, with no tv/core and no regex lookbehind or \p{L} (Hermes). `@tuned/shared/failover`.
import { searchText } from "./search.ts";
import { rankForTune, regionTag, type TuneCandidate } from "./events.ts";

/** How many times a dropped live stream is retried before its backup copies, as on Android. */
export const MAX_LIVE_RETRIES = 5;

/** Pause before retry attempt `n` (1-based): 1.5 s, 3 s, … 7.5 s. */
export const reconnectDelayMs = (attempt: number): number => 1_500 * Math.max(1, attempt);

/**
 * How many reconnects a failing stream gets. A live channel that never showed a picture gets one retry when backup
 * copies are on, so a dead channel is left quickly for its copies; otherwise the usual five.
 */
export function retryLimit(fresh: boolean, backupCopies: boolean, usual: number = MAX_LIVE_RETRIES): number {
    return fresh && backupCopies ? 1 : usual;
}

/** Words that only describe the picture, the codec or the frame rate (core/ChannelCopies.kt). */
const qualityWords = new Set([
    "sd",
    "hd",
    "fhd",
    "uhd",
    "lq",
    "4k",
    "8k",
    "hdr",
    "hevc",
    "h264",
    "h265",
    "x264",
    "x265",
    "264",
    "265",
    "720",
    "1080",
    "2160",
    "360p",
    "480p",
    "540p",
    "576p",
    "720p",
    "1080p",
    "1080i",
    "2160p",
    "25fps",
    "30fps",
    "50fps",
    "60fps",
    "fps",
    "backup",
    "alt",
    "raw",
    "vip",
]);

/** A marker in brackets that names a copy, not a channel: "(B)", "[Backup]", "(2)", "[720p]". */
const bracketMarker = /[\[(]\s*(?:[A-Za-z]|\d{1,2}|backup|bk|alt|raw|vip|multi|\w*\d+p|[a-z]?hd|4k|sd)\s*[\])]/gi;

/** Tags in square brackets at the end: "ESPN FHD [LIVEEVENT]". */
const trailingTags = /(?:\s*\[[^\]]*])+\s*$/;

/** A country tag in front: "US| ", "|UK| ", "[CA] ", "EN: ", "FR - ". */
const countryTag = /^\s*(?:[\[(|]\s*([A-Z]{2,3})\s*[\])|]|([A-Z]{2,3})\s*[-:|])\s*/;

/** Small capitals and superscripts some providers use for "HD" or "RAW". */
const decorations = /[ᴀ-ᶿʰ-˿⁰-₟★☆◉●•►▶✦✪]+/g;

/**
 * Tags that may name a region for stripping the front of a channel name. ISO codes the JDK would add are left out
 * here; the ChannelCopies tests and everyday IPTV tags (US, UK, EN, LAT, …) are covered. Unknown tags stay in the
 * name, so "ABC - News" is never a copy of "CBS - News".
 */
const knownRegions = new Set([
    "AF",
    "AL",
    "AR",
    "AT",
    "AU",
    "BE",
    "BG",
    "BR",
    "CA",
    "CH",
    "CN",
    "CZ",
    "DE",
    "DK",
    "EN",
    "ES",
    "EX",
    "FI",
    "FR",
    "GR",
    "HK",
    "HR",
    "HU",
    "ID",
    "IE",
    "IL",
    "IN",
    "IR",
    "IT",
    "JP",
    "KR",
    "KU",
    "LAT",
    "MX",
    "MY",
    "NL",
    "NO",
    "NZ",
    "PH",
    "PK",
    "PL",
    "PT",
    "RO",
    "RS",
    "RU",
    "SA",
    "SE",
    "SG",
    "SK",
    "SO",
    "TH",
    "TR",
    "TW",
    "UA",
    "UK",
    "US",
    "VN",
    "ZA",
    "AFR",
    "ASIA",
    "EUR",
    "NORDIC",
    "USA",
    "GB",
    "GBR",
    "CAN",
    "ENG",
    "EXYU",
    "YU",
    "LATAM",
    "UAE",
    "KSA",
]);

const MIN_KEY = 2;

/**
 * What a channel's copies have in common, or null when too little is left to tell copies apart safely (core/ChannelCopies.key).
 */
export function copyKey(name: string): string | null {
    const tag = countryTag.exec(name);
    const code = tag ? (tag[1] || tag[2] || "").toUpperCase() : "";
    const withoutTag = tag && code && knownRegions.has(code) ? name.slice(tag[0].length) : name;
    const cleaned = withoutTag.replace(trailingTags, " ").replace(bracketMarker, " ").replace(decorations, " ");
    const words = searchText(cleaned)
        .split(" ")
        .filter((w) => w.length > 0 && !qualityWords.has(w));
    const key = words.join(" ");
    return key.length >= MIN_KEY ? key : null;
}

/** Copies must be from the same country, or one of them has no country tag. */
export const sameRegion = (a: string | null | undefined, b: string | null | undefined): boolean => a == null || b == null || a === b;

/** A live channel that might be a backup copy of another. */
export interface CopyChannel {
    id: string;
    name: string;
    group?: string;
    region?: string | null;
}

/**
 * Other copies of `failed` in `all`, best first like auto-tune (recently dead last, then known-good, then sharper).
 * Empty when backup copies are off or none match. The failed id itself is never returned.
 */
export function findCopies(
    failed: CopyChannel,
    all: readonly CopyChannel[],
    options: {
        backupCopies?: boolean;
        tried?: ReadonlySet<string>;
        health?: (id: string) => { okAt: number; deadAt: number };
        now?: number;
    } = {},
): string[] {
    if (options.backupCopies === false) return [];
    const key = copyKey(failed.name);
    if (!key) return [];
    const tried = options.tried ?? new Set<string>();
    const now = options.now ?? Date.now();
    const failedRegion = failed.region ?? regionTag(failed.name, failed.group ?? "");
    const candidates: TuneCandidate[] = [];
    for (const channel of all) {
        if (channel.id === failed.id || tried.has(channel.id)) continue;
        if (copyKey(channel.name) !== key) continue;
        const region = channel.region ?? regionTag(channel.name, channel.group ?? "");
        if (!sameRegion(failedRegion, region)) continue;
        const remembered = options.health?.(channel.id) ?? { okAt: 0, deadAt: 0 };
        candidates.push({
            id: channel.id,
            name: channel.name,
            group: channel.group ?? "",
            region,
            nameMatch: true,
            guideMatch: false,
            okAt: remembered.okAt,
            deadAt: remembered.deadAt,
        });
    }
    return rankForTune(candidates, now).map((c) => c.id);
}

/** What the player should do after a live stream dies for good (retries already spent, or skipped). */
export type AfterRetries = "backups" | "error";

export function afterRetries(live: boolean, backupCopies: boolean): AfterRetries {
    return live && backupCopies ? "backups" : "error";
}

/**
 * Drives trying backup copies one at a time through the app's one-connection play path (Android Failover.kt).
 * The platform closes the old stream before opening the next; this only picks ids and timeouts.
 */
export interface BackupSearchHooks {
    /** Puts the copy with this id in the current spot and starts it (one connection). */
    swapTo: (id: string) => void | Promise<void>;
    /** "Trying a backup copy (2 of 3)" for a 1-based position and total, or hides the note for null. */
    onStatus: (at: { at: number; of: number } | null) => void;
    /** A copy plays. */
    onFound: (id: string) => void;
    /** Nothing worked. */
    onGiveUp: () => void;
    /** A copy failed to play. */
    onDead?: (id: string) => void;
    /** How long a copy gets to show a picture, in ms (Settings › Auto-tune wait). */
    timeoutMs: () => number;
    /**
     * Runs `fn` after `ms` and returns a cancel function. Injected so this module stays free of DOM / Node timer
     * types (Hermes and the shared typecheck have neither).
     */
    schedule: (ms: number, fn: () => void) => () => void;
}

export class BackupSearch {
    private copies: string[] = [];
    private position = -1;
    private cancelProbe: (() => void) | undefined;
    private generation = 0;
    private readonly hooks: BackupSearchHooks;
    searching = false;

    constructor(hooks: BackupSearchHooks) {
        this.hooks = hooks;
    }

    /** Channel `failedId` died for good: try its copies. False when there are none. */
    begin(ids: readonly string[]): boolean {
        this.clearProbe();
        if (!ids.length) {
            this.searching = false;
            this.copies = [];
            this.position = -1;
            return false;
        }
        this.copies = [...ids];
        this.position = -1;
        this.tryNext();
        return true;
    }

    /** The copy being tried showed a picture. */
    pictured(): void {
        if (!this.searching) return;
        const id = this.copies[this.position];
        if (!id) return;
        this.clearProbe();
        this.searching = false;
        this.hooks.onStatus(null);
        this.hooks.onFound(id);
        this.copies = [];
        this.position = -1;
    }

    /** The copy being tried failed, or waited too long. */
    failCurrent(): void {
        const id = this.copies[this.position];
        if (!id) return;
        this.clearProbe();
        this.hooks.onDead?.(id);
        this.tryNext();
    }

    /** The player moved to channel `id`: unless that's the copy being tried, stop looking. */
    onChannelChanged(id: string): void {
        if (this.searching && this.copies[this.position] === id) return;
        this.cancel();
    }

    cancel(): void {
        this.clearProbe();
        if (this.searching) this.hooks.onStatus(null);
        this.searching = false;
        this.copies = [];
        this.position = -1;
        this.generation++;
    }

    release(): void {
        this.cancel();
    }

    private tryNext(): void {
        this.position++;
        const id = this.copies[this.position];
        if (!id) {
            this.searching = false;
            this.hooks.onStatus(null);
            this.hooks.onGiveUp();
            this.copies = [];
            this.position = -1;
            return;
        }
        this.searching = true;
        this.hooks.onStatus({ at: this.position + 1, of: this.copies.length });
        const mine = ++this.generation;
        void Promise.resolve(this.hooks.swapTo(id)).catch(() => {
            if (mine === this.generation) this.failCurrent();
        });
        const wait = Math.max(5_000, this.hooks.timeoutMs());
        this.cancelProbe = this.hooks.schedule(wait, () => {
            if (mine === this.generation && this.searching && this.copies[this.position] === id) this.failCurrent();
        });
    }

    private clearProbe(): void {
        this.cancelProbe?.();
        this.cancelProbe = undefined;
    }
}
