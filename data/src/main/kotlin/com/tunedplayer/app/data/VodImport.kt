package com.tunedplayer.app.data

/**
 * After Live TV is up from a preview or SharedChannels fill, the refresh can still be reading or saving the rest of
 * the playlist, fetching Xtream details, or loading a portal/media library — films and shows are not ready yet.
 * Browse shows a non-blocking banner for those steps so Movies/Shows never look empty without an explanation.
 */
object VodImport {
    /** Steps that still grow the VOD catalogue after channels may already be browseable. */
    fun inProgress(progress: SyncProgress?): Boolean {
        val step = progress?.step ?: return false
        return step == SyncProgress.Step.ReadPlaylist ||
            step == SyncProgress.Step.SavePlaylist ||
            step == SyncProgress.Step.Details ||
            step == SyncProgress.Step.Library
    }

    /**
     * Show the VOD import banner: not first-run (Live already left the full-screen steps), at least one channel is
     * cached, a refresh is running, and the active step is still importing films/shows.
     */
    fun showBanner(
        firstRun: Boolean,
        channels: Int,
        refreshing: Boolean,
        progress: SyncProgress?,
        requestedProgress: SyncProgress?,
    ): Boolean {
        if (firstRun || channels <= 0 || !refreshing) return false
        return inProgress(requestedProgress) || inProgress(progress)
    }

    /** Prefer the person-started progress, else the worker's overall progress. */
    fun activeProgress(
        progress: SyncProgress?,
        requestedProgress: SyncProgress?,
    ): SyncProgress? = when {
        inProgress(requestedProgress) -> requestedProgress
        inProgress(progress) -> progress
        else -> null
    }
}
