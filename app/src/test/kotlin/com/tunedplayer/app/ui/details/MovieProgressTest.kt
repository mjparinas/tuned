package com.tunedplayer.app.ui.details

import com.tunedplayer.app.data.db.HistoryEntity
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.runBlocking
import org.junit.Test
import kotlin.test.assertEquals

class MovieProgressTest {
    @Test
    fun resumeTracksPlaybackCompletionAndHistoryRemoval() = runBlocking {
        val started = HistoryEntity(7L, positionMs = 40_000, durationMs = 100_000, watchedAt = 1L)
        val progress = flowOf(emptyList(), listOf(started), listOf(started.copy(positionMs = 95_000)), listOf(started), emptyList())
        assertEquals(listOf(false, true, false, true, false), progress.movieResumable().toList())
    }
}
