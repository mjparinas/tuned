package com.tunedplayer.app.data

import org.junit.Test
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/** Live can be ready while films/shows are still importing (#598). */
class VodImportTest {
    @Test
    fun vodStepsAreRecognised() {
        assertTrue(VodImport.inProgress(SyncProgress(SyncProgress.Step.ReadPlaylist)))
        assertTrue(VodImport.inProgress(SyncProgress(SyncProgress.Step.SavePlaylist)))
        assertTrue(VodImport.inProgress(SyncProgress(SyncProgress.Step.Details)))
        assertTrue(VodImport.inProgress(SyncProgress(SyncProgress.Step.Library)))
        assertFalse(VodImport.inProgress(SyncProgress(SyncProgress.Step.DownloadGuide)))
        assertFalse(VodImport.inProgress(null))
    }

    @Test
    fun bannerNeedsLiveReadyAndARunningVodStep() {
        val reading = SyncProgress(SyncProgress.Step.ReadPlaylist)
        assertFalse(VodImport.showBanner(firstRun = true, channels = 10, refreshing = true, progress = reading, requestedProgress = null))
        assertFalse(VodImport.showBanner(firstRun = false, channels = 0, refreshing = true, progress = reading, requestedProgress = null))
        assertFalse(VodImport.showBanner(firstRun = false, channels = 10, refreshing = false, progress = reading, requestedProgress = null))
        assertTrue(VodImport.showBanner(firstRun = false, channels = 10, refreshing = true, progress = reading, requestedProgress = null))
        assertTrue(
            VodImport.showBanner(
                firstRun = false,
                channels = 10,
                refreshing = true,
                progress = null,
                requestedProgress = SyncProgress(SyncProgress.Step.Library),
            ),
        )
    }

    @Test
    fun activeProgressPrefersWhatThePersonStarted() {
        val requested = SyncProgress(SyncProgress.Step.Details)
        val background = SyncProgress(SyncProgress.Step.ReadPlaylist)
        assertSame(requested, VodImport.activeProgress(background, requested))
        assertSame(background, VodImport.activeProgress(background, null))
        assertNull(VodImport.activeProgress(SyncProgress(SyncProgress.Step.DownloadGuide), null))
    }
}
