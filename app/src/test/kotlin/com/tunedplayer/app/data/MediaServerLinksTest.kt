package com.tunedplayer.app.data

import com.tunedplayer.app.core.MediaServer
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Test
import java.io.IOException
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotSame
import kotlin.test.assertSame

class MediaServerLinksTest {
    private val login = Credentials("https://server.example", "one", "first", MediaServer.Product.Emby.marker)

    @Test
    fun sameHostDoesNotShareSessionsBetweenLogins() {
        val links = MediaServerLinks(OkHttpClient()) { login }
        val first = links.emby(login)
        assertSame(first, links.emby(login))
        assertNotSame(first, links.emby(login.copy(username = "two")))
        val other = links.emby(login)
        assertNotSame(other, links.emby(login.copy(password = "changed")))
        val plex = login.copy(username = "", playlistUrl = MediaServer.Product.Plex.marker)
        assertNotSame(links.plex(plex), links.plex(plex.copy(password = "second")))
    }

    @Test
    fun persistentUnauthorizedStopsAfterOneNewLogin() {
        var requests = 0
        val http =
            OkHttpClient
                .Builder()
                .addInterceptor { chain ->
                    check(++requests <= 4)
                    val request = chain.request()
                    val auth = request.method == "POST"
                    Response
                        .Builder()
                        .request(request)
                        .protocol(Protocol.HTTP_1_1)
                        .message("test")
                        .code(if (auth) 200 else 401)
                        .body((if (auth) """{"AccessToken":"access","User":{"Id":"1"}}""" else "").toResponseBody())
                        .build()
                }.build()
        val server = MediaServerLinks(http) { login }.emby(login)
        assertFailsWith<IOException> { server.channels() }
        assertEquals(4, requests)
    }
}
