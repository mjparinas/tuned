package com.tunedplayer.app.data

import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.HomeCarousels
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNull

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class HomeCarouselStoreTest {
    private lateinit var store: HomeCarouselStore

    @org.junit.Before
    fun setUp() {
        store = HomeCarouselStore(ApplicationProvider.getApplicationContext())
    }

    @After
    fun tearDown() = runTest { store.clear() }

    @Test
    fun setGetAndForget() = runTest {
        val encoded =
            HomeCarousels.encode(
                listOf(
                    HomeCarousels.Carousel(
                        id = "c1",
                        kind = HomeCarousels.Kind.TRAKT_LIST,
                        title = "Oscars",
                        traktListId = "oscars",
                    ),
                ),
            )
        store.set(1, encoded)
        assertEquals(encoded, store.get(1))
        store.forget(1)
        assertNull(store.get(1))
    }

    @Test
    fun replaceAllClearsMissingProfiles() = runTest {
        store.set(1, "c1\tTRAKT_LIST\t1\tA\tid\t\tBOTH\tpopularity.desc\t\t\t")
        store.set(2, "c2\tTMDB_DISCOVER\t1\tB\t\t\tMOVIE\tvote_average.desc\ten\t1990\t1999")
        store.replaceAll(mapOf(1L to "c1\tTRAKT_LIST\t1\tKept\tid\t\tBOTH\tpopularity.desc\t\t\t"))
        assertEquals("Kept", HomeCarousels.decode(store.get(1)).single().title)
        assertNull(store.get(2))
    }
}
