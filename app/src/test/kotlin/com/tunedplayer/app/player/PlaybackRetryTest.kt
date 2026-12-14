package com.tunedplayer.app.player

import androidx.media3.common.PlaybackException
import org.junit.Test
import java.io.FileNotFoundException
import java.io.IOException
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * SWIPTV polish / ban prevention: refused and format failures must not auto-reconnect in a loop; network and
 * timeout still get a capped set with a growing pause.
 */
class PlaybackRetryTest {
    @Test
    fun refusedAndFormatAreNotRetried() {
        assertFalse(PlaybackRetry.worthAutoReconnect(PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS))
        assertFalse(PlaybackRetry.worthAutoReconnect(PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND))
        assertFalse(PlaybackRetry.worthAutoReconnect(PlaybackException.ERROR_CODE_IO_NO_PERMISSION))
        assertFalse(PlaybackRetry.worthAutoReconnect(PlaybackException.ERROR_CODE_IO_CLEARTEXT_NOT_PERMITTED))
        assertFalse(PlaybackRetry.worthAutoReconnect(PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED))
        assertFalse(PlaybackRetry.worthAutoReconnect(PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED))
    }

    @Test
    fun networkAndTimeoutMayReconnect() {
        assertTrue(PlaybackRetry.worthAutoReconnect(PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED))
        assertTrue(PlaybackRetry.worthAutoReconnect(PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT))
        assertTrue(PlaybackRetry.worthAutoReconnect(PlaybackException.ERROR_CODE_TIMEOUT))
        assertTrue(PlaybackRetry.worthAutoReconnect(PlaybackException.ERROR_CODE_IO_UNSPECIFIED))
        assertTrue(PlaybackRetry.isNetworkIo(PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED))
        assertFalse(PlaybackRetry.isNetworkIo(PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS))
    }

    @Test
    fun delayGrowsAndCapsAtFive() {
        assertEquals(1_500L, PlaybackRetry.delayMs(1))
        assertEquals(7_500L, PlaybackRetry.delayMs(5))
        assertEquals(5, PlaybackRetry.MAX)
    }

    @Test
    fun loadPolicyRefusesMissingFilesAndLeavesBlips() {
        assertTrue(TunedLoadErrorPolicy.refused(FileNotFoundException("gone")))
        assertTrue(TunedLoadErrorPolicy.refused(IOException("wrap", FileNotFoundException("gone"))))
        assertFalse(TunedLoadErrorPolicy.refused(IOException("blip")))
        assertFalse(TunedLoadErrorPolicy.refused(null))
        assertEquals(2, TunedLoadErrorPolicy.MIN_LOAD_RETRIES)
    }
}
