package com.tunedplayer.app.data

import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import org.junit.Test
import kotlin.test.assertEquals

class PlexChannelsTest {
    @Test
    fun subchannelNumbersKeepTheWholeNumber() {
        MockWebServer().use { server ->
            server.start()
            server.enqueue(
                MockResponse
                    .Builder()
                    .body(
                        """
                        {"MediaContainer":{"Metadata":[
                          {"ratingKey":"1","title":"Two","channelNum":2.1},
                          {"ratingKey":"2","title":"Twelve","channelNum":"12.1"},
                          {"ratingKey":"3","title":"Five","channelNum":5},
                          {"ratingKey":"4","title":"Plain"}
                        ]}}
                        """.trimIndent(),
                    ).build(),
            )
            val root = server.url("/").toString().trimEnd('/')
            val channels = PlexServer(OkHttpClient(), root, "token").channels()
            assertEquals(listOf(2, 12, 5, 4), channels.map { it.number })
        }
    }
}
