// Progress, media and payload shared by Trakt and Simkl. Both want 0 to 100, to two places, and the same title and year.
import { tmdbQuery } from "./tmdb.ts";

/** What is playing. Names are cleaned of the provider's tags here, as for TMDB ("EN | Paper Boats (2025) 4K"). */
export type ScrobbleMedia =
    | { readonly type: "movie"; readonly title: string; readonly year?: number | null; readonly tmdbId?: number | null }
    | {
          readonly type: "episode";
          readonly show: string;
          readonly year?: number | null;
          readonly season: number;
          readonly episode: number;
          readonly tmdbId?: number | null;
      };

/** How far through, as Trakt and Simkl want it: 0 to 100, to two places. */
export function scrobbleProgress(positionMs: number, durationMs: number): number {
    if (!(durationMs > 0)) return 0;
    const at = Math.min(Math.max(positionMs, 0), durationMs);
    return Math.round(((at * 100) / durationMs) * 100) / 100;
}

/**
 * What a scrobble service is told: title and year (and TMDB's id when known) for a movie, the show's with season and
 * number for an episode.
 */
export function scrobblePayload(media: ScrobbleMedia, progress: number): Record<string, unknown> {
    const name = tmdbQuery(media.type === "movie" ? media.title : media.show);
    const year = media.year ?? name.year;
    const ids = media.tmdbId ? { ids: { tmdb: media.tmdbId } } : {};
    const titled = { title: name.title, ...(year ? { year } : {}), ...ids };
    return media.type === "movie"
        ? { movie: titled, progress }
        : { show: titled, episode: { season: media.season, number: media.episode }, progress };
}
