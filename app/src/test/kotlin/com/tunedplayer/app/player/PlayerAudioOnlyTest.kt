package com.tunedplayer.app.player

import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.TrackGroup
import androidx.media3.common.Tracks
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class PlayerAudioOnlyTest {
    @Test
    fun audioWithoutVideoIsAudioOnly() {
        assertTrue(PlayerAudioOnly.isAudioOnly(tracks(audio = true, video = false)))
    }

    @Test
    fun videoWithAudioIsNotAudioOnly() {
        assertFalse(PlayerAudioOnly.isAudioOnly(tracks(audio = true, video = true)))
    }

    @Test
    fun emptyTracksAreNotAudioOnly() {
        assertFalse(PlayerAudioOnly.isAudioOnly(Tracks.EMPTY))
    }

    private fun tracks(
        audio: Boolean,
        video: Boolean,
    ): Tracks {
        val groups = mutableListOf<Tracks.Group>()
        if (audio) {
            groups +=
                Tracks.Group(
                    TrackGroup(Format.Builder().setSampleMimeType(MimeTypes.AUDIO_AAC).build()),
                    false,
                    intArrayOf(C.FORMAT_HANDLED),
                    booleanArrayOf(true),
                )
        }
        if (video) {
            groups +=
                Tracks.Group(
                    TrackGroup(Format.Builder().setSampleMimeType(MimeTypes.VIDEO_H264).build()),
                    false,
                    intArrayOf(C.FORMAT_HANDLED),
                    booleanArrayOf(true),
                )
        }
        return Tracks(groups)
    }
}
