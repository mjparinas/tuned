package com.tunedplayer.app.data

import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.TunedApp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/** The Search screen's recent searches: newest first, no repeats, eight at most, per profile, and gone on sign-out. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class RecentSearchStoreTest {
    private val app: TunedApp = ApplicationProvider.getApplicationContext()
    private val store = RecentSearchStore(app)

    @After
    fun tearDown() = runBlocking(Dispatchers.IO) { store.clear() }

    @Test
    fun newestFirstWithoutRepeats() = runBlocking(Dispatchers.IO) {
        store.add(1, "hockey")
        store.add(1, "news")
        store.add(1, "HOCKEY ")
        assertEquals(listOf("HOCKEY", "news"), store.recent(1).first())
    }

    @Test
    fun keepsTheLastEight() = runBlocking(Dispatchers.IO) {
        (1..10).forEach { store.add(1, "search $it") }
        val recent = store.recent(1).first()
        assertEquals(8, recent.size)
        assertEquals("search 10", recent.first())
        assertEquals("search 3", recent.last())
    }

    @Test
    fun eachProfileHasItsOwn() = runBlocking(Dispatchers.IO) {
        store.add(1, "hockey")
        store.add(2, "cartoons")
        assertEquals(listOf("hockey"), store.recent(1).first())
        assertEquals(listOf("cartoons"), store.recent(2).first())
        store.forget(2)
        assertEquals(emptyList(), store.recent(2).first())
        assertEquals(listOf("hockey"), store.recent(1).first())
    }

    @Test
    fun removeTakesOneOut() = runBlocking(Dispatchers.IO) {
        store.add(1, "hockey")
        store.add(1, "news")
        store.remove(1, "hockey")
        assertEquals(listOf("news"), store.recent(1).first())
    }

    @Test
    fun clearForgetsEveryProfile() = runBlocking(Dispatchers.IO) {
        store.add(1, "hockey")
        store.add(2, "cartoons")
        store.clear()
        assertEquals(emptyList(), store.recent(1).first())
        assertEquals(emptyList(), store.recent(2).first())
    }
}
