// YouTube trailers on Samsung TVs (docs/decisions/tizen.md, tv-parity.md): TMDB gives a video id; Tuned opens the
// official YouTube app (or the watch URL in the browser harness). Never fetch YouTube AV into AVPlay.

/** YouTube's own ids are 11 characters; reject anything else so a bad cache never opens a weird link. */
export const youtubeId = (raw: string): string | null => (/^[A-Za-z0-9_-]{11}$/.test(raw.trim()) ? raw.trim() : null);

export const watchUrl = (videoId: string): string => `https://www.youtube.com/watch?v=${videoId}`;

/** Samsung's documented Cobalt deep-link payload (flutter-tizen's tizen_app_control example). */
export const youtubePayload = (videoId: string): string => `#watch?v=${videoId}&launch=launcher`;

/** Cobalt YouTube first, then the older packaged id some 2020 TVs still use. */
export const YOUTUBE_APP_IDS = ["com.samsung.tv.cobalt-yt", "9Ur5IzDKqV.TizenYouTube"] as const;

export type OpenTrailerResult = { ok: true } | { ok: false; reason: "bad-id" | "no-handler" };
