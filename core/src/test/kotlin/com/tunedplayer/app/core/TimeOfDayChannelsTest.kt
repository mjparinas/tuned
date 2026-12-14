package com.tunedplayer.app.core

import java.time.ZoneOffset
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class TimeOfDayChannelsTest {
    private data class Ch(
        val id: Long,
        val onNow: Boolean = true,
    )

    @Test
    fun bucketSplitsTheDay() {
        assertEquals(TimeOfDayChannels.Bucket.LATE, TimeOfDayChannels.bucket(0))
        assertEquals(TimeOfDayChannels.Bucket.LATE, TimeOfDayChannels.bucket(4))
        assertEquals(TimeOfDayChannels.Bucket.MORNING, TimeOfDayChannels.bucket(5))
        assertEquals(TimeOfDayChannels.Bucket.MORNING, TimeOfDayChannels.bucket(11))
        assertEquals(TimeOfDayChannels.Bucket.AFTERNOON, TimeOfDayChannels.bucket(12))
        assertEquals(TimeOfDayChannels.Bucket.AFTERNOON, TimeOfDayChannels.bucket(16))
        assertEquals(TimeOfDayChannels.Bucket.EVENING, TimeOfDayChannels.bucket(17))
        assertEquals(TimeOfDayChannels.Bucket.EVENING, TimeOfDayChannels.bucket(21))
        assertEquals(TimeOfDayChannels.Bucket.LATE, TimeOfDayChannels.bucket(22))
        assertEquals(TimeOfDayChannels.Bucket.LATE, TimeOfDayChannels.bucket(23))
        assertEquals(TimeOfDayChannels.Bucket.LATE, TimeOfDayChannels.bucket(-1))
        assertEquals(TimeOfDayChannels.Bucket.LATE, TimeOfDayChannels.bucket(24))
    }

    @Test
    fun bucketAtUsesTheZoneHour() {
        // 2026-12-13 18:30 UTC → evening in UTC, morning in UTC−13 (hour 5).
        val eveningUtc = 1_765_650_600_000L
        assertEquals(TimeOfDayChannels.Bucket.EVENING, TimeOfDayChannels.bucketAt(eveningUtc, ZoneOffset.UTC))
        assertEquals(
            TimeOfDayChannels.Bucket.MORNING,
            TimeOfDayChannels.bucketAt(eveningUtc, ZoneOffset.ofHours(-13)),
        )
    }

    @Test
    fun pickPrefersFavouritesThenRecentThenPopularAndSkipsOffAir() {
        val favs = listOf(Ch(1), Ch(2, onNow = false), Ch(3))
        val recent = listOf(Ch(3), Ch(4), Ch(5, onNow = false))
        val popular = listOf(Ch(4), Ch(6), Ch(1), Ch(7))
        val picked =
            TimeOfDayChannels.pick(
                favs,
                recent,
                popular,
                id = Ch::id,
                onNow = Ch::onNow,
                limit = 5,
            )
        assertEquals(listOf(1L, 3L, 4L, 6L, 7L), picked.map { it.id })
    }

    @Test
    fun pickStopsAtTheLimitAndZeroLimitYieldsNothing() {
        val rows = (1L..10L).map { Ch(it) }
        assertEquals(3, TimeOfDayChannels.pick(rows, emptyList(), emptyList(), Ch::id, Ch::onNow, limit = 3).size)
        assertTrue(TimeOfDayChannels.pick(rows, rows, rows, Ch::id, Ch::onNow, limit = 0).isEmpty())
        assertTrue(
            TimeOfDayChannels
                .pick(
                    listOf(Ch(1, onNow = false)),
                    listOf(Ch(2, onNow = false)),
                    listOf(Ch(3, onNow = false)),
                    Ch::id,
                    Ch::onNow,
                ).isEmpty(),
        )
    }
}
