package com.tunedplayer.app.data

import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.TunedApp
import com.tunedplayer.app.core.PosterLayout
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNull

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PosterLayoutStoreTest {
    private lateinit var store: PosterLayoutStore

    @Before
    fun setUp() {
        store = PosterLayoutStore(ApplicationProvider.getApplicationContext<TunedApp>())
    }

    @Test
    fun setGetAndForget() = runBlocking(Dispatchers.IO) {
        assertNull(store.get(1))
        val encoded =
            PosterLayout.encode(
                PosterLayout.Choice(PosterLayout.Density.COMPACT, showRating = false, showWatched = true),
            )
        store.set(1, encoded)
        assertEquals(encoded, store.get(1))
        assertEquals(encoded, store.flow(1).first())
        store.forget(1)
        assertNull(store.get(1))
    }

    @Test
    fun profilesAreSeparate() = runBlocking(Dispatchers.IO) {
        store.set(1, PosterLayout.Density.COMPACT.name)
        store.set(2, PosterLayout.Density.COMFORTABLE.name)
        assertEquals(PosterLayout.Density.COMPACT.name, store.get(1))
        assertEquals(PosterLayout.Density.COMFORTABLE.name, store.get(2))
        store.clear()
        assertNull(store.get(1))
        assertNull(store.get(2))
    }
}
