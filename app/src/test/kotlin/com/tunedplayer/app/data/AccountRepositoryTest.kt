package com.tunedplayer.app.data

import com.tunedplayer.app.core.XtreamAccount
import org.junit.Test
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * "Every connection is in use" must only come from other devices. A download running when Home asked the server
 * used to count as someone else watching, so tapping a channel waited for a press of play.
 */
class AccountRepositoryTest {
    private val now = 1_000_000_000L
    private val full =
        XtreamAccount.Info(
            status = "Active",
            expiresAt = null,
            activeConnections = 1,
            maxConnections = 1,
            trial = false,
        )

    @Test
    fun `an answer taken while a download or the player is open is not trusted`() {
        assertFalse(AccountRepository.withoutOwnStream(ownStreamOpen = true, noStreamSince = 0, now = now))
    }

    @Test
    fun `an answer taken just after Tuned closed its stream is not trusted`() {
        assertFalse(AccountRepository.withoutOwnStream(ownStreamOpen = false, noStreamSince = now - 5_000, now = now))
    }

    @Test
    fun `an answer taken with nothing of Tuned's open for a while is`() {
        assertTrue(
            AccountRepository.withoutOwnStream(
                ownStreamOpen = false,
                noStreamSince = now - AccountRepository.OWN_STREAM_GONE_MS,
                now = now,
            ),
        )
    }

    @Test
    fun `a fresh full answer is ignored while Tuned's own stream may still be counted`() {
        assertNull(
            AccountRepository.confirmFullElsewhere(
                full,
                noStreamSince = now - 30_000,
                now = now,
            ),
        )
    }

    @Test
    fun `a fresh full answer after Tuned has been quiet long enough still waits`() {
        assertNotNull(
            AccountRepository.confirmFullElsewhere(
                full,
                noStreamSince = now - AccountRepository.OWN_STREAM_GONE_MS,
                now = now,
            ),
        )
    }

    @Test
    fun `a fresh answer that is no longer full does not wait`() {
        val free = full.copy(activeConnections = 0)
        assertNull(
            AccountRepository.confirmFullElsewhere(
                free,
                noStreamSince = now - AccountRepository.OWN_STREAM_GONE_MS,
                now = now,
            ),
        )
    }
}
