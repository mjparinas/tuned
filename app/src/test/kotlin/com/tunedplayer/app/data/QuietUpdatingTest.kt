package com.tunedplayer.app.data

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class QuietUpdatingTest {
    @Test
    fun backgroundProgressIgnoresPersonStarted() {
        val background = SyncProgress(SyncProgress.Step.DownloadGuide)
        val requested = SyncProgress(SyncProgress.Step.ReadPlaylist)
        assertNull(QuietUpdating.backgroundProgress(background, requested))
        assertEquals(background, QuietUpdating.backgroundProgress(background, null))
    }

    @Test
    fun showBannerOnlyForScheduledWorkWithProgress() {
        val progress = SyncProgress(SyncProgress.Step.SavePlaylist)
        assertTrue(
            QuietUpdating.showBanner(
                firstRun = false,
                refreshing = true,
                progress = progress,
                requestedProgress = null,
                requestedPending = false,
                vodShowing = false,
            ),
        )
        assertFalse(
            QuietUpdating.showBanner(
                firstRun = false,
                refreshing = true,
                progress = progress,
                requestedProgress = SyncProgress(SyncProgress.Step.Details),
                requestedPending = false,
                vodShowing = false,
            ),
        )
        assertFalse(
            QuietUpdating.showBanner(
                firstRun = false,
                refreshing = true,
                progress = progress,
                requestedProgress = null,
                requestedPending = false,
                vodShowing = true,
            ),
        )
        assertFalse(
            QuietUpdating.showBanner(
                firstRun = true,
                refreshing = true,
                progress = progress,
                requestedProgress = null,
                requestedPending = false,
                vodShowing = false,
            ),
        )
    }

    @Test
    fun showStartingWhileScheduledHasNotReported() {
        assertTrue(
            QuietUpdating.showStarting(
                firstRun = false,
                refreshing = true,
                progress = null,
                requestedProgress = null,
                requestedPending = false,
                vodShowing = false,
            ),
        )
        assertFalse(
            QuietUpdating.showStarting(
                firstRun = false,
                refreshing = true,
                progress = SyncProgress(SyncProgress.Step.DownloadPlaylist),
                requestedProgress = null,
                requestedPending = false,
                vodShowing = false,
            ),
        )
        assertFalse(
            QuietUpdating.showStarting(
                firstRun = false,
                refreshing = true,
                progress = null,
                requestedProgress = null,
                requestedPending = true,
                vodShowing = false,
            ),
        )
    }

    @Test
    fun lastRefreshedTakesTheNewerStamp() {
        assertEquals(90L, QuietUpdating.lastRefreshedAt(40L, 90L))
        assertEquals(40L, QuietUpdating.lastRefreshedAt(40L, 0L))
        assertEquals(0L, QuietUpdating.lastRefreshedAt(0L, 0L))
    }
}
