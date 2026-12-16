import type { ScrobbleMedia } from "@tuned/shared/simkl";
import type { CatchUp } from "@tuned/shared/guide";

/** A playlist the stick signs in to: Xtream, M3U link, MAC portal, home media server, or a local M3U file kept on the stick. */
export type Login =
    | { kind: "xtream"; server: string; username: string; password: string; name?: string }
    | { kind: "link"; playlistUrl: string; guideUrl?: string; name?: string }
    | { kind: "stalker"; portal: string; mac: string; guideUrl?: string; name?: string }
    | {
          kind: "media";
          product: "plex" | "jellyfin" | "emby";
          server: string;
          username: string;
          password: string;
          guideUrl?: string;
          name?: string;
      }
    | { kind: "file"; storageId: string; guideUrl?: string; name?: string };

export interface Category {
    id: string;
    name: string;
}

export interface Channel {
    /** Stable within the playlist: the Xtream stream id, or the link's position and name. */
    id: string;
    name: string;
    number: number;
    categoryId: string;
    logo: string | null;
    url: string;
    /** The Xtream stream id, for now and next. */
    streamId?: number;
    guideId?: string;
    /** How its recordings are reached, for a channel that keeps them (catch-up); missing when it keeps none. */
    catchUp?: CatchUp;
    /** The server flagged this channel adult (`is_adult`), even when the name and category don't say so. */
    adult?: boolean;
    /** The playlist's own name, for a channel renamed on the phone or website, so search finds it by either. */
    was?: string;
}

export interface Lineup {
    categories: Category[];
    channels: Channel[];
    /** An Xtream server's time zone (`server_info.timezone`), for catch-up links' dates. */
    timezone?: string | null;
    /** A link's guide named in its `#EXTM3U` line (`url-tvg`), when the login gave none. */
    guideUrl?: string;
    /** When it was downloaded, in ms. */
    savedAt: number;
}

export interface Programme {
    title: string;
    start: number;
    end: number;
}

/** A programme in the grid guide, in the shared guide code's shape. */
export interface GuideProgramme {
    start: number;
    stop: number;
    title: string;
    desc: string | null;
}

/** A movie or a show in Movies and Shows. */
export interface Title {
    /** Stable within the playlist: "m" or "s" and the Xtream id, or the link's position or the show's name. */
    id: string;
    kind: "movie" | "show";
    name: string;
    categoryId: string;
    poster: string | null;
    year: number | null;
    /** Out of 10, as the provider gives it; null when it gives none. */
    rating: number | null;
    /** When the provider added it, in ms, for Recently added; missing when it doesn't say. */
    added?: number;
    /** The server flagged this title adult (`is_adult`), even when the name and category don't say so. */
    adult?: boolean;
    plot?: string;
    /** A movie's link. */
    url?: string;
    /** An Xtream show, whose episodes are read when it's opened (`get_series_info`). */
    seriesId?: number;
    /** Episodes already stored on the show (an older cache). A new M3U import leaves this empty and defers them. */
    episodes?: Episode[];
}

export interface Episode {
    id: string;
    season: number;
    episode: number;
    /** The episode's own name where the provider gives one (Melvin, 2026-11-17: real names over "S1 E1"). */
    name: string | null;
    /** The raw provider title before stripping show/episode prefixes, matching Android's StableId. */
    rawName?: string;
    url: string;
    plot?: string;
    /** Provider episode still, used under TMDB's 16:9 screenshot when TMDB has none. */
    logo?: string | null;
}

export interface Library {
    movieCategories: Category[];
    showCategories: Category[];
    movies: Title[];
    shows: Title[];
    /**
     * M3U episodes held until a show is opened, keyed by the show's id. Absent for an Xtream library, whose episodes
     * come from `get_series_info`. Not kept on the show, so opening Movies and Shows doesn't read every episode.
     */
    deferredEpisodes?: Record<string, Episode[]>;
    savedAt: number;
}

/** What the player is playing when it isn't a live channel. */
export interface Playable {
    /** The movie's or episode's id, for where it was left. */
    id: string;
    title: string;
    /** The movie, or the show the episode is in, for Continue Watching. */
    titleId?: string;
    /** A recording from the guide (catch-up): it seeks, but where it was left isn't kept. */
    replay?: boolean;
    /** "Season 1, episode 2" under a show's name. */
    subtitle?: string;
    url: string;
    /** What Simkl is told is playing: the movie, or the show with the season and episode. */
    scrobble?: ScrobbleMedia;
    /** The show's remaining episodes after this one, for Next episode / auto-play (same show only). */
    queue?: readonly Playable[];
}
