package com.tunedplayer.app.player

import androidx.annotation.OptIn
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Trakt
import com.tunedplayer.app.data.db.ItemEntity
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import org.junit.Test
import java.lang.reflect.Proxy
import kotlin.test.assertEquals

/** What Trakt hears when the person moves on to the next episode before this one ends. */
@OptIn(UnstableApi::class)
@kotlin.OptIn(ExperimentalCoroutinesApi::class)
class TraktScrobblerTest {
    private val sent = mutableListOf<Pair<String, Double>>()
    private var position = 0L
    private var index = 0
    private val length = 2_400_000L // 40 minutes

    private val player =
        Proxy.newProxyInstance(Player::class.java.classLoader, arrayOf(Player::class.java)) { _, method, _ ->
            when (method.name) {
                "getPlayWhenReady" -> true
                "getPlaybackState" -> Player.STATE_READY
                "getCurrentPosition" -> position
                "getDuration" -> length
                else -> defaultFor(method.returnType)
            }
        } as Player

    private val episodes = listOf(episode(1, 1), episode(2, 2))

    private val scrobbler =
        TraktScrobbler(
            signedIn = { true },
            scrobble = { action, _: Trakt.Target, progress -> sent += action to progress },
            scope = TestScope(UnconfinedTestDispatcher()),
            current = { episodes[index] },
        )

    @Test
    fun `gapless autoplay starts the new episode without another ready event`() {
        scrobbler.attach(player)
        scrobbler.onPlaybackStateChanged(Player.STATE_READY)
        index = 1
        scrobbler.onMediaItemTransition(null, Player.MEDIA_ITEM_TRANSITION_REASON_AUTO)
        assertEquals(listOf("start" to 0.0, "stop" to 100.0, "start" to 0.0), sent)
    }

    @Test
    fun `refill and repeated TV status updates do not create extra scrobbles`() {
        var holding = false
        scrobbler.attach(player) { holding }
        scrobbler.onPlaybackStateChanged(Player.STATE_READY)
        position = length / 4
        holding = true
        scrobbler.onPlayWhenReadyChanged(false, Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST)
        holding = false
        scrobbler.onPlayWhenReadyChanged(true, Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST)
        repeat(2) { scrobbler.onPlayWhenReadyChanged(false, Player.PLAY_WHEN_READY_CHANGE_REASON_REMOTE) }
        repeat(2) { scrobbler.onPlayWhenReadyChanged(true, Player.PLAY_WHEN_READY_CHANGE_REASON_REMOTE) }
        assertEquals(listOf("start" to 0.0, "pause" to 25.0, "start" to 25.0), sent)
    }

    @Test
    fun `next episode near the end tells Trakt how far the last one got`() {
        scrobbler.attach(player)
        scrobbler.onPlaybackStateChanged(Player.STATE_READY)
        // Watched to the credits, then Next: the player is on episode 2 before it says it moved.
        position = 2_280_000L // 95%
        scrobbler.onPositionDiscontinuity(at(0, 2_280_000L), at(1, 0L), Player.DISCONTINUITY_REASON_SEEK)
        index = 1
        position = 0L
        scrobbler.onMediaItemTransition(null, Player.MEDIA_ITEM_TRANSITION_REASON_SEEK)

        assertEquals("stop" to 95.0, sent.last())
    }

    @Test
    fun `a pause in the credits is a stop, so Trakt counts it watched rather than turning it down`() {
        scrobbler.attach(player)
        scrobbler.onPlaybackStateChanged(Player.STATE_READY)
        position = 600_000L // 25%
        scrobbler.onPlayWhenReadyChanged(false, Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST)
        position = 2_227_200L // 92.8%
        scrobbler.onPlayWhenReadyChanged(false, Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST)
        // Closing while still paused: the play was already counted, so nothing more goes out.
        scrobbler.release()

        assertEquals(listOf("start" to 0.0, "pause" to 25.0, "stop" to 92.8), sent)
    }

    private fun at(
        item: Int,
        positionMs: Long,
    ) = Player.PositionInfo(null, item, null, null, item, positionMs, positionMs, -1, -1)

    private fun episode(
        id: Long,
        number: Int,
    ) = ItemEntity(
        id = id,
        kind = ContentKind.SERIES.code,
        name = "Show S01E0$number",
        searchName = "show",
        groupName = "Shows",
        region = null,
        adult = false,
        logo = null,
        url = "http://h/series/u/p/$id.mkv",
        tvgId = null,
        showKey = "show",
        showName = "Show",
        season = 1,
        episode = number,
        sortOrder = number,
    )

    private fun defaultFor(type: Class<*>): Any? = when (type) {
        java.lang.Boolean.TYPE -> false
        Integer.TYPE -> 0
        java.lang.Long.TYPE -> 0L
        java.lang.Float.TYPE -> 0f
        java.lang.Double.TYPE -> 0.0
        else -> null
    }
}
