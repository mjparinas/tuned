package com.tunedplayer.app.data

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.SharedMetadata
import com.tunedplayer.app.data.db.TunedDatabase
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.test.runTest
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * Top rated's shared-cache pass must stop on a 429 instead of treating each one as an empty answer and walking the
 * whole movie library (Melvin, 2026-11-30: ~150k films hammered MetaCache while shows stayed under the hour budget).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SharedMetadataFillTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()
    private val calls = AtomicInteger(0)
    private val store =
        object : SharedMetadataStore {
            var limitedAfter = Int.MAX_VALUE

            override fun enabled() = true

            override suspend fun lookup(keys: List<String>): SharedLookup {
                val n = calls.incrementAndGet()
                if (n > limitedAfter) return SharedLookup.RateLimited
                return SharedLookup.Ok(
                    keys.map { key ->
                        SharedMetadata.Row(
                            key = key,
                            found = true,
                            fetchedAt = 1,
                            tmdbId = n.toLong(),
                            title = key.substringAfter('|'),
                            year = "2021",
                            overview = null,
                            rating = 8.0,
                            poster = null,
                            backdrop = null,
                        )
                    },
                )
            }

            override suspend fun contribute(rows: List<SharedMetadata.Row>) = Unit
        }
    private val metadata =
        MetadataRepository(
            OkHttpClient(),
            "key",
            db.metadata(),
            CoroutineScope(SupervisorJob()),
            online = { true },
            shared = store,
        )

    @After
    fun close() {
        db.close()
    }

    @Test
    fun fillFromSharedStopsOnRateLimitWithoutAskingEveryChunk() = runTest {
        // Three batches of 200 would be needed; first succeeds, second is 429 — stop there.
        store.limitedAfter = 1
        val names = (1..450).map { "Film $it" }
        val filled = metadata.fillFromShared(names, tv = false)
        assertEquals(SharedMetadata.MAX_BATCH, filled)
        assertEquals(2, calls.get(), "must not keep asking after the 429")
        assertTrue(metadata.answered("Film 1", tv = false))
        assertFalse(metadata.answered("Film 250", tv = false), "later chunks wait for TMDB")
    }

    @Test
    fun askWithoutSharedSkipsTheTunedCache() = runTest {
        store.limitedAfter = Int.MAX_VALUE
        calls.set(0)
        // No TMDB server: ask fails, but must not have spent a shared-cache call (Top rated's per-title loop).
        assertEquals(RatingAsk.FAILED, metadata.ask("Dune", tv = false, useShared = false))
        assertEquals(0, calls.get(), "Top rated TMDB loop must not one-key the shared cache")
    }
}
