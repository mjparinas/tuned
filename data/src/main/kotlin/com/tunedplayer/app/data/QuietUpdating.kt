package com.tunedplayer.app.data

/**
 * Scheduled playlist/guide refreshes stay out of the way of browsing (side-table writes, cache usable throughout) but
 * still show a quiet "Updating…" cue with progress and ETA — confidence without Chillio-style blocking loads, and
 * without the loud step bar that made Melvin hide scheduled work entirely (2026-11-18).
 */
object QuietUpdating {
    /**
     * A scheduled worker's progress only. When the person started a refresh, [requestedProgress] owns the loud bar
     * instead.
     */
    fun backgroundProgress(
        progress: SyncProgress?,
        requestedProgress: SyncProgress?,
    ): SyncProgress? = progress.takeIf { requestedProgress == null }

    /**
     * Quiet "Updating…" bar: not first-run, Live is already up (VOD banner handles that case), a refresh is running,
     * nothing person-started is showing, and the VOD import banner is not already explaining the same work.
     */
    fun showBanner(
        firstRun: Boolean,
        refreshing: Boolean,
        progress: SyncProgress?,
        requestedProgress: SyncProgress?,
        requestedPending: Boolean,
        vodShowing: Boolean,
    ): Boolean {
        if (firstRun || vodShowing || !refreshing) return false
        if (requestedPending || requestedProgress != null) return false
        return progress != null
    }

    /**
     * Scheduled work has been asked for but has not reported a step yet — same slot as [showBanner], indeterminate.
     */
    fun showStarting(
        firstRun: Boolean,
        refreshing: Boolean,
        progress: SyncProgress?,
        requestedProgress: SyncProgress?,
        requestedPending: Boolean,
        vodShowing: Boolean,
    ): Boolean {
        if (firstRun || vodShowing || !refreshing) return false
        if (requestedPending || requestedProgress != null) return false
        return progress == null
    }

    /** Newest of playlist and guide sync times, for a single "Last refreshed" line. */
    fun lastRefreshedAt(
        lastPlaylistSync: Long,
        lastGuideSync: Long,
    ): Long = maxOf(lastPlaylistSync, lastGuideSync)
}
