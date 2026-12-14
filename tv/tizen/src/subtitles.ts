// OpenSubtitles search on the Samsung TV (docs/decisions/player.md): thin adapter over
// `@tuned/shared/opensubtitles`'s SubtitleController and CAPTION_LANGUAGES.
import type { Item } from "@tuned/shared";
import {
    CAPTION_LANGUAGES,
    OpenSubtitlesClient,
    SubtitleController,
    type ExternalSubs,
    type Result,
    type Search,
    type SubtitleProblem,
    type SubtitleTarget,
} from "@tuned/shared/opensubtitles";
import { kv } from "./db.ts";
import { log } from "./log.ts";
import { tvFetch } from "./net.ts";
import { onTv } from "./tizen.ts";
import { store } from "./state.ts";
import { t } from "./strings.ts";
import { tmdb } from "./tmdb-client.ts";

export { CAPTION_LANGUAGES };
export type { ExternalSubs };

const built = typeof __KEYS__ === "object" && "opensubtitles" in __KEYS__ ? __KEYS__.opensubtitles : "";
const version = typeof __VERSION__ === "string" ? __VERSION__ : "tv";
// A desktop browser (development and e2e) gets a placeholder so the screens can be tried; a TV build without the key
// hides the feature.
const apiKey = built || (onTv() ? "" : "dev-opensubtitles");

export const opensubtitles = new OpenSubtitlesClient({ fetch: tvFetch, store: kv, apiKey, version, log });

/** The SRT drawn over the picture for the film or episode playing now. */
export const externalSubs = store<ExternalSubs | null>(null);

const controller = new SubtitleController(opensubtitles, {
    onChange: (subs) => externalSubs.set(subs),
    onAutoFindProblem: (problem) => {
        if (problem === "limit") log("SubtitleSearch", problemMessage(problem));
        else log("SubtitleSearch", `Auto-find failed: ${problem}`);
    },
    onBackupError: (error) =>
        log("SubtitleSearch", `Couldn't take OpenSubtitles from the account: ${String((error as Error)?.message ?? error)}`),
});

export const subtitleSearchOn = (): boolean => controller.available;

export function onDemand(item: Item | null | undefined): boolean {
    return !!item && item.kind !== "live" && !item.id.startsWith("r");
}

function targetOf(item: Item): SubtitleTarget {
    const series = item.kind === "series";
    const name = series ? (item.showName ?? item.name) : item.name;
    return {
        itemId: item.id,
        name: item.name,
        showName: series ? item.showName : null,
        season: series ? item.season : null,
        episode: series ? item.episode : null,
        tmdbId: () => tmdb.knownId(series ? "show" : "movie", name, item.year).catch(() => null),
    };
}

export function searchFor(item: Item, captionLanguage: string): Promise<{ search: Search; results: Result[] }> {
    return controller.searchFor(targetOf(item), captionLanguage);
}

export async function applyResult(item: Item, search: Search, result: Result): Promise<void> {
    await controller.applyResult(item.id, search, result);
}

export async function loadSaved(item: Item): Promise<boolean> {
    return (await controller.loadSaved(item.id)) !== null;
}

export function clearExternal(): void {
    controller.clear();
}

/** The cue for the current playhead, or null. */
export function externalLine(atMs: number): string | null {
    return controller.lineAt(atMs);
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
    if (!onDemand(item)) return;
    await controller.maybeAutoFind(targetOf(item), {
        hasTextTrack,
        autoSubtitles: prefs.autoSubtitles,
        captionLanguage: prefs.captionLanguage,
    });
}

/** OpenSubtitles account from the phone's backup; `cc_language` and `auto_subtitles` join via settings-sync. */
export async function takeSubtitlesFromBackup(text: string): Promise<void> {
    await controller.adoptFromBackup(text);
}

export async function forgetSubtitles(): Promise<void> {
    await controller.forget();
}
