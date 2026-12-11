// Search's "In the guide" over the whole playlist (docs/decisions/tv-parity.md › Whole-guide search on Vega): programme
// titles and times kept on the stick's own store, not in memory, so every channel and the same 7 days as Android fit.
//
// The guide is split into shards by a hash of each channel's guide key, about 40 keys to a shard. A shard is one string:
// its keys on the first line, then one line per title ("search text", the title as shown, and every showing as
// key:start+length in base 36 seconds). A title that repeats all week is written once. Search never parses a shard:
// it looks for the typed word with indexOf and reads only the lines that have it, so a shard with no match costs one
// string scan. Shards read from the store stay in memory up to CACHE_CHARS, the oldest read going first, so a usual
// guide is searched from memory after the first query and a huge one never grows past that.
//
// Filling is by shard, so each is written once however many channels it has: the caller asks which shards are due
// (never filled, a day old, or a channel failed), reads those channels' guides, and hands the shard back whole.
import { contentWords, matcher, searchText } from "@tuned/shared/search";
import { GUIDE_SEARCH_DAYS, GUIDE_SEARCH_LIMIT } from "@tuned/shared/guide";
import { PREFIX, type Store } from "./storage";

/** Channels' guide keys to a shard, give or take the hash. */
const KEYS_PER_SHARD = 40;
const MAX_SHARDS = 512;
/** A shard is read again from the provider once it is this old. */
export const GUIDE_INDEX_STALE_MS = 24 * 3600_000;
/**
 * Shard text kept in memory between searches, in characters (a character is one or two bytes in Hermes). A guide under
 * this is searched without touching the store after its first query.
 */
export const GUIDE_INDEX_CACHE_CHARS = 6_000_000;
const DAY = 24 * 3600_000;

export const guideIndexHead = (playlistId: string) => `${PREFIX}guideIndex.${playlistId}`;
export const guideIndexPrefix = (playlistId: string) => `${PREFIX}guideIndex.${playlistId}:`;

export interface IndexProgramme {
    title: string;
    start: number;
    stop: number;
}

export interface IndexHit extends IndexProgramme {
    /** The guide key the programme is under; the caller knows which channel that is. */
    key: string;
}

/** One shard still to fill, and the guide keys that belong in it. */
export interface ShardPlan {
    shard: number;
    keys: string[];
}

interface Head {
    v: 1;
    shards: number;
    /** When each shard was written, 0 for never. */
    at: number[];
    /** Shards where a channel's guide couldn't be read, so they're asked for again at the next fill. */
    bad: number[];
    chars: number[];
    keys?: number[];
}

/** A guide key is one field of a tab-separated line. */
export function guideKey(raw: string): string {
    return raw.replace(/[\t\n\r]+/g, " ");
}

function hashKey(key: string): number {
    // FNV-1a: the same key lands in the same shard every time, on any engine.
    let hash = 0x811c9dc5;
    for (let i = 0; i < key.length; i++) {
        hash ^= key.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
}

/** A shard being put together: titles once, each with its showings per key. */
class Draft {
    private readonly titles = new Map<string, Map<number, string>>();

    add(keyIndex: number, title: string, start: number, stop: number): void {
        const shown = title.replace(/[\t\n\r]+/g, " ").trim();
        const text = searchText(shown);
        if (!text) return;
        const line = `${text}\t${shown}`;
        let byKey = this.titles.get(line);
        if (!byKey) this.titles.set(line, (byKey = new Map()));
        const from = Math.floor(start / 1000);
        const showing = `${from.toString(36)}+${Math.max(1, Math.floor(stop / 1000) - from).toString(36)}`;
        const before = byKey.get(keyIndex);
        byKey.set(keyIndex, before ? `${before},${showing}` : showing);
    }

    text(keys: readonly string[]): string {
        const lines = [keys.join("\t")];
        for (const [line, byKey] of this.titles) {
            const showings: string[] = [];
            for (const [keyIndex, list] of byKey) showings.push(`${keyIndex.toString(36)}:${list}`);
            lines.push(`${line}\t${showings.join(";")}`);
        }
        return lines.join("\n");
    }
}

/** Every programme in a shard, by key. Only for carrying a failed channel's old rows into a rewrite, and for tests. */
export function readShard(text: string): Map<string, IndexProgramme[]> {
    const out = new Map<string, IndexProgramme[]>();
    const lines = text.split("\n");
    const keys = lines[0].split("\t");
    for (let i = 1; i < lines.length; i++) {
        const [, title, showings] = lines[i].split("\t");
        if (!showings) continue;
        eachShowing(showings, keys, (key, start, stop) => {
            let list = out.get(key);
            if (!list) out.set(key, (list = []));
            list.push({ title, start, stop });
        });
    }
    return out;
}

function eachShowing(showings: string, keys: readonly string[], take: (key: string, start: number, stop: number) => void): void {
    for (const part of showings.split(";")) {
        const colon = part.indexOf(":");
        const key = keys[parseInt(part.slice(0, colon), 36)];
        if (key === undefined) continue;
        for (const showing of part.slice(colon + 1).split(",")) {
            const plus = showing.indexOf("+");
            const start = parseInt(showing.slice(0, plus), 36) * 1000;
            const stop = start + parseInt(showing.slice(plus + 1), 36) * 1000;
            if (Number.isFinite(start) && Number.isFinite(stop)) take(key, start, stop);
        }
    }
}

/** The lines of a shard whose search text has every word at the start of a word, without parsing the rest. */
function searchShard(text: string, query: string, take: (title: string, showings: string, keys: string[]) => void): void {
    const match = matcher(query);
    if (!match) return;
    const firstLine = text.indexOf("\n");
    if (firstLine < 0) return;
    let keys: string[] | null = null;
    const consider = (lineStart: number, lineEnd: number) => {
        const tab = text.indexOf("\t", lineStart);
        if (tab < 0 || tab >= lineEnd) return;
        const tab2 = text.indexOf("\t", tab + 1);
        if (tab2 < 0 || tab2 >= lineEnd) return;
        const shown = text.slice(tab + 1, tab2);
        if (!match(shown)) return;
        keys ??= text.slice(0, firstLine).split("\t");
        take(shown, text.slice(tab2 + 1, lineEnd), keys);
    };
    const need = contentWords(query);
    // The longest distinctive word is the rarest, so it finds the fewest lines to look at. A joined or
    // possessive query can match a title that does not contain that word, so those shards are read line by line.
    const probe = need.reduce((a, b) => (b.length > a.length ? b : a), "");
    if (probe && need.every((word) => text.indexOf(word) >= 0)) {
        let at = text.indexOf(probe, firstLine);
        while (at >= 0) {
            const lineStart = text.lastIndexOf("\n", at) + 1;
            let lineEnd = text.indexOf("\n", at);
            if (lineEnd < 0) lineEnd = text.length;
            const tab = text.indexOf("\t", lineStart);
            // A match after the first tab is in the shown title or the times, which aren't what is searched.
            if (tab > at) consider(lineStart, lineEnd);
            at = lineEnd < text.length ? text.indexOf(probe, lineEnd) : -1;
        }
        return;
    }
    let lineStart = firstLine + 1;
    while (lineStart < text.length) {
        let lineEnd = text.indexOf("\n", lineStart);
        if (lineEnd < 0) lineEnd = text.length;
        consider(lineStart, lineEnd);
        lineStart = lineEnd + 1;
    }
}

export class GuideIndex {
    private head: Head | null = null;
    private headRead = false;
    /** Shard text read for a search, oldest read first. */
    private readonly cache = new Map<number, string>();
    private cached = 0;

    constructor(
        private readonly store: Store,
        private readonly playlistId: string,
        private readonly cacheChars = GUIDE_INDEX_CACHE_CHARS,
    ) {}

    private shardKey(shard: number): string {
        return `${guideIndexPrefix(this.playlistId)}${shard}`;
    }

    private async readHead(): Promise<Head | null> {
        if (this.headRead) return this.head;
        try {
            const parsed = JSON.parse((await this.store.get(guideIndexHead(this.playlistId))) ?? "null");
            if (!this.headRead && parsed?.v === 1 && Array.isArray(parsed.at) && parsed.at.length === parsed.shards) this.head = parsed;
        } catch (error) {
            if (!(error instanceof SyntaxError)) throw error;
        }
        this.headRead = true;
        return this.head;
    }

    private saveHead(): Promise<void> {
        return this.store.set(guideIndexHead(this.playlistId), JSON.stringify(this.head));
    }

    /** Forget everything kept for this playlist. */
    async clear(): Promise<void> {
        const prefix = guideIndexPrefix(this.playlistId);
        const mine = (await this.store.keys()).filter((k) => k === guideIndexHead(this.playlistId) || k.startsWith(prefix));
        if (mine.length) await this.store.remove(mine);
        this.head = null;
        this.headRead = true;
        this.cache.clear();
        this.cached = 0;
    }

    /** How much of the guide is on the stick: shards written, of how many, and its size in characters. */
    async coverage(): Promise<{ filled: number; shards: number; chars: number }> {
        const head = await this.readHead();
        if (!head) return { filled: 0, shards: 0, chars: 0 };
        return { filled: head.at.filter((at) => at > 0).length, shards: head.shards, chars: head.chars.reduce((a, b) => a + b, 0) };
    }

    /**
     * The shards due a fill for these guide keys, in order: never written, older than a day, or a channel failed last
     * time. Starts over when the playlist has grown or shrunk past what its shards were sized for.
     */
    async plan(keys: readonly string[], now: number): Promise<ShardPlan[]> {
        const want = Math.min(MAX_SHARDS, Math.max(1, Math.ceil(keys.length / KEYS_PER_SHARD)));
        let head = await this.readHead();
        if (!head || head.shards > want * 2 || head.shards * 2 < want) {
            await this.clear();
            head = this.head = { v: 1, shards: want, at: new Array(want).fill(0), bad: [], chars: new Array(want).fill(0) };
            await this.saveHead();
        }
        const byShard = new Map<number, string[]>();
        for (const key of keys) {
            const shard = hashKey(key) % head.shards;
            const list = byShard.get(shard);
            if (list) list.push(key);
            else byShard.set(shard, [key]);
        }
        const due: ShardPlan[] = [];
        for (let shard = 0; shard < head.shards; shard++) {
            const list = byShard.get(shard);
            if (!list) continue;
            const at = head.at[shard];
            // A clock set back makes a shard look written in the future; read it again rather than trust it forever.
            const membership = hashKey(list.join("\t"));
            if (!at || now - at >= GUIDE_INDEX_STALE_MS || at > now || head.bad.includes(shard) || head.keys?.[shard] !== membership) {
                due.push({ shard, keys: list });
            }
        }
        return due;
    }

    /**
     * Write one shard whole. A key whose guide couldn't be read (null) keeps the rows it had, and marks the shard to be
     * asked for again. A store failure propagates to the caller for retry.
     */
    async write(shard: number, rows: ReadonlyMap<string, readonly IndexProgramme[] | null>, now: number): Promise<boolean> {
        const head = await this.readHead();
        if (!head || shard >= head.shards) return false;
        const until = now + GUIDE_SEARCH_DAYS * DAY;
        const keys = [...rows.keys()];
        const draft = new Draft();
        let old: Map<string, IndexProgramme[]> | null = null;
        let failed = false;
        for (let i = 0; i < keys.length; i++) {
            let list = rows.get(keys[i]) ?? null;
            if (!list) {
                failed = true;
                old ??= readShard((await this.store.get(this.shardKey(shard))) ?? "");
                list = old.get(keys[i]) ?? [];
            }
            for (const p of list) if (p.stop > now && p.start < until) draft.add(i, p.title, p.start, p.stop);
        }
        return this.put(head, shard, draft.text(keys), now, failed);
    }

    /**
     * Replace the whole index from one pass over a guide file: `fill` is handed `add` for each programme, then every
     * shard is written. For a playlist link, whose guide arrives as one file.
     */
    async replace(
        keys: readonly string[],
        now: number,
        fill: (add: (key: string, title: string, start: number, stop: number) => void, flush: () => Promise<void>) => Promise<void>,
        cancelled: () => boolean = () => false,
    ): Promise<boolean> {
        if (cancelled()) return false;
        await this.clear();
        if (cancelled()) return false;
        const plan = await this.plan(keys, now);
        const head = this.head!;
        const until = now + GUIDE_SEARCH_DAYS * DAY;
        const place = new Map<string, { shard: number; index: number }>();
        for (const { shard, keys: list } of plan) list.forEach((key, index) => place.set(key, { shard, index }));
        const drafts = new Map<number, Draft>();
        const flush = async () => {
            for (const { shard, keys: list } of plan) {
                if (cancelled()) return;
                const draft = drafts.get(shard);
                if (!draft) continue;
                const chunk = draft.text(list);
                const firstProgramme = chunk.indexOf("\n");
                if (firstProgramme < 0) continue;
                const previous = head.at[shard] ? await this.store.get(this.shardKey(shard)) : null;
                if (cancelled()) return;
                const text = previous ? previous + chunk.slice(firstProgramme) : chunk;
                await this.put(head, shard, text, now, true);
            }
            drafts.clear();
        };
        await fill((key, title, start, stop) => {
            const at = place.get(key);
            if (!at || stop <= now || start >= until) return;
            let draft = drafts.get(at.shard);
            if (!draft) drafts.set(at.shard, (draft = new Draft()));
            draft.add(at.index, title, start, stop);
        }, flush);
        await flush();
        for (const { shard, keys: list } of plan) {
            if (cancelled()) return false;
            if (!head.at[shard]) await this.put(head, shard, list.join("\t"), now, true);
        }
        if (cancelled()) return false;
        head.bad = [];
        await this.saveHead();
        return true;
    }

    private async put(head: Head, shard: number, text: string, now: number, failed: boolean): Promise<boolean> {
        await this.store.set(this.shardKey(shard), text);
        head.at[shard] = now;
        head.chars[shard] = text.length;
        head.keys ??= new Array(head.shards).fill(0);
        const end = text.indexOf("\n");
        head.keys[shard] = hashKey(end < 0 ? text : text.slice(0, end));
        head.bad = head.bad.filter((s) => s !== shard);
        if (failed) head.bad.push(shard);
        await this.saveHead();
        this.keep(shard, text);
        return true;
    }

    private keep(shard: number, text: string): void {
        const before = this.cache.get(shard);
        if (before !== undefined) {
            this.cached -= before.length;
            this.cache.delete(shard);
        }
        if (text.length > this.cacheChars) return;
        this.cache.set(shard, text);
        this.cached += text.length;
        for (const [oldest, kept] of this.cache) {
            if (this.cached <= this.cacheChars) break;
            this.cache.delete(oldest);
            this.cached -= kept.length;
        }
    }

    /**
     * Synchronous search when every filled shard is already in the memory cache; returns null if any shard must be
     * read from the store (call [search] instead).
     */
    searchCached(
        query: string,
        now: number,
        wanted: (key: string) => boolean,
        limit = GUIDE_SEARCH_LIMIT,
        rank: (key: string) => number = () => 0,
    ): IndexHit[] | null {
        if (!this.headRead) return null;
        const head = this.head;
        if (!searchText(query) || !head || limit <= 0) return [];
        for (let shard = 0; shard < head.shards; shard++) {
            if (head.at[shard] && !this.cache.has(shard)) return null;
        }
        const until = now + GUIDE_SEARCH_DAYS * DAY;
        let hits: IndexHit[] = [];
        let latest = Infinity;
        const trim = () => {
            hits.sort((a, b) => (a.start !== b.start ? a.start - b.start : rank(a.key) - rank(b.key)));
            if (hits.length > limit) hits = hits.slice(0, limit);
            if (hits.length === limit) latest = hits[limit - 1].start;
        };
        for (let shard = 0; shard < head.shards; shard++) {
            if (!head.at[shard]) continue;
            const text = this.cache.get(shard)!;
            searchShard(text, query, (title, showings, keys) => {
                eachShowing(showings, keys, (key, start, stop) => {
                    if (stop <= now || start >= until || start > latest || !wanted(key)) return;
                    hits.push({ key, title, start, stop });
                });
                if (hits.length > limit * 8) trim();
            });
        }
        trim();
        return hits;
    }

    /**
     * Programmes on now or in the next 7 days whose title has every typed word at the start of a word, soonest first.
     * Reads only what is on the stick. `wanted` leaves out keys whose channels are hidden; `cancelled` stops a search
     * a newer one has replaced. Null when cancelled.
     */
    async search(
        query: string,
        now: number,
        wanted: (key: string) => boolean,
        limit = GUIDE_SEARCH_LIMIT,
        cancelled: () => boolean = () => false,
        rank: (key: string) => number = () => 0,
    ): Promise<IndexHit[] | null> {
        const head = await this.readHead();
        if (!searchText(query) || !head || limit <= 0) return [];
        const until = now + GUIDE_SEARCH_DAYS * DAY;
        let hits: IndexHit[] = [];
        // Once `limit` hits are in hand, nothing starting strictly after the latest of them can make the list.
        let latest = Infinity;
        const trim = () => {
            hits.sort((a, b) => (a.start !== b.start ? a.start - b.start : rank(a.key) - rank(b.key)));
            if (hits.length > limit) hits = hits.slice(0, limit);
            if (hits.length === limit) latest = hits[limit - 1].start;
        };
        for (let shard = 0; shard < head.shards; shard++) {
            if (cancelled()) return null;
            if (!head.at[shard]) continue;
            let text = this.cache.get(shard);
            if (text === undefined) {
                text = (await this.store.get(this.shardKey(shard))) ?? "";
                if (cancelled()) return null;
                this.keep(shard, text);
            } else {
                // Read again: move it to the young end.
                this.cache.delete(shard);
                this.cache.set(shard, text);
            }
            searchShard(text, query, (title, showings, keys) => {
                eachShowing(showings, keys, (key, start, stop) => {
                    if (stop <= now || start >= until || start > latest || !wanted(key)) return;
                    hits.push({ key, title, start, stop });
                });
                if (hits.length > limit * 8) trim();
            });
        }
        trim();
        return hits;
    }
}
