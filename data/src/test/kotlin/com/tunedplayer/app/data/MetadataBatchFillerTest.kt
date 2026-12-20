package com.tunedplayer.app.data

import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MetadataBatchFillerTest {
    @Test
    fun mixedChunkRetriesThenSkipsInsteadOfStalling() = runTest {
        val sleeps = mutableListOf<Long>()
        val applied = mutableListOf<List<String>>()
        val seen = mutableListOf<String>()
        val filler =
            MetadataBatchFiller(
                tag = "TestFiller",
                lookupError = "Lookup failed",
                stopLabel = "test",
                applyNames = { names, _ -> applied += names },
                ask = { name, _ ->
                    seen += name
                    if (name == "Flaky") RatingAsk.FAILED else RatingAsk.ANSWERED
                },
                nowMs = { 0L },
                sleep = { sleeps += it },
            )

        val names = listOf("Good1", "Flaky", "Good2", "Good3", "Good4", "Good5", "NextChunk")
        filler.run(tv = false) { names }

        assertNull(filler.progress.value)
        assertEquals(listOf(MetadataBatchFiller.RETRY_CHUNK_MS, MetadataBatchFiller.RETRY_CHUNK_MS), sleeps)
        assertEquals(1, seen.count { it == "NextChunk" })
        assertEquals(3, seen.count { it == "Flaky" })
        assertEquals(1, applied.size)
        assertTrue(applied.single().containsAll(listOf("Good1", "Good2", "Good3", "Good4", "Good5", "NextChunk")))
        assertTrue("Flaky" !in applied.single())
    }

    @Test
    fun allFailedBacksOffThenStopsAfterGiveUp() = runTest {
        val sleeps = mutableListOf<Long>()
        val seen = mutableListOf<String>()
        val filler =
            MetadataBatchFiller(
                tag = "TestFiller",
                lookupError = "Lookup failed",
                stopLabel = "test",
                applyNames = { _, _ -> },
                ask = { name, _ ->
                    seen += name
                    RatingAsk.FAILED
                },
                nowMs = { 0L },
                sleep = { sleeps += it },
            )

        filler.run(tv = true) { listOf("A", "B", "C", "D", "E", "F", "G") }

        assertEquals(listOf(MetadataBatchFiller.BACK_OFF_MS, MetadataBatchFiller.BACK_OFF_MS), sleeps)
        assertEquals(0, seen.count { it == "G" })
    }

    @Test
    fun rateLimitWaitDoublesUpToFiveMinutes() {
        assertEquals(30_000L, MetadataBatchFiller.rateLimitWaitMs(1))
        assertEquals(60_000L, MetadataBatchFiller.rateLimitWaitMs(2))
        assertEquals(120_000L, MetadataBatchFiller.rateLimitWaitMs(3))
        assertEquals(240_000L, MetadataBatchFiller.rateLimitWaitMs(4))
        assertEquals(300_000L, MetadataBatchFiller.rateLimitWaitMs(5))
        assertEquals(300_000L, MetadataBatchFiller.rateLimitWaitMs(10))
    }
}
