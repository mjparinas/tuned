package com.tunedplayer.app.ui.settings

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.data.TunedAccount
import com.tunedplayer.app.data.TvRelay
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.assertEquals
import kotlin.test.assertFalse

/**
 * On a phone, signing in to the Tuned account means leaving for the browser, and Android 15 cuts a backgrounded app's
 * network seconds later. The app kept asking anyway, so the sign-in or the restore after it failed with "Couldn't reach
 * your backup" (Melvin, 2026-12-22). Nothing may be asked until Tuned is back on screen.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AccountSignInTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val onScreen = MutableStateFlow(false)
    private val asked = CopyOnWriteArrayList<String>()
    private val tokenAsked = CompletableDeferred<Unit>()

    @Volatile private var approved = false
    private val server =
        MockWebServer().apply {
            dispatcher =
                object : Dispatcher() {
                    override fun dispatch(request: RecordedRequest): MockResponse {
                        val path = request.url.encodedPath
                        asked += path
                        val body =
                            when {
                                path == "/api/tv/code" -> {
                                    """{"status":"ok","code":"K7QF29MD","secret":"s","seconds":600}"""
                                }

                                path == "/api/tv/take" && approved -> {
                                    // The answer arrives just as the person goes back to the browser.
                                    onScreen.value = false
                                    """{"status":"ok","link":"one-time-code"}"""
                                }

                                path == "/api/auth/token" -> {
                                    tokenAsked.complete(Unit)
                                    """{"status":"expired"}"""
                                }

                                else -> {
                                    """{"status":"waiting"}"""
                                }
                            }
                        return MockResponse.Builder().body(body).build()
                    }
                }
            start()
        }
    private val base = server.url("/").toString().trimEnd('/')
    private val scope = CoroutineScope(Dispatchers.Default)
    private val signIn =
        AccountSignIn(
            scope,
            TvRelay(OkHttpClient(), base),
            TunedAccount(context, OkHttpClient()) { base },
            onScreen = { onScreen.first { it } },
        ) {}

    @After
    fun stop() {
        scope.cancel()
        server.close()
    }

    @Test
    fun nothingIsAskedWhileTunedIsOffScreen() = runBlocking {
        signIn.start()
        withTimeout(TIMEOUT_MS) { signIn.state.first { it is AccountSignIn.State.Code } }
        delay(LONGER_THAN_A_POLL_MS)
        assertFalse("/api/tv/take" in asked)

        approved = true
        onScreen.value = true
        withTimeout(TIMEOUT_MS) { while ("/api/tv/take" !in asked) delay(STEP_MS) }
        delay(LONGER_THAN_A_POLL_MS)
        assertFalse(tokenAsked.isCompleted)

        onScreen.value = true
        withTimeout(TIMEOUT_MS) { tokenAsked.await() }
        assertEquals(1, asked.count { it == "/api/tv/take" })
    }

    private companion object {
        const val TIMEOUT_MS = 10_000L
        const val LONGER_THAN_A_POLL_MS = 2_500L
        const val STEP_MS = 20L
    }
}
