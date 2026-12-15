package com.tunedplayer.app.work

import androidx.test.core.app.ApplicationProvider
import androidx.work.Configuration
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkQuery
import androidx.work.testing.SynchronousExecutor
import androidx.work.testing.WorkManagerTestInitHelper
import com.tunedplayer.app.TunedApp
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** Cancel stops a person-started refresh without wiping the scheduled playlist/guide periods. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SyncSchedulerTest {
    private val app: TunedApp = ApplicationProvider.getApplicationContext()
    private lateinit var scheduler: SyncScheduler
    private lateinit var work: WorkManager

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(
            app,
            Configuration.Builder().setExecutor(SynchronousExecutor()).build(),
        )
        work = WorkManager.getInstance(app)
        scheduler = SyncScheduler(app)
    }

    @Test
    fun cancelRequestedStopsOnlyTheNowRefresh() = runBlocking {
        scheduler.schedule(playlistHours = 12, guideHours = 6, unmeteredOnly = false)
        scheduler.refreshNow()
        assertTrue(scheduler.requestedPending.first())

        scheduler.cancelRequested()

        assertFalse(scheduler.requestedPending.first())
        val periodic =
            work.getWorkInfos(WorkQuery.fromUniqueWorkNames("refresh-playlist", "refresh-guide")).get()
        assertTrue(periodic.any { it.state == WorkInfo.State.ENQUEUED || it.state == WorkInfo.State.RUNNING })
    }

    @Test
    fun cancelAllStopsNowAndPeriodic() = runBlocking {
        scheduler.schedule(playlistHours = 12, guideHours = 6, unmeteredOnly = false)
        scheduler.refreshNow()

        scheduler.cancelAll()

        assertFalse(scheduler.requestedPending.first())
        val periodic =
            work.getWorkInfos(WorkQuery.fromUniqueWorkNames("refresh-playlist", "refresh-guide")).get()
        assertTrue(periodic.all { it.state.isFinished || it.state == WorkInfo.State.CANCELLED })
    }

    @Test
    fun guideOnlyAndPlaylistOnlyEnqueueRequestedWork() = runBlocking {
        scheduler.refreshNow(guideOnly = true)
        assertTrue(scheduler.requestedPending.first())
        scheduler.cancelRequested()
        assertFalse(scheduler.requestedPending.first())

        scheduler.refreshNow(playlistOnly = true)
        assertTrue(scheduler.requestedPending.first())
        scheduler.cancelRequested()
        assertFalse(scheduler.requestedPending.first())
    }
}
