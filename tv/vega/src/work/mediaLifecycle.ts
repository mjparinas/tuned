// Amazon requires media apps to release the video decoder when backgrounded (no playback while
// hidden on Vega). Keep resume context in the model; tear down VideoPlayer via OneStream.stop →
// deinitialize.

export type AppStateStatus = "active" | "background" | "inactive" | "unknown" | "extension";

export type MediaLifecycleHost = {
    /** True while the player route (or trailer) holds a media session. */
    holdingMedia: () => boolean;
    /** Pause/scrobble, deinitialize the player, return to the detail / Live TV screen. */
    releaseMedia: () => Promise<void>;
};

/**
 * Calls releaseMedia when the app leaves the foreground. Ignores the first "active" and duplicate
 * backgrounds. Returns an unsubscribe function.
 */
export function bindMediaReleaseOnBackground(
    subscribe: (listener: (status: AppStateStatus) => void) => () => void,
    host: MediaLifecycleHost,
): () => void {
    let last: AppStateStatus | null = null;
    return subscribe((status) => {
        const leaving = status === "background" || status === "inactive";
        const wasForeground = last === null || last === "active";
        last = status;
        if (!leaving || !wasForeground) return;
        if (!host.holdingMedia()) return;
        void host.releaseMedia();
    });
}
