// Adaptive HLS is gated to playlist URLs only (docs/decisions/vega.md). Xtream `.ts` and flat
// `.mp4` / `.mkv` stay on Amazon's URL-mode VideoPlayer; `.m3u8` uses the MSE path.

export type PlaybackMode = "url" | "mse";

/** True when `url` is an HLS playlist Amazon expects to play through MSE, not URL mode. */
export function isHlsUrl(url: string): boolean {
    const bare = url.split(/[?#]/, 1)[0] ?? url;
    return /\.m3u8$/i.test(bare);
}

/** URL mode unless the link is HLS and the stick's MSE path is ready. */
export function choosePlaybackMode(url: string, mseReady: boolean): PlaybackMode {
    return isHlsUrl(url) && mseReady ? "mse" : "url";
}
