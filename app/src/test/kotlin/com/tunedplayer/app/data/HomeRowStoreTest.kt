package com.tunedplayer.app.data

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.HomeRows
import kotlinx.coroutines.runBlocking
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Each profile's Home row layout, synced with the account backup (docs/decisions/playlist.md). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class HomeRowStoreTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private lateinit var store: HomeRowStore

    @Before
    fun setUp() {
        store = HomeRowStore(app)
        runBlocking { store.clear() }
    }

    @Test
    fun orderAndVisibilityComeBackPerProfile() = runBlocking {
        val encoded =
            HomeRows.move(
                HomeRows.setVisible(null, HomeRows.Id.RECENTLY_ADDED, true),
                from = 3,
                by = -3,
            )
        store.set(1, encoded)
        assertEquals(encoded, store.get(1))
        assertNull(store.get(2))
        store.forget(1)
        assertNull(store.get(1))
        store.set(1, encoded)
        store.set(2, encoded)
        store.replaceAll(mapOf(1L to encoded))
        assertEquals(encoded, store.get(1))
        assertNull(store.get(2))
    }
}
