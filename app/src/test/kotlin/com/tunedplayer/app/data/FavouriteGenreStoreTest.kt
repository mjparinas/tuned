package com.tunedplayer.app.data

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.FavouriteGenres
import com.tunedplayer.app.core.TitleGenre
import kotlinx.coroutines.runBlocking
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Each profile's favourite genres, synced with the account backup (docs/decisions/profiles.md). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class FavouriteGenreStoreTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private lateinit var store: FavouriteGenreStore

    @Before
    fun setUp() {
        store = FavouriteGenreStore(app)
        runBlocking { store.clear() }
    }

    @Test
    fun picksComeBackPerProfile() = runBlocking {
        val encoded = FavouriteGenres.encode(setOf(TitleGenre.COMEDY, TitleGenre.ANIMATION))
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
