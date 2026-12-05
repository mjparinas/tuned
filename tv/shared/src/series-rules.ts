// Series recording rules — TypeScript twin of Android's `core/SeriesRules` (docs/decisions/player.md).
// "Record series" makes a rule; after each guide refresh every matching programme is set through ordinary scheduled
// recording, with one connection, no overlaps, and the same caps. Held to the Kotlin side by matching test cases.
import { searchText } from "./search.ts";
import { recordingClash, recordingSlot, type RecordingSlot } from "./recording.ts";
import type { KeyValueStore } from "./platform.ts";

/** A rule never sets more than this many recordings ahead; the rest are set as the earlier ones finish. */
export const MAX_AHEAD = 40;

/** The choices for [SeriesRule.keep]. */
export const KEEP_CHOICES = [0, 1, 3, 5, 10] as const;

const MARKS = "new|live|premiere|repeat|rerun|encore";
const prefix = new RegExp(`^\\s*(?:(?:${MARKS})\\s*[:\\-|]|[\\[(](?:${MARKS})[\\])])\\s*`, "i");
const suffix = new RegExp(`\\s*(?:[\\[(](?:${MARKS}|r)[\\])]|ᴺᵉʷ|ᴸᶦᵛᵉ)\\s*$`, "i");
const numbered = [
    /\b[st](\d{1,4})[\s._]*ep?\.?\s*(\d{1,4})\b/i,
    /\b(?:season|series)\s*(\d{1,4})[\s._\-,:]*(?:episode|ep)\.?\s*(\d{1,4})\b/i,
    /\b(\d{1,2})x(\d{1,3})\b/i,
];
const episodeOnly = /\b(?:episode|ep)\.?\s*(\d{1,4})\b/i;
const STRIP_ROUNDS = 3;

export interface SeriesRule {
    /** When it was made (epoch ms), which is also what devices know it by. */
    readonly id: number;
    readonly title: string;
    readonly channelId: string;
    readonly channelName: string;
    readonly anyChannel?: boolean;
    readonly skipRepeats?: boolean;
    /** Keep only the newest this many recordings the rule made; 0 keeps them all. */
    readonly keep?: number;
    /** When it was last changed on any device; the later change wins when two devices changed it. */
    readonly updatedAt?: number;
    /** Removed: kept as a mark for a while, so the removal reaches the person's other devices. */
    readonly removed?: boolean;
}

export interface SeriesAiring {
    readonly channelId: string;
    readonly title: string;
    readonly description: string | null;
    readonly start: number;
    readonly stop: number;
}

export type SeriesSkip = "OVERLAP" | "REPEAT" | "CANCELLED";

export interface SeriesPlanned {
    readonly rule: SeriesRule;
    readonly airing: SeriesAiring;
    readonly slot: RecordingSlot;
    readonly episode: string | null;
    readonly skip: SeriesSkip | null;
    readonly clash: RecordingSlot | null;
    readonly byHand: boolean;
}

export function airingKey(airing: Pick<SeriesAiring, "channelId" | "start">): string {
    return `${airing.channelId}@${airing.start}`;
}

function numbering(text: string): { at: number; key: string } | null {
    const found: { at: number; key: string }[] = [];
    for (const r of numbered) {
        const m = r.exec(text);
        if (m) found.push({ at: m.index, key: `s${Number(m[1])}e${Number(m[2])}` });
    }
    const ep = episodeOnly.exec(text);
    if (ep) found.push({ at: ep.index, key: `s0e${Number(ep[1])}` });
    if (!found.length) return null;
    return found.reduce((a, b) => (a.at <= b.at ? a : b));
}

function unmarked(title: string): string {
    let out = title;
    for (let i = 0; i < STRIP_ROUNDS; i++) out = out.replace(prefix, "").replace(suffix, "");
    return out;
}

/**
 * What a title is matched by: without "New:" or "Live:" in front, a "(New)" after it, or its season and episode,
 * then as search reads text.
 */
export function titleKey(title: string): string {
    const plain = unmarked(title);
    const num = numbering(plain);
    const cut = num && num.at > 0 ? plain.slice(0, num.at) : plain;
    return searchText(unmarked(cut)) || searchText(title);
}

/**
 * Which episode a showing is, to tell a repeat: its season and episode when the title or the description gives them,
 * else its description. Null when the guide says neither.
 */
export function episodeKey(title: string, description: string | null | undefined): string | null {
    const plain = unmarked(title);
    const fromTitle = numbering(plain);
    if (fromTitle && fromTitle.at > 0) return fromTitle.key;
    if (description) {
        const fromDesc = numbering(description);
        if (fromDesc) return fromDesc.key;
        const d = searchText(description);
        if (d) return `d:${d}`;
    }
    return null;
}

export function matches(rule: SeriesRule, airing: SeriesAiring): boolean {
    const key = titleKey(rule.title);
    return !!key && (rule.anyChannel === true || airing.channelId === rule.channelId) && titleKey(airing.title) === key;
}

/** Whether [rule] is the same as one for [title] on [channelId], so "Record series" twice makes one rule. */
export function sameRule(rule: SeriesRule, title: string, channelId: string): boolean {
    return rule.channelId === channelId && titleKey(rule.title) === titleKey(title);
}

/**
 * What each matching programme in [airings] gets, soonest first. [taken] are recordings that keep their place
 * (set by hand, or already running). [recorded] is each rule's episodes saved before, and [cancelled] the keys of
 * showings the person cancelled by hand.
 */
export function planSeries(
    rules: readonly SeriesRule[],
    airings: readonly SeriesAiring[],
    taken: readonly RecordingSlot[],
    recorded: ReadonlyMap<number, ReadonlySet<string>> | Record<string, readonly string[]>,
    cancelled: ReadonlySet<string> | readonly string[],
    paddingMinutes: number,
    now: number,
): SeriesPlanned[] {
    const ordered = [...rules].sort((a, b) => a.id - b.id);
    const takenKeys = new Set(taken.map((s) => s.key));
    const held = [...taken];
    const seen = new Map<number, Set<string>>();
    const recordedMap =
        recorded instanceof Map ? recorded : new Map(Object.entries(recorded).map(([k, v]) => [Number(k), new Set(v)] as const));
    for (const [id, eps] of recordedMap) seen.set(id, new Set(eps));
    const cancelledSet = cancelled instanceof Set ? cancelled : new Set(cancelled);
    const out: SeriesPlanned[] = [];
    let set = 0;
    const upcoming = [...new Map(airings.map((a) => [airingKey(a), a] as const)).values()].sort(
        (a, b) => a.start - b.start || (a.channelId < b.channelId ? -1 : a.channelId > b.channelId ? 1 : 0),
    );
    for (const airing of upcoming) {
        const rule = ordered.find((r) => matches(r, airing));
        if (!rule) continue;
        const key = airingKey(airing);
        const slot = recordingSlot(key, airing.start, airing.stop, paddingMinutes);
        if (slot.until <= now) continue;
        const episode = episodeKey(airing.title, airing.description);
        const episodes = seen.get(rule.id) ?? new Set<string>();
        seen.set(rule.id, episodes);
        const base: SeriesPlanned = { rule, airing, slot, episode, skip: null, clash: null, byHand: false };
        if (takenKeys.has(key)) {
            out.push({ ...base, byHand: true });
            if (episode) episodes.add(episode);
            continue;
        }
        if (cancelledSet.has(key)) {
            out.push({ ...base, skip: "CANCELLED" });
            continue;
        }
        if (rule.skipRepeats !== false && episode && episodes.has(episode)) {
            out.push({ ...base, skip: "REPEAT" });
            continue;
        }
        const clash = recordingClash(held, slot);
        if (clash) {
            out.push({ ...base, skip: "OVERLAP", clash });
            continue;
        }
        if (set < MAX_AHEAD) {
            set++;
            held.push(slot);
            if (episode) episodes.add(episode);
            out.push(base);
        }
    }
    return out;
}

/** With keep set: which of a rule's recordings go, given the times they started. */
export function beyondKeep(started: readonly number[], keep: number): number[] {
    if (keep <= 0) return [];
    return [...started].sort((a, b) => b - a).slice(keep);
}

/** A removal mark is kept this long, which is longer than a device is likely to stay away. */
export const FORGET_REMOVED_MS = 90 * 24 * 60 * 60_000;
const FORGET_CANCELLED_MS = 2 * 24 * 60 * 60_000;
const KEEP_EPISODES = 500;
const SERIES_RULES_KEY = "series.rules";
const SERIES_RECORDED_KEY = "series.recorded";
const SERIES_CANCELLED_KEY = "series.cancelled";

function isRule(x: unknown): x is SeriesRule {
    const r = x as SeriesRule;
    return !!r && typeof r.id === "number" && typeof r.title === "string" && typeof r.channelId === "string";
}

/** Joins two devices' rules: a rule only one side has is kept, and one both have takes the later change. */
export function joinSeriesRules(mine: readonly SeriesRule[], incoming: readonly SeriesRule[], now: number): SeriesRule[] {
    const byId = new Map<number, SeriesRule>();
    for (const r of [...mine, ...incoming]) {
        const prev = byId.get(r.id);
        if (!prev || (r.updatedAt ?? r.id) >= (prev.updatedAt ?? prev.id)) byId.set(r.id, r);
    }
    return [...byId.values()].filter((r) => !r.removed || (r.updatedAt ?? r.id) > now - FORGET_REMOVED_MS).sort((a, b) => a.id - b.id);
}

/** Every rule and removal mark, for sync between devices (`copy.seriesRules`). */
export async function loadSeriesRules(store: KeyValueStore): Promise<SeriesRule[]> {
    try {
        const raw = await store.get(SERIES_RULES_KEY);
        const parsed: unknown = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.filter(isRule).sort((a, b) => a.id - b.id) : [];
    } catch {
        return [];
    }
}

export async function saveSeriesRules(store: KeyValueStore, rules: readonly SeriesRule[]): Promise<void> {
    const cleaned = [...rules].sort((a, b) => a.id - b.id);
    if (cleaned.length) await store.set(SERIES_RULES_KEY, JSON.stringify(cleaned));
    else await store.remove(SERIES_RULES_KEY);
}

/** Puts another device's rules in place of this one's through [joinSeriesRules]. */
export async function adoptSeriesRules(store: KeyValueStore, incoming: readonly SeriesRule[], now: number = Date.now()): Promise<boolean> {
    const mine = await loadSeriesRules(store);
    const joined = joinSeriesRules(mine, incoming, now);
    if (JSON.stringify(joined) === JSON.stringify(mine)) return false;
    await saveSeriesRules(store, joined);
    return true;
}

export async function activeSeriesRules(store: KeyValueStore): Promise<SeriesRule[]> {
    return (await loadSeriesRules(store)).filter((r) => !r.removed);
}

export async function addSeriesRule(
    store: KeyValueStore,
    title: string,
    channelId: string,
    channelName: string,
    now: number = Date.now(),
): Promise<SeriesRule> {
    const list = await loadSeriesRules(store);
    const existing = list.find((r) => !r.removed && sameRule(r, title, channelId));
    if (existing) return existing;
    let id = now;
    while (list.some((r) => r.id === id)) id++;
    const rule: SeriesRule = {
        id,
        title: title.trim(),
        channelId,
        channelName,
        anyChannel: false,
        skipRepeats: true,
        keep: 0,
        updatedAt: now,
        removed: false,
    };
    await saveSeriesRules(store, [...list, rule]);
    return rule;
}

export async function updateSeriesRule(
    store: KeyValueStore,
    id: number,
    change: Partial<Pick<SeriesRule, "anyChannel" | "skipRepeats" | "keep" | "channelName">>,
    now: number = Date.now(),
): Promise<void> {
    const list = await loadSeriesRules(store);
    await saveSeriesRules(
        store,
        list.map((r) => (r.id === id && !r.removed ? { ...r, ...change, id, updatedAt: now } : r)),
    );
}

export async function removeSeriesRule(store: KeyValueStore, id: number, now: number = Date.now()): Promise<void> {
    const list = await loadSeriesRules(store);
    await saveSeriesRules(
        store,
        list.map((r) => (r.id === id ? { ...r, removed: true, updatedAt: now } : r)),
    );
    const recorded = await loadRecordedEpisodes(store);
    if (recorded[String(id)]) {
        const next = { ...recorded };
        delete next[String(id)];
        await saveRecordedEpisodes(store, next);
    }
}

export async function loadRecordedEpisodes(store: KeyValueStore): Promise<Record<string, string[]>> {
    try {
        const raw = await store.get(SERIES_RECORDED_KEY);
        const parsed: unknown = raw ? JSON.parse(raw) : {};
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
        const out: Record<string, string[]> = {};
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
            if (Array.isArray(v)) out[k] = v.filter((x): x is string => typeof x === "string");
        }
        return out;
    } catch {
        return {};
    }
}

async function saveRecordedEpisodes(store: KeyValueStore, map: Record<string, string[]>): Promise<void> {
    if (Object.keys(map).length) await store.set(SERIES_RECORDED_KEY, JSON.stringify(map));
    else await store.remove(SERIES_RECORDED_KEY);
}

export async function markSeriesEpisode(store: KeyValueStore, ruleId: number, episode: string): Promise<void> {
    const all = await loadRecordedEpisodes(store);
    const mine = [...(all[String(ruleId)] ?? []).filter((e) => e !== episode), episode].slice(-KEEP_EPISODES);
    await saveRecordedEpisodes(store, { ...all, [String(ruleId)]: mine });
}

export async function loadCancelledShowings(store: KeyValueStore): Promise<string[]> {
    try {
        const raw = await store.get(SERIES_CANCELLED_KEY);
        const parsed: unknown = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
    } catch {
        return [];
    }
}

export async function setCancelledShowing(store: KeyValueStore, key: string, on: boolean, now: number = Date.now()): Promise<void> {
    const startOf = (k: string) => Number(k.split("@")[1] || 0) || 0;
    const fresh = (await loadCancelledShowings(store)).filter((k) => k !== key && startOf(k) > now - FORGET_CANCELLED_MS);
    const next = on ? [...fresh, key] : fresh;
    if (next.length) await store.set(SERIES_CANCELLED_KEY, JSON.stringify(next));
    else await store.remove(SERIES_CANCELLED_KEY);
}

export async function clearSeriesRules(store: KeyValueStore): Promise<void> {
    await Promise.all([store.remove(SERIES_RULES_KEY), store.remove(SERIES_RECORDED_KEY), store.remove(SERIES_CANCELLED_KEY)]);
}

/** Series rules from a sync copy (or empty when the copy has none yet). */
export function seriesRulesFromCopy(copy: { seriesRules?: unknown } | null | undefined): SeriesRule[] {
    const raw = copy?.seriesRules;
    return Array.isArray(raw) ? raw.filter(isRule) : [];
}
