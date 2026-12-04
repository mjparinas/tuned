package com.tunedplayer.app

import androidx.test.core.app.ApplicationProvider
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/**
 * The unit tests start the real app, whose automatic crash reports and usage stats once reached the live admin's
 * Reports from a "robolectric" device (2026-12-03). Gradle points them at a dead loopback address instead.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class TestServerUrlTest {
    @Test
    fun theTestsNeverTalkToTheLiveSite() {
        val app = ApplicationProvider.getApplicationContext<TunedApp>()
        assertEquals("http://127.0.0.1:9", app.container.tvSignInUrl)
    }
}
