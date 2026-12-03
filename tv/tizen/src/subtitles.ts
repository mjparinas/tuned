// OpenSubtitles search on the Samsung TV (docs/decisions/player.md): the build's OPENSUBTITLES_API_KEY, never typed
// in. Downloaded SRT is kept on the TV and drawn as an overlay (AVPlay has no SRT side track). The optional account
// comes from the phone's backup; typing one stays on the phone (tv.md › watch-first admin).
import type { Item } from "@tuned/shared";
import {
    buildSearch,
    cueAt,
    MAX_RESULTS,
    OpenSubtitlesClient,
    parseSrt,
    SubtitleFailed,
    subtitlePrefsFromBackup,
    subtitlesFromBackup,
    type Cue,
    type Result,
    type Search,
    type SubtitleProblem,
} from "@tuned/shared/opensubtitles";
import { kv } from "./db.ts";
import { log } from "./log.ts";
import { tvFetch } from "./net.ts";
import { onTv } from "./tizen.ts";
import { store } from "./state.ts";
import { t } from "./strings.ts";
import { tmdb } from "./tmdb-client.ts";

const built = typeof __KEYS__ === "object" && "opensubtitles" in __KEYS__ ? __KEYS__.opensubtitles : "";
const version = typeof __VERSION__ === "string" ? __VERSION__ : "tv";
// A desktop browser (development and e2e) gets a placeholder so the screens can be tried; a TV build without the key
// hides the feature.
const apiKey = built || (onTv() ? "" : "dev-opensubtitles");

export const opensubtitles = new OpenSubtitlesClient({ fetch: tvFetch, store: kv, apiKey, version, log });

/** Caption languages Settings › Subtitles cycles through, as Android's Captions language list. */
export const CAPTION_LANGUAGES = [
    "",
    "en",
    "fr",
    "es",
    "de",
    "it",
    "pt",
    "ar",
    "hi",
    "zh",
    "ja",
    "ko",
    "tl",
    "ru",
    "tr",
    "pl",
    "nl",
] as const;

export interface ExternalSubs {
    readonly itemId: string;
    readonly language: string;
    readonly cues: readonly Cue[];
}

/** The SRT drawn over the picture for the film or episode playing now. */
export const externalSubs = store<ExternalSubs | null>(null);

/** Items already auto-searched this session, so a miss is asked about once. */
const tried = new Set<string>();

export const subtitleSearchOn = (): boolean => opensubtitles.available;

export function onDemand(item: Item | null | undefined): boolean {
    return !!item && item.kind !== "live" && !item.id.startsWith("r");
}

export async function searchFor(item: Item, captionLanguage: string): Promise<{ search: Search; results: Result[] }> {
    const series = item.kind === "series";
    const name = series ? (item.showName ?? item.name) : item.name;
    const tmdbId = await tmdb.knownId(series ? "show" : "movie", name, item.year).catch(() => null);
    const search = buildSearch({
        name: item.name,
        showName: series ? item.showName : null,
        season: series ? item.season : null,
        episode: series ? item.episode : null,
        tmdbId,
        captionLanguage,
    });
    const results = await opensubtitles.search(search);
    return { search, results: results.slice(0, MAX_RESULTS) };
}

export async function applyResult(item: Item, search: Search, result: Result): Promise<void> {
    const text = await opensubtitles.download(item.id, result, search.language);
    setExternal(item.id, search.language, text);
}

export async function loadSaved(item: Item): Promise<boolean> {
    const saved = await opensubtitles.saved(item.id);
    if (!saved) return false;
    setExternal(item.id, saved.language, saved.text);
    return true;
}

function setExternal(itemId: string, language: string, text: string): void {
    externalSubs.set({ itemId, language, cues: parseSrt(text) });
}

export function clearExternal(): void {
    externalSubs.set(null);
}

/** The cue for the current playhead, or null. */
export function externalLine(atMs: number): string | null {
    const current = externalSubs.get();
    return current ? cueAt(current.cues, atMs) : null;
}

export function problemMessage(problem: SubtitleProblem): string {
    switch (problem) {
        case "no_key":
            return t.subtitleSearchNoKey;
        case "bad_key":
            return t.subtitleSearchBadKey;
        case "bad_account":
            return t.subtitleSearchBadAccount;
        case "limit":
            return t.subtitleSearchLimit;
        case "offline":
            return t.subtitleSearchOffline;
    }
}

/** Quiet auto-find when captions would show and the stream has none (Settings › Subtitles). */
export async function maybeAutoFind(
    item: Item,
    hasTextTrack: boolean,
    prefs: { autoSubtitles: boolean; captionLanguage: string },
): Promise<void> {
    if (!opensubtitles.available || !prefs.autoSubtitles || !onDemand(item) || hasTextTrack || tried.has(item.id)) return;
    if (externalSubs.get()?.itemId === item.id) return;
    tried.add(item.id);
    try {
        if (await loadSaved(item)) return;
        const { search, results } = await searchFor(item, prefs.captionLanguage);
        const best = results[0];
        if (!best) return;
        await applyResult(item, search, best);
    } catch (error) {
        const problem = error instanceof SubtitleFailed ? error.problem : "offline";
        if (problem === "limit") log("SubtitleSearch", problemMessage(problem));
        else log("SubtitleSearch", `Auto-find failed: ${problem}`);
    }
}

/** OpenSubtitles account and caption prefs from the phone's backup. */
export async function takeSubtitlesFromBackup(text: string): Promise<void> {
    try {
        await opensubtitles.adopt(subtitlesFromBackup(text));
        const prefs = subtitlePrefsFromBackup(text);
        const patch: { captionLanguage?: string; autoSubtitles?: boolean } = {};
        if (prefs.captionLanguage !== null) patch.captionLanguage = prefs.captionLanguage;
        if (prefs.autoSubtitles !== null) patch.autoSubtitles = prefs.autoSubtitles;
        if (Object.keys(patch).length) {
            const { saveSettings } = await import("./app.ts");
            await saveSettings(patch);
        }
    } catch (error) {
        log("SubtitleSearch", `Couldn't take OpenSubtitles from the account: ${String((error as Error)?.message ?? error)}`);
    }
}

export async function forgetSubtitles(): Promise<void> {
    await opensubtitles.forgetAccount().catch(() => undefined);
    clearExternal();
    tried.clear();
}
