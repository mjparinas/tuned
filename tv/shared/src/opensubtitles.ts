// OpenSubtitles for the TV apps, as core/OpenSubtitles.kt and data/SubtitleRepository.kt do it on Android
// (docs/decisions/player.md): search and download with the app's OPENSUBTITLES_API_KEY at build time, never typed in.
// A build without the key hides the feature. Downloaded SRT is kept in the app's store by item so the same film needs
// no second download. `@tuned/shared/opensubtitles`, with no tv/core.
import { primaryLanguage } from "./language-priority.ts";
import { tmdbQuery } from "./tmdb.ts";
import type { Fetch, KeyValueStore, Log } from "./platform.ts";

export const API = "https://api.opensubtitles.com/api/v1";
export const DOWNLOAD_URL = `${API}/download`;
export const LOGIN_URL = `${API}/login`;
export const DEFAULT_LANGUAGE = "en";
export const DEFAULT_HOST = "api.opensubtitles.com";
/** How many matches the player's picker lists, as Android's SubtitleSearch. */
export const MAX_RESULTS = 30;

const ACCOUNT_KEY = "opensubtitles.account";
const fileKey = (itemId: string) => `opensubtitles.file.${itemId}`;

export interface Search {
    readonly title: string;
    readonly year?: number | null;
    readonly season?: number | null;
    readonly episode?: number | null;
    /** The film's (or the show's) TMDB id when the device already knows it. */
    readonly tmdbId?: number | null;
    readonly language: string;
}

export interface Result {
    readonly fileId: number;
    readonly release: string;
    readonly language: string;
    readonly downloads: number;
    readonly hearingImpaired: boolean;
    readonly machine: boolean;
    readonly season: number | null;
    readonly episode: number | null;
}

/** One timed line from an SRT file, for the player's own overlay (AVPlay and Vega draw no SRT side track). */
export interface Cue {
    readonly startMs: number;
    readonly endMs: number;
    readonly text: string;
}

export interface SubtitleAccount {
    readonly username: string;
    readonly password: string;
}

export type SubtitleProblem = "no_key" | "bad_key" | "bad_account" | "limit" | "offline";

export class SubtitleFailed extends Error {
    readonly problem: SubtitleProblem;

    constructor(problem: SubtitleProblem, cause?: unknown) {
        super(problem);
        this.name = "SubtitleFailed";
        this.problem = problem;
        if (cause !== undefined) (this as Error & { cause?: unknown }).cause = cause;
    }
}

export interface OpenSubtitlesDeps {
    readonly fetch: Fetch;
    readonly store: KeyValueStore;
    /** OPENSUBTITLES_API_KEY; empty hides the feature. */
    readonly apiKey: string;
    /** Shown in the User-Agent OpenSubtitles requires ("Tuned v1.2.3"). */
    readonly version: string;
    readonly log?: Log;
    readonly now?: () => number;
}

type Row = Record<string, unknown>;
const obj = (v: unknown): Row | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** OpenSubtitles turns away requests without a named app and version. */
export function userAgent(version: string): string {
    return `Tuned v${version || "0"}`;
}

/** Tuned's caption languages ("pt", "zh", or blank for any) in the codes OpenSubtitles uses. */
export function language(code: string): string {
    const c = code.trim().toLowerCase();
    if (!c) return DEFAULT_LANGUAGE;
    if (c === "pt") return "pt-pt,pt-br";
    if (c === "zh") return "zh-cn,zh-tw";
    return c;
}

/** The language to label a downloaded file with: the first one asked for, as two letters ("pt-br" is "pt"). */
export function trackLanguage(lang: string): string {
    return lang.split(",")[0]?.split("-")[0] || DEFAULT_LANGUAGE;
}

/**
 * A film from its playlist name ("EN - Dune (2021) 4K"), or an episode from its show's name and numbers. The caption
 * language from Settings is used, English when it says "any".
 */
export function buildSearch(input: {
    name: string;
    showName?: string | null;
    season?: number | null;
    episode?: number | null;
    year?: number | null;
    tmdbId?: number | null;
    captionLanguage: string;
}): Search {
    const lang = language(input.captionLanguage);
    if (input.showName && input.season != null && input.episode != null) {
        return {
            title: tmdbQuery(input.showName).title,
            season: input.season,
            episode: input.episode,
            tmdbId: input.tmdbId ?? null,
            language: lang,
        };
    }
    const q = tmdbQuery(input.name);
    return { title: q.title, year: q.year ?? input.year ?? null, tmdbId: input.tmdbId ?? null, language: lang };
}

const isEpisode = (search: Search) => search.season != null && search.episode != null;

/** OpenSubtitles asks for parameters in alphabetical order and in lower case, or it answers with a redirect first. */
export function searchUrl(search: Search): string {
    const params = new Map<string, string>();
    params.set("languages", search.language);
    if (isEpisode(search)) {
        params.set("type", "episode");
        params.set("season_number", String(search.season));
        params.set("episode_number", String(search.episode));
        if (search.tmdbId != null) params.set("parent_tmdb_id", String(search.tmdbId));
        else params.set("query", search.title);
    } else {
        params.set("type", "movie");
        if (search.tmdbId != null) params.set("tmdb_id", String(search.tmdbId));
        else {
            params.set("query", search.title);
            if (search.year != null) params.set("year", String(search.year));
        }
    }
    const query = [...params.entries()]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => `${k}=${enc(v.toLowerCase())}`)
        .join("&");
    return `${API}/subtitles?${query}`;
}

/**
 * Best first: subtitles a person wrote before machine translations, then the episode asked for, then the most
 * downloaded.
 */
export function rank(results: readonly Result[], search: Search): Result[] {
    const wanted = isEpisode(search)
        ? results.filter((r) => (r.season == null || r.season === search.season) && (r.episode == null || r.episode === search.episode))
        : [...results];
    const seen = new Set<number>();
    return wanted
        .filter((r) => {
            if (seen.has(r.fileId)) return false;
            seen.add(r.fileId);
            return true;
        })
        .sort((a, b) => {
            if (a.machine !== b.machine) return a.machine ? 1 : -1;
            if (a.hearingImpaired !== b.hearingImpaired) return a.hearingImpaired ? 1 : -1;
            return b.downloads - a.downloads;
        });
}

export function fileName(itemId: string | number, lang: string): string {
    return `${itemId}-${trackLanguage(lang)}.srt`;
}

export function itemOf(name: string): string | null {
    if (!name.endsWith(".srt")) return null;
    const id = name.slice(0, -4).split("-")[0];
    return id || null;
}

/** Parses SubRip text into timed cues. Tolerates blank lines and `\r\n`. */
export function parseSrt(text: string): Cue[] {
    const blocks = text
        .replace(/^\uFEFF/, "")
        .replace(/\r\n/g, "\n")
        .replace(/\r/g, "\n")
        .split(/\n\n+/);
    const cues: Cue[] = [];
    for (const block of blocks) {
        const lines = block
            .split("\n")
            .map((l) => l.trimEnd())
            .filter((l, i, all) => !(i === 0 && all.length > 1 && /^\d+$/.test(l)));
        if (lines.length < 2) continue;
        const match = /^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/.exec(lines[0]!);
        if (!match) continue;
        const startMs = stamp(match[1]!, match[2]!, match[3]!, match[4]!);
        const endMs = stamp(match[5]!, match[6]!, match[7]!, match[8]!);
        const body = lines
            .slice(1)
            .join("\n")
            .replace(/<[^>]+>/g, "")
            .trim();
        if (!body || !(endMs > startMs)) continue;
        cues.push({ startMs, endMs, text: body });
    }
    return cues;
}

/** The cue that should show at `atMs`, or null between lines. */
export function cueAt(cues: readonly Cue[], atMs: number): string | null {
    for (const cue of cues) {
        if (atMs >= cue.startMs && atMs < cue.endMs) return cue.text;
    }
    return null;
}

function stamp(h: string, m: string, s: string, ms: string): number {
    const frac = (ms + "000").slice(0, 3);
    return (Number(h) * 3600 + Number(m) * 60 + Number(s)) * 1000 + Number(frac);
}

/** Space as `+`, matching Android's URLEncoder so OpenSubtitles doesn't redirect. */
function enc(value: string): string {
    return encodeURIComponent(value).replace(/%20/g, "+");
}

/** The OpenSubtitles account another device keeps in the account's backup (`copy.subtitles`). */
export function subtitlesFromBackup(text: string | null): SubtitleAccount | null {
    try {
        const whole = text ? obj(JSON.parse(text)) : null;
        const copy = obj(whole?.copy) ?? whole;
        const account = obj(copy?.subtitles);
        const username = str(account?.username);
        const password = str(account?.password);
        return username && password ? { username, password } : null;
    } catch {
        return null;
    }
}

/**
 * Caption language and auto-find from the phone's settings in the backup (`cc_language`, `auto_subtitles`,
 * `cc_enabled`). Null fields are left for the TV's own defaults.
 */
export function subtitlePrefsFromBackup(text: string | null): {
    captionLanguage: string | null;
    autoSubtitles: boolean | null;
    captionsEnabled: boolean | null;
} {
    const empty = { captionLanguage: null, autoSubtitles: null, captionsEnabled: null };
    try {
        const whole = text ? obj(JSON.parse(text)) : null;
        const copy = obj(whole?.copy) ?? whole;
        const settings = obj(copy?.settings);
        if (!settings) return empty;
        const raw = str(obj(settings.cc_language)?.s) ?? (obj(settings.cc_language)?.s === "" ? "" : null);
        // Priority lists stay comma-separated on the wire; OpenSubtitles uses the first preferred code.
        const captionLanguage = raw !== null ? primaryLanguage(raw) : null;
        const auto = obj(settings.auto_subtitles)?.b;
        const enabled = obj(settings.cc_enabled)?.b;
        return {
            captionLanguage,
            autoSubtitles: typeof auto === "boolean" ? auto : null,
            captionsEnabled: typeof enabled === "boolean" ? enabled : null,
        };
    } catch {
        return empty;
    }
}

/**
 * Fetches from OpenSubtitles.com with the build's key. Downloaded SRT is kept under `opensubtitles.file.<itemId>`.
 * An optional account from the phone's backup raises the daily download limit; typing one stays on the phone.
 */
export class OpenSubtitlesClient {
    private readonly deps: OpenSubtitlesDeps;
    private token: { value: string; host: string; username: string } | null = null;

    constructor(deps: OpenSubtitlesDeps) {
        this.deps = deps;
    }

    get available(): boolean {
        return !!this.deps.apiKey.trim();
    }

    /** Signs in with the phone's OpenSubtitles account from the backup when present. */
    async adopt(account: SubtitleAccount | null): Promise<boolean> {
        if (!account) return false;
        const mine = await this.account();
        if (mine && mine.username === account.username && mine.password === account.password) return false;
        await this.deps.store.set(ACCOUNT_KEY, JSON.stringify(account));
        this.token = null;
        return true;
    }

    async account(): Promise<SubtitleAccount | null> {
        try {
            const raw = await this.deps.store.get(ACCOUNT_KEY);
            if (!raw) return null;
            const parsed = obj(JSON.parse(raw));
            const username = str(parsed?.username);
            const password = str(parsed?.password);
            return username && password ? { username, password } : null;
        } catch {
            return null;
        }
    }

    async forgetAccount(): Promise<void> {
        await this.deps.store.remove(ACCOUNT_KEY);
        this.token = null;
    }

    /** Matching files, best first. */
    async search(search: Search): Promise<Result[]> {
        const apiKey = this.key();
        const answer = await this.callJson(searchUrl(search), { method: "GET" }, apiKey);
        const data = arr(obj(answer)?.data);
        const results: Result[] = [];
        for (const hit of data) {
            const attributes = obj(obj(hit)?.attributes);
            if (!attributes) continue;
            const feature = obj(attributes.feature_details);
            const files = arr(attributes.files);
            for (const file of files) {
                const f = obj(file);
                const fileId = num(f?.file_id);
                if (fileId == null) continue;
                results.push({
                    fileId,
                    release: str(attributes.release) || str(f?.file_name) || "",
                    language: str(attributes.language) || "",
                    downloads: num(attributes.download_count) ?? 0,
                    hearingImpaired: attributes.hearing_impaired === true,
                    machine: attributes.machine_translated === true || attributes.ai_translated === true,
                    season: num(feature?.season_number),
                    episode: num(feature?.episode_number),
                });
            }
        }
        return rank(results, search);
    }

    /**
     * Downloads [result] as SubRip and keeps it for [itemId]. Returns the SRT text. Throws [SubtitleFailed].
     */
    async download(itemId: string, result: Result, searchLanguage: string): Promise<string> {
        const apiKey = this.key();
        const session = await this.signIn(apiKey);
        const host = session?.host || DEFAULT_HOST;
        const answer = await this.callJson(
            `https://${host}/api/v1/download`,
            {
                method: "POST",
                body: JSON.stringify({ file_id: result.fileId, sub_format: "srt" }),
                headers: session ? { Authorization: `Bearer ${session.value}` } : undefined,
            },
            apiKey,
        );
        const link = str(obj(answer)?.link);
        if (!link) throw new SubtitleFailed("limit");
        const text = await this.fetchText(link, {});
        await this.deps.store.set(fileKey(itemId), JSON.stringify({ language: trackLanguage(searchLanguage), text }));
        return text;
    }

    /** A kept SRT for [itemId], or null. */
    async saved(itemId: string): Promise<{ language: string; text: string } | null> {
        try {
            const raw = await this.deps.store.get(fileKey(itemId));
            if (!raw) return null;
            const parsed = obj(JSON.parse(raw));
            const text = str(parsed?.text);
            const languageCode = str(parsed?.language) || DEFAULT_LANGUAGE;
            return text ? { language: languageCode, text } : null;
        } catch {
            return null;
        }
    }

    private key(): string {
        const apiKey = this.deps.apiKey.trim();
        if (!apiKey) throw new SubtitleFailed("no_key");
        return apiKey;
    }

    private async signIn(apiKey: string): Promise<{ value: string; host: string } | null> {
        const account = await this.account();
        if (!account) return null;
        if (this.token && this.token.username === account.username) return this.token;
        let answer: unknown;
        try {
            answer = await this.callJson(
                LOGIN_URL,
                { method: "POST", body: JSON.stringify({ username: account.username, password: account.password }) },
                apiKey,
            );
        } catch (error) {
            if (error instanceof SubtitleFailed && error.problem === "bad_key") throw new SubtitleFailed("bad_account");
            throw error;
        }
        const value = str(obj(answer)?.token);
        if (!value) throw new SubtitleFailed("bad_account");
        const host = str(obj(answer)?.base_url) || DEFAULT_HOST;
        this.token = { value, host, username: account.username };
        return this.token;
    }

    private async callJson(
        url: string,
        init: { method: string; body?: string; headers?: Record<string, string> },
        apiKey: string,
    ): Promise<unknown> {
        const text = await this.fetchText(url, {
            method: init.method,
            body: init.body,
            headers: {
                "Api-Key": apiKey,
                "User-Agent": userAgent(this.deps.version),
                Accept: "application/json",
                ...(init.body ? { "Content-Type": "application/json" } : {}),
                ...init.headers,
            },
        });
        try {
            return JSON.parse(text) as unknown;
        } catch (error) {
            throw new SubtitleFailed("offline", error);
        }
    }

    private async fetchText(url: string, init: { method?: string; body?: string; headers?: Record<string, string> }): Promise<string> {
        let response;
        try {
            response = await this.deps.fetch(url, {
                method: init.method,
                body: init.body,
                headers: init.headers,
            });
        } catch (error) {
            throw new SubtitleFailed("offline", error);
        }
        if (response.ok) return response.text();
        const status = response.status;
        if (status === 401 || status === 403) throw new SubtitleFailed("bad_key");
        if (status === 406 || status === 429) throw new SubtitleFailed("limit");
        throw new SubtitleFailed("offline");
    }
}

/** Caption languages Settings › Subtitles cycles through, matching Android's Captions language list. */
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

export interface SubtitleTarget {
    readonly itemId: string;
    readonly name: string;
    readonly showName?: string | null;
    readonly season?: number | null;
    readonly episode?: number | null;
    readonly year?: number | null;
    readonly tmdbId?: () => Promise<number | null> | number | null;
}

export interface SubtitleControllerHooks {
    onChange?: (subs: ExternalSubs | null) => void;
    onAutoFindProblem?: (problem: SubtitleProblem) => void;
    onBackupError?: (error: unknown) => void;
}

/**
 * Shared OpenSubtitles controller for Samsung Tizen and Vega OS: manages session auto-find deduplication,
 * saved SRT loading, search + result capping, cue lookup, and account backup adoption.
 */
export class SubtitleController {
    readonly client: OpenSubtitlesClient;
    private readonly hooks: SubtitleControllerHooks;
    private readonly tried = new Set<string>();
    current: ExternalSubs | null = null;

    constructor(client: OpenSubtitlesClient, hooks: SubtitleControllerHooks = {}) {
        this.client = client;
        this.hooks = hooks;
    }

    get available(): boolean {
        return this.client.available;
    }

    async searchFor(target: SubtitleTarget, captionLanguage: string): Promise<{ search: Search; results: Result[] }> {
        const tmdbId = target.tmdbId ? await Promise.resolve(target.tmdbId()).catch(() => null) : null;
        const search = buildSearch({
            name: target.name,
            showName: target.showName ?? null,
            season: target.season ?? null,
            episode: target.episode ?? null,
            year: target.year ?? null,
            tmdbId,
            captionLanguage,
        });
        const results = await this.client.search(search);
        return { search, results: results.slice(0, MAX_RESULTS) };
    }

    async applyResult(itemId: string, search: Search, result: Result): Promise<ExternalSubs> {
        const text = await this.client.download(itemId, result, search.language);
        return this.setExternal(itemId, search.language, text);
    }

    async loadSaved(itemId: string): Promise<ExternalSubs | null> {
        const saved = await this.client.saved(itemId);
        if (!saved) return null;
        return this.setExternal(itemId, saved.language, saved.text);
    }

    clear(): void {
        this.current = null;
        this.hooks.onChange?.(null);
    }

    clearTried(): void {
        this.tried.clear();
    }

    /** The cue for the current playhead in milliseconds, or null. */
    lineAt(atMs: number, itemId?: string): string | null {
        const subs = this.current;
        if (!subs) return null;
        if (itemId !== undefined && subs.itemId !== itemId) return null;
        return cueAt(subs.cues, atMs);
    }

    /**
     * Quiet auto-find when captions would show and the stream has none (Settings › Subtitles).
     * Always loads a previously saved SRT first when `loadSavedWhenOff` is true; otherwise only when auto-find runs.
     */
    async maybeAutoFind(
        target: SubtitleTarget,
        options: { hasTextTrack?: boolean; autoSubtitles: boolean; captionLanguage: string; loadSavedWhenOff?: boolean },
    ): Promise<ExternalSubs | null> {
        if (!this.client.available) return null;
        if (this.current?.itemId === target.itemId) return this.current;
        try {
            if (options.loadSavedWhenOff) {
                const saved = await this.loadSaved(target.itemId);
                if (saved) return saved;
            }
            if (!options.autoSubtitles || options.hasTextTrack || this.tried.has(target.itemId)) return null;
            this.tried.add(target.itemId);
            if (!options.loadSavedWhenOff) {
                const saved = await this.loadSaved(target.itemId);
                if (saved) return saved;
            }
            const { search, results } = await this.searchFor(target, options.captionLanguage);
            const best = results[0];
            if (!best) return null;
            return await this.applyResult(target.itemId, search, best);
        } catch (error) {
            const problem = error instanceof SubtitleFailed ? error.problem : "offline";
            this.hooks.onAutoFindProblem?.(problem);
            return null;
        }
    }

    async adoptFromBackup(text: string): Promise<boolean> {
        try {
            return await this.client.adopt(subtitlesFromBackup(text));
        } catch (error) {
            this.hooks.onBackupError?.(error);
            return false;
        }
    }

    async forget(): Promise<void> {
        await this.client.forgetAccount().catch(() => undefined);
        this.clear();
        this.tried.clear();
    }

    private setExternal(itemId: string, language: string, text: string): ExternalSubs {
        const subs: ExternalSubs = { itemId, language, cues: parseSrt(text) };
        this.current = subs;
        this.hooks.onChange?.(subs);
        return subs;
    }
}
