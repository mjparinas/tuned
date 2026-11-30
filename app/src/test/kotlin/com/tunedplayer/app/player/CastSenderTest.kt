package com.tunedplayer.app.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.fail
import org.junit.Test

/** Chromecast sender is skipped on a TV and fails quietly when Play Services has no module. */
class CastSenderTest {
    @Test
    fun skipsOnATelevision() {
        assertNull(
            CastSender.open(isTv = true) {
                fail("must not open on a TV")
                "sender"
            },
        )
    }

    @Test
    fun opensOnAPhone() {
        assertEquals("sender", CastSender.open(isTv = false) { "sender" })
    }

    @Test
    fun aMissingModuleIsNullWithoutThrowing() {
        assertNull(CastSender.open(isTv = false) { error("dynamite missing") })
    }
}
