// Channel health scan for the TV apps (docs/decisions/channel-scan.md): the same rules as Android's
// `core/ChannelScan` and `core/ScanEngine`, in plain TypeScript so Samsung and Vega share them. A probe opens the
// stream with fetch (first 16 KB), never the player, and only while nothing is watching — one connection at a time.
// No `tuned-core` import: the pure rules stay testable without a Kotlin/JS build. `@tuned/shared/channel-scan`.
import { radioChannel, sportyChannel } from "./events.ts";
import type { AbortSignalLike, Fetch, HttpResponse, KeyValueStore } from "./platform.ts";
import { searchText } from "./search.ts";

/** Put among the hidden keys (with countries and groups) to leave out channels scans have hidden. */
export const SCAN_HIDDEN_KEY = "scan:dead";

export const SCAN_TIMEOUT_MS = 10_000;
export const SCAN_SAMPLE_BYTES = 16 * 1024;
export const HIDE_AFTER = 2;
export const MIN_APART_MS = 6 * 60 * 60_000;
/** Another channel's picture counts within this long of a play failure. */
export const OTHER_PLAYED_WITHIN_MS = 10 * 60_000;

export type ScanFailure = "HTTP" | "NO_DATA" | "NOT_VIDEO" | "TIMEOUT" | "CONNECTION" | "ACCOUNT" | "PLAYBACK";

export type ScanServer = "UP" | "DOWN" | "BUSY" | "UNKNOWN";

export type ScanOutcome = "DONE" | "NO_INTERNET" | "SERVER_DOWN" | "ACCOUNT_BUSY";

export interface ScanRecord {
    readonly failures: number;
    readonly firstFailAt: number;
    readonly lastFailAt: number;
    readonly lastOkAt: number;
    readonly reason: ScanFailure | null;
    /** The person showed it again: scans never hide it after that. */
    readonly kept: boolean;
}

export const emptyRecord = (): ScanRecord => ({
    failures: 0,
    firstFailAt: 0,
    lastFailAt: 0,
    lastOkAt: 0,
    reason: null,
    kept: false,
});

export const recordHidden = (r: ScanRecord): boolean => !r.kept && r.failures >= HIDE_AFTER;

/** Whether saving `next` after `previous` newly hides the channel or brings it back. */
export type HideChange = "NONE" | "HIDDEN" | "RESTORED";

export function hideChange(previous: ScanRecord | null | undefined, next: ScanRecord): HideChange {
    const wasHidden = previous ? recordHidden(previous) : false;
    const nowHidden = recordHidden(next);
    if (wasHidden && !nowHidden) return "RESTORED";
    if (!wasHidden && nowHidden) return "HIDDEN";
    return "NONE";
}

const ACCOUNT_CODES = new Set([401, 403, 407, 429, 458, 509]);
const PLAYLIST_PROBE = 16;
const TEXT_PROBE = 256;
const PRINTABLE_MIN = 0x20;
const PRINTABLE_MAX = 0x7e;

/** One look at a stream: null when it works. */
export function classify(code: number | null, bytes: Uint8Array, timedOut: boolean, connectionFailed: boolean): ScanFailure | null {
    if (connectionFailed) return "CONNECTION";
    if (code === null) return timedOut ? "TIMEOUT" : "CONNECTION";
    if (ACCOUNT_CODES.has(code)) return "ACCOUNT";
    if (code < 200 || code > 299) return "HTTP";
    if (bytes.length === 0) return timedOut ? "TIMEOUT" : "NO_DATA";
    if (isText(bytes) && !isPlaylist(bytes)) return "NOT_VIDEO";
    return null;
}

export function isPlaylist(bytes: Uint8Array): boolean {
    // UTF-8 BOM (EF BB BF) or a decoded FEFF, then optional whitespace, then #EXTM3U.
    let offset = 0;
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) offset = 3;
    const head = decodeHead(bytes.subarray(offset), PLAYLIST_PROBE)
        .replace(/^\uFEFF/, "")
        .trimStart();
    return head.startsWith("#EXTM3U");
}

export function isText(bytes: Uint8Array): boolean {
    const n = Math.min(bytes.length, TEXT_PROBE);
    if (n === 0) return false;
    for (let i = 0; i < n; i++) {
        const v = bytes[i]!;
        if (v === 9 || v === 10 || v === 13) continue;
        if (v < PRINTABLE_MIN || v > PRINTABLE_MAX) return false;
    }
    return true;
}

/** The first segment or variant an HLS playlist points at, resolved against `base`. */
export function firstUri(playlist: string, base: string): string | null {
    const line = playlist
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l.length > 0 && !l.startsWith("#"));
    if (!line) return null;
    return resolveUri(base, line);
}

function resolveUri(base: string, ref: string): string {
    if (ref.includes("://")) return ref;
    if (ref.startsWith("/")) {
        const scheme = base.slice(0, base.indexOf("://"));
        const host = base.slice(base.indexOf("://") + 3).split("/")[0] ?? "";
        return `${scheme}://${host}${ref}`;
    }
    const noQuery = base.split("?")[0] ?? base;
    const dir = noQuery.slice(0, noQuery.lastIndexOf("/") + 1);
    return dir + ref;
}

export function afterOk(previous: ScanRecord | null | undefined, now: number): ScanRecord {
    return { ...emptyRecord(), lastOkAt: now, kept: previous?.kept ?? false };
}

/** A failure the scan blamed on the channel. Two in the same scan, or close together, count once. */
export function afterFailure(previous: ScanRecord | null | undefined, failure: ScanFailure, now: number): ScanRecord {
    const p = previous ?? emptyRecord();
    if (p.failures === 0) return { ...p, failures: 1, firstFailAt: now, lastFailAt: now, reason: failure };
    if (now - p.lastFailAt < MIN_APART_MS) return { ...p, reason: failure };
    return { ...p, failures: p.failures + 1, lastFailAt: now, reason: failure };
}

export function keep(previous: ScanRecord | null | undefined): ScanRecord {
    return { ...emptyRecord(), lastOkAt: previous?.lastOkAt ?? 0, kept: true };
}

export function blameOnPlay(internetUp: boolean, server: ScanServer, anotherChannelPlayed: boolean): boolean {
    return internetUp && anotherChannelPlayed && (server === "UP" || server === "UNKNOWN");
}

export function afterPlayFailure(previous: ScanRecord | null | undefined, now: number): ScanRecord {
    const p = previous ?? emptyRecord();
    return {
        ...p,
        failures: Math.max(p.failures, HIDE_AFTER),
        firstFailAt: p.firstFailAt > 0 ? p.firstFailAt : now,
        lastFailAt: now,
        reason: "PLAYBACK",
    };
}

/**
 * Empty event / PPV slots named like "NO EVENT STREAMING" (core/Placeholders.kt). Goes by the normalized name alone.
 */
export function isPlaceholder(name: string): boolean {
    const text = ` ${searchText(name)}`;
    return text.includes(" no event") || text.includes(" no live event");
}

export interface ScanIo {
    now(): number;
    /** One short look at a channel's stream; null when it works. */
    probe(id: string): Promise<ScanFailure | null>;
    internetUp(): Promise<boolean>;
    server(): Promise<ScanServer>;
    pause(ms: number): Promise<void>;
    recordOk(id: string): Promise<void>;
    recordFailure(id: string, failure: ScanFailure): Promise<void>;
    progress(done: number, total: number): void;
    /** True when the scan should stop early (Back / Stop). */
    cancelled?(): boolean;
}

/** Apply a hide/restore delta from recording [previous] → [next]. */
export function noteHideChange(
    previous: ScanRecord | null | undefined,
    next: ScanRecord,
    counts: { hidden: number; restored: number },
): void {
    const change = hideChange(previous, next);
    if (change === "HIDDEN") counts.hidden++;
    else if (change === "RESTORED") counts.restored++;
}

export interface ScanResult {
    readonly outcome: ScanOutcome;
    readonly checked: number;
    readonly working: number;
    readonly failed: number;
    readonly unsure: number;
}

type Step = { kind: "done" } | { kind: "later" } | { kind: "stop"; outcome: ScanOutcome };

/** Between channels, so a scan never hammers the server. */
export const PACE_MS = 750;
/** A channel that played this recently shows streams are getting through. */
export const RECENT_OK_MS = 20_000;
export const RETRY_MS = 60_000;
export const SERVER_TRIES = 3;
export const INTERNET_WAITS = 5;

/**
 * Runs a channel scan one channel at a time through `io`, deciding whose fault each failure is before anything is
 * recorded against a channel (internet, then server, then other channels).
 */
export class ScanEngine {
    private readonly io: ScanIo;
    private control: string | null = null;
    private lastOkAt = Number.MIN_SAFE_INTEGER / 2;
    private working = 0;
    private failed = 0;
    private dropped = 0;
    private strikes = 0;
    private readonly pending: { id: string; failure: ScanFailure }[] = [];

    constructor(io: ScanIo) {
        this.io = io;
    }

    async run(channels: readonly string[], knownGood: string | null): Promise<ScanResult> {
        this.control = knownGood;
        const early = await this.preflight();
        if (early) return { outcome: early, checked: 0, working: 0, failed: 0, unsure: 0 };
        const later: string[] = [];
        for (let index = 0; index < channels.length; index++) {
            if (this.io.cancelled?.()) break;
            const id = channels[index]!;
            const step = await this.check(id);
            if (step.kind === "later") later.push(id);
            else if (step.kind === "stop") return this.stop(step.outcome, later.length);
            this.io.progress(index + 1, channels.length);
            await this.io.pause(PACE_MS);
        }
        let unsure = 0;
        for (let index = 0; index < later.length; index++) {
            if (this.io.cancelled?.()) break;
            const id = later[index]!;
            const step = await this.check(id);
            if (step.kind === "later") unsure++;
            else if (step.kind === "stop") return this.stop(step.outcome, unsure + later.length - index);
            await this.io.pause(PACE_MS);
        }
        const outcome = await this.settlePending();
        return { outcome, checked: this.working + this.failed, working: this.working, failed: this.failed, unsure: unsure + this.dropped };
    }

    private stop(outcome: ScanOutcome, waiting: number): ScanResult {
        this.dropped += this.pending.length;
        this.pending.length = 0;
        return {
            outcome,
            checked: this.working + this.failed,
            working: this.working,
            failed: this.failed,
            unsure: waiting + this.dropped,
        };
    }

    private async preflight(): Promise<ScanOutcome | null> {
        if (!(await this.awaitInternet())) return "NO_INTERNET";
        let server = await this.io.server();
        let tries = 1;
        while ((server === "DOWN" || server === "BUSY") && tries < SERVER_TRIES) {
            await this.io.pause(RETRY_MS);
            server = await this.io.server();
            tries++;
        }
        if (server === "DOWN") return "SERVER_DOWN";
        if (server === "BUSY") return "ACCOUNT_BUSY";
        return null;
    }

    private async check(id: string): Promise<Step> {
        this.strikes = 0;
        let step: Step | null = null;
        while (step === null) step = await this.attempt(id);
        return step;
    }

    private async attempt(id: string): Promise<Step | null> {
        const failure = await this.io.probe(id);
        if (!failure) return this.ok(id);
        if (!(await this.io.internetUp())) return (await this.awaitInternet()) ? null : { kind: "stop", outcome: "NO_INTERNET" };
        if (this.io.now() - this.lastOkAt <= RECENT_OK_MS) {
            this.pending.push({ id, failure });
            return { kind: "done" };
        }
        const server = await this.io.server();
        let streamsFlow = false;
        if (server === "DOWN" || server === "BUSY") streamsFlow = false;
        else {
            const other = this.control && this.control !== id ? this.control : null;
            if (!other) return { kind: "later" };
            streamsFlow = (await this.io.probe(other)) === null;
        }
        if (streamsFlow) {
            this.lastOkAt = this.io.now();
            this.pending.push({ id, failure });
            await this.settled();
            return { kind: "done" };
        }
        this.dropped += this.pending.length;
        this.pending.length = 0;
        if (++this.strikes >= SERVER_TRIES) {
            return { kind: "stop", outcome: server === "BUSY" ? "ACCOUNT_BUSY" : "SERVER_DOWN" };
        }
        await this.io.pause(RETRY_MS);
        return null;
    }

    private async ok(id: string): Promise<Step> {
        await this.settled();
        await this.io.recordOk(id);
        this.control = id;
        this.lastOkAt = this.io.now();
        this.working++;
        return { kind: "done" };
    }

    private async settled(): Promise<void> {
        for (const { id, failure } of this.pending) {
            await this.io.recordFailure(id, failure);
            this.failed++;
        }
        this.pending.length = 0;
    }

    private async settlePending(): Promise<ScanOutcome> {
        if (this.pending.length === 0) return "DONE";
        const other = this.control && !this.pending.some((p) => p.id === this.control) ? this.control : null;
        if (other !== null && (await this.io.probe(other)) === null) {
            await this.settled();
            return "DONE";
        }
        this.dropped += this.pending.length;
        this.pending.length = 0;
        return other === null ? "DONE" : "SERVER_DOWN";
    }

    private async awaitInternet(): Promise<boolean> {
        for (let i = 0; i < INTERNET_WAITS; i++) {
            if (await this.io.internetUp()) return true;
            await this.io.pause(RETRY_MS);
        }
        return this.io.internetUp();
    }
}

export interface ScanSummary {
    readonly finishedAt: number;
    readonly outcome: ScanOutcome;
    readonly checked: number;
    readonly working: number;
    readonly failed: number;
    readonly unsure: number;
    /** Channels this scan newly hid (second separate failure). */
    readonly hidden: number;
    /** Channels this scan brought back after finding them working. */
    readonly restored: number;
}

/** Live counts while a scan runs. */
export interface ScanLiveStats {
    readonly done: number;
    readonly total: number;
    readonly working: number;
    readonly failed: number;
    readonly hidden: number;
    readonly restored: number;
    readonly startedAt: number;
}

export interface ScanReportRow {
    readonly itemId: string;
    readonly name: string;
    readonly group: string;
    readonly hidden: boolean;
    readonly reason: ScanFailure | null;
    readonly lastFailAt: number;
}

const RECORDS_KEY = "channel_scan.records";
const SUMMARY_KEY = "channel_scan.summary";

/** What the device remembers about channels between scans, keyed by item id. */
export class ScanStore {
    private readonly store: KeyValueStore;
    private readonly prefix: string;
    private cache: Record<string, ScanRecord> | null = null;

    constructor(store: KeyValueStore, prefix = "") {
        this.store = store;
        this.prefix = prefix;
    }

    private key(name: string): string {
        return this.prefix + name;
    }

    async load(): Promise<Record<string, ScanRecord>> {
        if (this.cache) return this.cache;
        try {
            const raw = await this.store.get(this.key(RECORDS_KEY));
            this.cache = raw ? (JSON.parse(raw) as Record<string, ScanRecord>) : {};
        } catch {
            this.cache = {};
        }
        return this.cache;
    }

    async get(id: string): Promise<ScanRecord | null> {
        const all = await this.load();
        return all[id] ?? null;
    }

    async save(id: string, record: ScanRecord): Promise<void> {
        const all = await this.load();
        all[id] = record;
        this.cache = all;
        await this.store.set(this.key(RECORDS_KEY), JSON.stringify(all));
    }

    async unhide(ids: readonly string[]): Promise<void> {
        if (ids.length === 0) return;
        const all = await this.load();
        for (const id of ids) {
            const r = all[id];
            if (!r) continue;
            all[id] = { ...r, failures: 0, reason: null };
        }
        this.cache = all;
        await this.store.set(this.key(RECORDS_KEY), JSON.stringify(all));
    }

    async clear(): Promise<void> {
        this.cache = {};
        await this.store.set(this.key(RECORDS_KEY), "{}");
        await this.store.set(this.key(SUMMARY_KEY), "");
    }

    async summary(): Promise<ScanSummary | null> {
        try {
            const raw = await this.store.get(this.key(SUMMARY_KEY));
            if (!raw) return null;
            const parsed = JSON.parse(raw) as Partial<ScanSummary>;
            if (typeof parsed.finishedAt !== "number" || !parsed.outcome) return null;
            return {
                finishedAt: parsed.finishedAt,
                outcome: parsed.outcome,
                checked: parsed.checked ?? 0,
                working: parsed.working ?? 0,
                failed: parsed.failed ?? 0,
                unsure: parsed.unsure ?? 0,
                hidden: parsed.hidden ?? 0,
                restored: parsed.restored ?? 0,
            };
        } catch {
            return null;
        }
    }

    async setSummary(summary: ScanSummary): Promise<void> {
        await this.store.set(this.key(SUMMARY_KEY), JSON.stringify(summary));
    }

    async hiddenIds(hideDead: boolean): Promise<Set<string>> {
        if (!hideDead) return new Set();
        const all = await this.load();
        return new Set(
            Object.entries(all)
                .filter(([, r]) => recordHidden(r))
                .map(([id]) => id),
        );
    }

    async report(names: Map<string, { name: string; group: string }>): Promise<ScanReportRow[]> {
        const all = await this.load();
        const rows: ScanReportRow[] = [];
        for (const [itemId, record] of Object.entries(all)) {
            if (record.failures <= 0 && !record.reason) continue;
            const meta = names.get(itemId);
            rows.push({
                itemId,
                name: meta?.name ?? itemId,
                group: meta?.group ?? "",
                hidden: recordHidden(record),
                reason: record.reason,
                lastFailAt: record.lastFailAt,
            });
        }
        return rows.sort((a, b) => b.lastFailAt - a.lastFailAt);
    }
}

export interface ProbeLook {
    readonly failure: ScanFailure | null;
}

/**
 * Reads the start of a stream; for an HLS playlist, the start of what it points at (two levels at most). This is a
 * stream connection: the app must only call it while the player is idle.
 */
export async function probeUrl(
    fetch: Fetch,
    url: string,
    options: {
        headers?: Record<string, string>;
        timeoutMs?: number;
        signal?: AbortSignalLike;
        depth?: number;
    } = {},
): Promise<ProbeLook> {
    const depth = options.depth ?? 0;
    const timeoutMs = options.timeoutMs ?? SCAN_TIMEOUT_MS;
    let code: number | null = null;
    let bytes: Uint8Array = new Uint8Array(0);
    let timedOut = false;
    let failed = false;
    // Shared tsconfig has no DOM lib; use globalThis like recording.ts.
    const timers = globalThis as {
        setTimeout?: (fn: () => void, delay: number) => unknown;
        clearTimeout?: (id: unknown) => void;
    };
    let timedOutHandle: unknown;
    const outer = options.signal;
    try {
        const raced = await Promise.race([
            fetch(url, { headers: options.headers, signal: outer }).then((r) => ({ kind: "ok" as const, r })),
            new Promise<{ kind: "timeout" }>((resolve) => {
                timedOutHandle = timers.setTimeout?.(() => resolve({ kind: "timeout" }), timeoutMs);
            }),
        ]);
        if (raced.kind === "timeout") {
            timedOut = true;
        } else {
            code = raced.r.status;
            if (raced.r.ok) bytes = await readSample(raced.r, SCAN_SAMPLE_BYTES);
        }
    } catch {
        if (!timedOut) failed = true;
    } finally {
        if (timedOutHandle !== undefined) timers.clearTimeout?.(timedOutHandle);
    }
    const failure = classify(code, bytes, timedOut, failed);
    if (failure === null && depth < 2 && isPlaylist(bytes)) {
        const next = firstUri(decodeHead(bytes, bytes.length), url);
        if (!next) return { failure: "NO_DATA" };
        return probeUrl(fetch, next, { ...options, depth: depth + 1 });
    }
    return { failure };
}

async function readSample(response: HttpResponse, limit: number): Promise<Uint8Array> {
    const reader = response.body?.getReader?.();
    if (reader) {
        const chunks: Uint8Array[] = [];
        let total = 0;
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value) continue;
            const take = Math.min(value.length, limit - total);
            if (take > 0) {
                const slice: Uint8Array = value.length === take ? value : value.subarray(0, take);
                chunks.push(slice);
                total += take;
            }
            if (total >= limit) {
                await reader.cancel().catch(() => undefined);
                break;
            }
        }
        const out = new Uint8Array(total);
        let at = 0;
        for (const c of chunks) {
            out.set(c, at);
            at += c.length;
        }
        return out;
    }
    // Platforms without a streaming body (Vega): read text and keep the code units. Binary streams look non-text
    // either way; playlists and error pages are ASCII.
    const text = await response.text();
    const n = Math.min(text.length, limit);
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = text.charCodeAt(i) & 0xff;
    return out;
}

function decodeHead(bytes: Uint8Array, max: number): string {
    const n = Math.min(bytes.length, max);
    let s = "";
    for (let i = 0; i < n; i++) s += String.fromCharCode(bytes[i]!);
    return s;
}

const AUTH = /"auth"\s*:\s*"?(\d+)/;
const ACTIVE_CONS = /"active_cons"\s*:\s*"?(\d+)/;
const MAX_CONS = /"max_connections"\s*:\s*"?(\d+)/;

/** Whether an Xtream account answer says the login is good (core/XtreamAccount.accepted). */
export function xtreamAccepted(body: string): boolean | null {
    const m = AUTH.exec(body);
    if (!m) return null;
    return m[1] !== "0";
}

/** Whether every allowed connection is already in use (core/XtreamAccount.connectionsFull). */
export function xtreamConnectionsFull(body: string): boolean | null {
    const a = ACTIVE_CONS.exec(body);
    const m = MAX_CONS.exec(body);
    if (!a || !m) return null;
    const active = Number(a[1]);
    const max = Number(m[1]);
    if (!Number.isFinite(active) || !Number.isFinite(max) || max <= 0) return false;
    return active >= max;
}

/** Xtream account answer → server state for the scan (not a stream). */
export function serverFromAccountBody(body: string, httpOk: boolean): ScanServer {
    if (!httpOk || xtreamAccepted(body) === false) return "DOWN";
    if (xtreamConnectionsFull(body) === true) return "BUSY";
    return "UP";
}

const ETA_READY_MS = 3_000;
const ETA_HIDE_BELOW_MS = 5_000;

/** About how long a countable job has left (core/Eta), as "s:15", "m:3" or "h:1". */
export function scanEta(done: number, total: number, startedAt: number, now: number): string | null {
    if (total <= 0 || done <= 0 || done >= total || startedAt <= 0) return null;
    const elapsed = now - startedAt;
    if (elapsed < ETA_READY_MS) return null;
    const rate = done / elapsed;
    if (rate <= 0) return null;
    const left = (total - done) / rate;
    if (left < ETA_HIDE_BELOW_MS) return null;
    if (left < 90_000) return `s:${Math.max(5, Math.round(((left + 2_500) / 5_000) * 5))}`;
    if (left < 90 * 60_000) return `m:${Math.max(1, Math.round((left + 30_000) / 60_000))}`;
    return `h:${Math.max(1, Math.floor(left / 3_600_000))}`;
}

const HEADER_NAMES: Record<string, string> = {
    "user-agent": "User-Agent",
    referer: "Referer",
    referrer: "Referer",
    origin: "Origin",
    cookie: "Cookie",
};

/** Split a stored link into address + headers (Kodi `|User-Agent=…` form; core/StreamLink). */
export function splitStreamLink(link: string): { url: string; headers: Record<string, string> } {
    const bar = link.indexOf("|");
    if (bar < 0 || !link.slice(bar).includes("=")) return { url: link, headers: {} };
    const headers: Record<string, string> = {};
    for (const pair of link.slice(bar + 1).split("&")) {
        const eq = pair.indexOf("=");
        if (eq <= 0) continue;
        const name = HEADER_NAMES[pair.slice(0, eq).trim().toLowerCase()];
        if (!name) continue;
        let value = pair.slice(eq + 1);
        try {
            value = decodeURIComponent(value.replace(/\+/g, " "));
        } catch {
            // keep raw
        }
        value = value.trim();
        if (value) headers[name] = value;
    }
    return { url: link.slice(0, bar).trim(), headers };
}

export interface ScanChannel {
    readonly id: string;
    readonly name: string;
    readonly group: string;
    readonly url: string;
}

export interface ChannelHealthRunnerDeps {
    channels: () => Promise<readonly ScanChannel[]> | readonly ScanChannel[];
    playing: () => boolean;
    hidePlaceholders: () => boolean;
    hideDead: () => boolean;
    hideFailedOnPlay: () => boolean;
    resolveUrl?: (url: string) => Promise<string>;
    serverStatus: () => Promise<ScanServer>;
    internetUp: () => Promise<boolean>;
    logInfo?: (message: string) => void;
    logError?: (message: string, error: unknown) => void;
    onChange?: () => void;
    now?: () => number;
    pause?: (ms: number) => Promise<void>;
}

/** Filters out placeholder channels and scan-hidden dead channels (never hiding sports/PPV or radio). */
export function filterDeadChannels<T extends { readonly id: string; readonly name: string }>(
    channels: readonly T[],
    groupOf: (channel: T) => string,
    dead: ReadonlySet<string>,
    hidePlaceholders: boolean,
): T[] {
    return channels.filter((c) => {
        if (hidePlaceholders && isPlaceholder(c.name)) return false;
        const group = groupOf(c);
        if (dead.has(c.id) && !sportyChannel(c.name, group) && !radioChannel(c.name, group)) return false;
        return true;
    });
}

function runnerPause(ms: number): Promise<void> {
    return new Promise((resolve) => {
        const set = (globalThis as { setTimeout?: (fn: () => void, delay: number) => unknown }).setTimeout;
        if (set) set(() => resolve(), ms);
        else resolve();
    });
}

/**
 * Shared channel-health runner for TV apps: drives [ScanEngine] against [ScanStore], pauses while the player holds
 * the one connection, and hides channels that fail on play when internet + server + another picture blame the channel.
 */
export class ChannelHealthRunner {
    readonly store: ScanStore;
    private readonly fetch: Fetch;
    private readonly deps: ChannelHealthRunnerDeps;
    private stopRequested = false;
    private running: Promise<ScanResult | null> | null = null;
    private lastPictureAt = 0;
    progress: ScanLiveStats | null = null;
    summary: ScanSummary | null = null;
    dead = new Set<string>();

    constructor(kv: KeyValueStore, fetch: Fetch, deps: ChannelHealthRunnerDeps) {
        this.store = new ScanStore(kv);
        this.fetch = fetch;
        this.deps = deps;
    }

    private now(): number {
        return this.deps.now ? this.deps.now() : Date.now();
    }

    private pause(ms: number): Promise<void> {
        return this.deps.pause ? this.deps.pause(ms) : runnerPause(ms);
    }

    notePicture(): void {
        this.lastPictureAt = this.now();
    }

    async boot(): Promise<void> {
        this.summary = await this.store.summary();
        await this.refreshDead();
    }

    async loadSummary(): Promise<void> {
        this.summary = await this.store.summary();
        this.deps.onChange?.();
    }

    async refreshDead(): Promise<void> {
        this.dead = await this.store.hiddenIds(this.deps.hideDead());
        this.deps.onChange?.();
    }

    async forget(): Promise<void> {
        await this.store.clear();
        this.summary = null;
        this.dead = new Set();
        this.progress = null;
        this.deps.onChange?.();
    }

    stop(): void {
        this.stopRequested = true;
    }

    async showAgain(id: string): Promise<void> {
        await this.store.save(id, keep(await this.store.get(id)));
        await this.refreshDead();
    }

    async maybeHideAfterPlayFailure(channel: ScanChannel): Promise<void> {
        if (!this.deps.hideFailedOnPlay()) return;
        if (sportyChannel(channel.name, channel.group) || radioChannel(channel.name, channel.group)) return;
        const prev = await this.store.get(channel.id);
        if (prev?.kept) return;
        const now = this.now();
        const pictured = this.lastPictureAt > 0 && now - this.lastPictureAt <= OTHER_PLAYED_WITHIN_MS;
        const up = await this.deps.internetUp();
        const server = await this.deps.serverStatus();
        if (!blameOnPlay(up, server, pictured)) return;
        await this.store.save(channel.id, afterPlayFailure(prev, now));
        await this.refreshDead();
        this.deps.logInfo?.(`Hid ${channel.name} after play failure`);
    }

    start(onChange?: () => void): Promise<ScanResult | null> {
        if (this.running) return this.running;
        this.stopRequested = false;
        const notify = () => {
            this.deps.onChange?.();
            onChange?.();
        };
        this.running = this.run(notify).finally(() => {
            this.running = null;
            this.stopRequested = false;
        });
        return this.running;
    }

    private async run(onChange: () => void): Promise<ScanResult | null> {
        try {
            const all = await this.deps.channels();
            const hidePh = this.deps.hidePlaceholders();
            const channels = all.filter((c) => !(hidePh && isPlaceholder(c.name)));
            const records = await this.store.load();
            const release = Object.entries(records)
                .filter(([id, r]) => {
                    if (!recordHidden(r)) return false;
                    const channel = all.find((c) => c.id === id);
                    if (!channel) return false;
                    return sportyChannel(channel.name, channel.group) || radioChannel(channel.name, channel.group);
                })
                .map(([id]) => id);
            await this.store.unhide(release);

            const byId = new Map(channels.map((c) => [c.id, c]));
            const knownGood =
                Object.entries(await this.store.load())
                    .sort((a, b) => b[1].lastOkAt - a[1].lastOkAt)
                    .find(([, r]) => r.lastOkAt > 0)?.[0] ?? null;
            const startedAt = this.now();
            const counts = { working: 0, failed: 0, hidden: 0, restored: 0 };
            this.progress = { done: 0, total: channels.length, startedAt, ...counts };
            onChange();
            this.deps.logInfo?.(`Starting channel scan (${channels.length})`);
            const result = await new ScanEngine(this.io(byId, onChange, startedAt, counts)).run(
                channels.map((c) => c.id),
                knownGood,
            );
            this.summary = {
                finishedAt: this.now(),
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
            this.deps.logInfo?.(
                `Scan finished: ${result.outcome} · ${result.working} working · ${result.failed} failed · ${counts.hidden} hidden · ${counts.restored} restored`,
            );
            return result;
        } catch (error) {
            this.deps.logError?.("Scan failed", error);
            this.progress = null;
            onChange();
            return null;
        }
    }

    private io(
        channels: Map<string, ScanChannel>,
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
            now: () => self.now(),
            cancelled: () => self.stopRequested,
            progress: publish,
            pause: (ms) => self.pause(ms),
            internetUp: () => self.deps.internetUp(),
            server: () => self.deps.serverStatus(),
            async probe(id) {
                await self.waitIdle();
                if (self.stopRequested) return "CONNECTION";
                const item = channels.get(id);
                if (!item?.url) return "HTTP";
                const parts = splitStreamLink(item.url);
                let url = parts.url;
                if (self.deps.resolveUrl) {
                    try {
                        url = await self.deps.resolveUrl(parts.url);
                    } catch {
                        return "CONNECTION";
                    }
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
                const next = afterOk(prev, self.now());
                noteHideChange(prev, next, counts);
                await self.store.save(id, next);
                counts.working++;
            },
            async recordFailure(id, failure) {
                const item = channels.get(id);
                const prev = await self.store.get(id);
                const next = afterFailure(prev, failure, self.now());
                if (item && (sportyChannel(item.name, item.group) || radioChannel(item.name, item.group))) {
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
            await this.pause(400);
            if (this.stopRequested) return;
        }
    }
}
