// OpenSubtitles helpers for Vega (docs/decisions/player.md). The client lives on AppModel; this file is the pure
// search-shape and cue helpers the player uses.
import {
    buildSearch,
    cueAt,
    MAX_RESULTS,
    parseSrt,
    type Cue,
    type Result,
    type Search,
    type SubtitleProblem,
} from "@tuned/shared/opensubtitles";
import type { Playable } from "../core/models";
import { t } from "../ui/strings";

export type { Cue, Result, Search, SubtitleProblem };

export interface ExternalSubs {
    readonly itemId: string;
    readonly language: string;
    readonly cues: readonly Cue[];
}

export function onDemand(vod: Playable | null | undefined): boolean {
    return !!vod && !vod.replay;
}

export function searchInput(vod: Playable, captionLanguage: string, tmdbId: number | null): Search {
    const scrobble = vod.scrobble;
    if (scrobble?.type === "episode") {
        return buildSearch({
            name: vod.title,
            showName: scrobble.show,
            season: scrobble.season,
            episode: scrobble.episode,
            tmdbId,
            captionLanguage,
        });
    }
    return buildSearch({
        name: vod.title,
        year: scrobble?.type === "movie" ? (scrobble.year ?? null) : null,
        tmdbId,
        captionLanguage,
    });
}

export function limitResults(results: Result[]): Result[] {
    return results.slice(0, MAX_RESULTS);
}

export function cuesFromSrt(itemId: string, language: string, text: string): ExternalSubs {
    return { itemId, language, cues: parseSrt(text) };
}

export function lineAt(subs: ExternalSubs | null, itemId: string | undefined, atSec: number): string | null {
    if (!subs || !itemId || subs.itemId !== itemId) return null;
    return cueAt(subs.cues, Math.floor(atSec * 1000));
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

export function resultLabel(r: Result): string {
    const parts = [
        r.language || "?",
        t.subtitleSearchDownloads(r.downloads),
        r.hearingImpaired ? t.subtitleSearchHearingImpaired : null,
        r.machine ? t.subtitleSearchMachine : null,
    ].filter(Boolean);
    return `${r.release || t.subtitleSearch}\n${parts.join(" · ")}`;
}
