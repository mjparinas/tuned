package com.tunedplayer.app.ui.browse

import android.app.Application
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import androidx.work.Configuration
import androidx.work.testing.SynchronousExecutor
import androidx.work.testing.WorkManagerTestInitHelper
import com.tunedplayer.app.TunedApp
import com.tunedplayer.app.container
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.OrderedGroups
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.data.db.ItemEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertSame
import kotlin.test.assertTrue

/**
 * Live TV's chips read the pinned groups while the ViewModel is built. Declared below the channel list, the pins were
 * still null then, and opening Live TV crashed with a NullPointerException (found by the screenshots,
 * docs/decisions/screenshots.md).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class BrowseViewModelTest {
    @Test
    fun watchlistReusesOneFlowPerTab() {
        val app = ApplicationProvider.getApplicationContext<Application>()
        WorkManagerTestInitHelper.initializeTestWorkManager(app, Configuration.Builder().setExecutor(SynchronousExecutor()).build())
        val vm = BrowseViewModel(app)
        for (kind in listOf(ContentKind.MOVIE, ContentKind.SERIES)) {
            assertSame(vm.traktWatchlist(kind), vm.traktWatchlist(kind))
        }
    }

    @Test
    fun liveTvChipsLoadWithoutCrashing() {
        val app = ApplicationProvider.getApplicationContext<Application>()
        WorkManagerTestInitHelper.initializeTestWorkManager(app, Configuration.Builder().setExecutor(SynchronousExecutor()).build())
        val vm = BrowseViewModel(app)
        var chips: List<String>? = null
        val watching =
            CoroutineScope(Dispatchers.Main).launch {
                vm.groups(ContentKind.LIVE).collect { list -> chips = list.map { it.groupName } }
            }
        // Runs the chips' collection on the main thread, where the null pins threw.
        shadowOf(Looper.getMainLooper()).idle()
        watching.cancel()
        assertTrue(chips != null)
    }

    /**
     * Custom category order is applied from settings without a second StateFlow combine that left chips on the initial
     * empty list during ViewModel init (screenshot Render failure on Order groups).
     */
    @Test
    fun liveTvChipsRespectOrderedGroups() = runBlocking {
        val app = ApplicationProvider.getApplicationContext<TunedApp>()
        WorkManagerTestInitHelper.initializeTestWorkManager(
            app,
            Configuration.Builder().setExecutor(SynchronousExecutor()).build(),
        )
        runBlocking(Dispatchers.IO) {
            app.container.db.items().insertAll(
                listOf(
                    liveItem(1, "Alpha One", "Alpha"),
                    liveItem(2, "Beta One", "Beta"),
                    liveItem(3, "Gamma One", "Gamma"),
                ),
            )
            app.container.settings.update {
                it.copy(orderedGroups = OrderedGroups.replaceKind("", ContentKind.LIVE.code, listOf("Gamma", "Alpha", "Beta")))
            }
        }
        val vm = BrowseViewModel(app)
        val names =
            withTimeout(10_000) {
                while (true) {
                    shadowOf(Looper.getMainLooper()).idle()
                    val value = vm.groups(ContentKind.LIVE).value.map { it.groupName }
                    if (value.size == 3) return@withTimeout value
                    delay(50)
                }
                @Suppress("UNREACHABLE_CODE")
                error("unreachable")
            }
        assertEquals(listOf("Gamma", "Alpha", "Beta"), names)
    }

    private fun liveItem(
        id: Long,
        name: String,
        group: String,
    ) = ItemEntity(
        id = id,
        kind = ContentKind.LIVE.code,
        name = name,
        searchName = Search.indexText(name),
        groupName = group,
        region = "CA",
        adult = false,
        logo = null,
        url = "http://example.invalid/$id",
        tvgId = null,
        showKey = null,
        showName = null,
        season = null,
        episode = null,
        sortOrder = id.toInt(),
    )
}
