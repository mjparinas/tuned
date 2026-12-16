package com.tunedplayer.app.data

import com.tunedplayer.app.core.SharedMetadata
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.test.runTest
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertTrue

/**
 * Shared metadata from a big library (crash report 2026-12-13, ~40k films): each TMDB answer went up alone, so the
 * server's 120 uploads an hour ran out in minutes, and that 429 also paused lookups; one title the server can't take
 * turned its whole batch away.
 */
class AccountMetadataCacheTest {
    private var clock = 1_000L
    private val lookups = mutableListOf<String>()
    private val contributes = mutableListOf<List<SharedMetadata.Row>>()
    private var contributeLimited = false
    private var lookupLimited = false
    private var flushGate = CompletableDeferred<Unit>()

    private val cache =
        AccountMetadataCache(
            ready = { true },
            lookupRemote = { keys ->
                lookups += keys
                if (lookupLimited) throw SharedRateLimited()
                emptyList()
            },
            contributeRemote = { rows ->
                contributes.add(rows)
                if (contributeLimited) throw SharedRateLimited()
            },
            now = { clock },
            wait = { flushGate.await() },
        )

    private fun miss(name: String) = SharedMetadata.Row(key = "movie|$name", found = false, fetchedAt = 1)

    @Test
    fun contributesWaitForCompanyAndGoUpTogether() = runTest {
        val first = async(start = CoroutineStart.UNDISPATCHED) { cache.contribute(listOf(miss("A"))) }
        // Later answers join the waiting batch without a request of their own.
        cache.contribute(listOf(miss("B")))
        cache.contribute(listOf(miss("C"), miss("A")))
        assertEquals(0, contributes.size)
        flushGate.complete(Unit)
        first.await()
        assertEquals(1, contributes.size)
        assertEquals(listOf("movie|B", "movie|C", "movie|A"), contributes.single().map { it.key })
    }

    @Test
    fun aFullBatchGoesUpAtOnce() = runTest {
        val first = async(start = CoroutineStart.UNDISPATCHED) { cache.contribute(listOf(miss("first"))) }
        cache.contribute((1 until SharedMetadata.MAX_BATCH).map { miss("Film $it") })
        assertEquals(1, contributes.size)
        assertEquals(SharedMetadata.MAX_BATCH, contributes.single().size)
        flushGate.complete(Unit)
        first.await()
        assertEquals(1, contributes.size)
    }

    @Test
    fun keysTheServerTurnsAwayNeverLeave() = runTest {
        cache.lookup(listOf("movie|Dune", "movie|", "movie|Bad\nName", "tv|" + "x".repeat(SharedMetadata.MAX_NAME + 1)))
        assertEquals(listOf("movie|Dune"), lookups)
        flushGate.complete(Unit)
        cache.contribute(listOf(miss("Ok"), miss("Line\rbreak")))
        assertEquals(listOf("movie|Ok"), contributes.single().map { it.key })
    }

    @Test
    fun aContributeLimitDoesNotStopLookups() = runTest {
        contributeLimited = true
        flushGate.complete(Unit)
        cache.contribute(listOf(miss("A")))
        assertTrue(cache.enabled())
        assertIs<SharedLookup.Ok>(cache.lookup(listOf("movie|Dune")))
        assertEquals(listOf("movie|Dune"), lookups)
        // Sharing itself waits out the pause.
        cache.contribute(listOf(miss("B")))
        assertEquals(1, contributes.size)
        clock += AccountMetadataCache.PAUSE_MS
        cache.contribute(listOf(miss("C")))
        assertEquals(2, contributes.size)
    }

    @Test
    fun aLookupLimitPausesLookups() = runTest {
        lookupLimited = true
        assertIs<SharedLookup.RateLimited>(cache.lookup(listOf("movie|Dune")))
        assertEquals(false, cache.enabled())
        flushGate.complete(Unit)
        cache.contribute(listOf(miss("Dune")))
        assertEquals(1, contributes.size)
        clock += AccountMetadataCache.PAUSE_MS
        assertTrue(cache.enabled())
    }
}
