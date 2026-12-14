package com.tunedplayer.app.player

import androidx.media3.common.PlaybackException
import com.tunedplayer.app.R
import com.tunedplayer.app.player.PlayerFailure.Trouble
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * Delight audit, 2026-12-05: a stream that wouldn't play showed "Can't play this stream (ERROR_CODE_IO_BAD_HTTP_STATUS)".
 * The player now says what kind of trouble it is in words; these are the kinds Media3's codes fall into.
 */
class PlayerFailureTest {
    @Test
    fun codesBecomeKindsAPersonCanActOn() {
        assertEquals(Trouble.Refused, PlayerFailure.troubleOf(PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS))
        assertEquals(Trouble.Refused, PlayerFailure.troubleOf(PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND))
        assertEquals(Trouble.TimedOut, PlayerFailure.troubleOf(PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT))
        assertEquals(Trouble.TimedOut, PlayerFailure.troubleOf(PlaybackException.ERROR_CODE_TIMEOUT))
        assertEquals(Trouble.Network, PlayerFailure.troubleOf(PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED))
        assertEquals(Trouble.Network, PlayerFailure.troubleOf(PlaybackException.ERROR_CODE_IO_UNSPECIFIED))
        assertEquals(Trouble.Format, PlayerFailure.troubleOf(PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED))
        assertTrue(StreamPeek.Kind.Html.refused())
        assertFalse(StreamPeek.Kind.Media.refused())
        assertEquals(Trouble.Format, PlayerFailure.troubleOf(PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED))
        assertEquals(Trouble.Format, PlayerFailure.troubleOf(PlaybackException.ERROR_CODE_AUDIO_TRACK_INIT_FAILED))
        assertEquals(Trouble.Other, PlayerFailure.troubleOf(PlaybackException.ERROR_CODE_UNSPECIFIED))
        assertEquals(Trouble.Other, PlayerFailure.troubleOf(null))
        assertEquals(R.string.player_error_start, Trouble.StartFailed.words)
    }
}
