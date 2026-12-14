package com.tunedplayer.app.data

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.runBlocking
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Each profile's last list for the add picker (docs/decisions/lists.md). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class LastListStoreTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private lateinit var store: LastListStore

    @Before
    fun setUp() {
        store = LastListStore(app)
        runBlocking { store.clear() }
    }

    @Test
    fun remembersPerProfileAndClears() = runBlocking {
        store.set(1, LastListStore.FAVOURITES)
        store.set(2, 42L)
        assertEquals(LastListStore.FAVOURITES, store.get(1))
        assertEquals(42L, store.get(2))
        store.forget(1)
        assertNull(store.get(1))
        assertEquals(42L, store.get(2))
        store.clear()
        assertNull(store.get(2))
    }
}
