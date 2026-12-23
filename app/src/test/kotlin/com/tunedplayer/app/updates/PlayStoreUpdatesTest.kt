package com.tunedplayer.app.updates

import android.app.Application
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The Play listing check: a newer version on the page, the same version, and a page that doesn't name one. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PlayStoreUpdatesTest {
    private val server = MockWebServer()
    private val app: Application = ApplicationProvider.getApplicationContext()

    @Before fun start() = server.start()

    @After fun stop() = server.close()

    @Test
    fun readsTheVersionTheListingShows() {
        assertEquals("3.1.2", PlayStoreUpdates.versionIn(page("3.1.2")))
        assertNull(PlayStoreUpdates.versionIn("<html>no version</html>"))
    }

    @Test
    fun aNewerListingIsAvailable() = runBlocking {
        server.enqueue(MockResponse(body = page("3.2.0")))
        val updates = updates(installedCode = 3_001_002)
        assertIs<PlayStoreUpdates.State.Available>(updates.check(force = true))
        assertEquals("3.2.0", (updates.state.value as PlayStoreUpdates.State.Available).versionName)
    }

    @Test
    fun theSameListingIsUpToDate() = runBlocking {
        server.enqueue(MockResponse(body = page("3.1.2")))
        val updates = updates(installedCode = 3_001_002)
        assertEquals(PlayStoreUpdates.State.UpToDate, updates.check(force = true))
    }

    @Test
    fun aListingWithoutAVersionFails() = runBlocking {
        server.enqueue(MockResponse(body = "<html>Play</html>"))
        val updates = updates(installedCode = 3_001_002)
        assertEquals(PlayStoreUpdates.State.Failed, updates.check(force = true))
    }

    @Test
    fun theListingRequestLeavesTheScreenThread() {
        assertEquals(Looper.getMainLooper(), Looper.myLooper(), "the test runs on the screen thread")
        val onMain = AtomicBoolean(false)
        val http =
            OkHttpClient
                .Builder()
                .addInterceptor { chain ->
                    if (Looper.myLooper() == Looper.getMainLooper()) onMain.set(true)
                    chain.proceed(chain.request())
                }.build()
        server.enqueue(MockResponse(body = page("3.2.0")))
        val updates = updates(installedCode = 3_001_002, http = http)
        runBlocking { assertIs<PlayStoreUpdates.State.Available>(updates.check(force = true)) }
        assertFalse(onMain.get(), "the Play listing was asked on the screen thread")
        assertTrue(updates.state.value is PlayStoreUpdates.State.Available)
    }

    private fun updates(
        installedCode: Int,
        http: OkHttpClient = OkHttpClient(),
    ) = PlayStoreUpdates(
        app,
        http,
        listing = server.url("/store").toString(),
        installedCode = installedCode,
        enabled = true,
    )

    private fun page(version: String) = """<html><script>"141":[[["$version"]]]</script></html>"""
}
