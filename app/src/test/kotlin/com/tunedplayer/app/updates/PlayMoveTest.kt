package com.tunedplayer.app.updates

import android.app.Application
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Sideloaded copies open the Play listing; Play App Signing cannot update them in place. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PlayMoveTest {
    private val app: Application = ApplicationProvider.getApplicationContext()

    @Test
    fun githubCopiesNeedToMoveToPlay() {
        assertTrue(PlayMove.needed())
    }

    @Test
    fun listingMatchesTheWebsite() {
        assertEquals("https://play.google.com/store/apps/details?id=com.tunedplayer.app", PlayMove.LISTING)
    }

    @Test
    fun openStartsThePlayStoreThenTheListing() {
        assertTrue(PlayMove.open(app))
        val first = shadowOf(app).nextStartedActivity
        assertEquals(Intent.ACTION_VIEW, first.action)
        val data = first.data?.toString().orEmpty()
        assertTrue(data.contains("com.tunedplayer.app"), data)
    }
}
