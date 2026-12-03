// YouTube trailer embed helpers (docs/decisions/vega.md): TMDB gives a video id; Vega plays YouTube's official
// embed in a WebView with Tuned's site as Referer (YouTube requires one when Referer would otherwise be empty).

/** YouTube's own ids are 11 characters; reject anything else so a bad cache never loads a weird URL. */
export const youtubeId = (raw: string): string | null => (/^[A-Za-z0-9_-]{11}$/.test(raw.trim()) ? raw.trim() : null);

/**
 * Keep the stick's Back key with Tuned (`App.tsx` → `closeTrailer`), never the WebView.
 * Amazon: once WebView receives Back with `allowSystemKeyEvents`, it always consumes the event, even when the
 * page ignores it — which would strand the remote inside YouTube's chrome. False is required for a reliable exit.
 */
export const trailerAllowSystemKeyEvents = false;

/** Official embed with Tuned's site as Referer. Controls stay on so D-pad can use YouTube's chrome after Down. */
export function trailerSource(videoId: string) {
    return {
        uri: `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1&playsinline=1&controls=1`,
        headers: { Referer: "https://www.tunedplayer.com/" },
    };
}
