package com.tunedplayer.app.player

import android.content.Intent
import com.tunedplayer.app.AppContainer
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.PlayGate
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.lockedNow
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.first

/** What a player intent asks to play, so a second tap on the same thing doesn't restart it. */
internal data class PlayRequest(
    val id: Long,
    val tune: String?,
    val recording: Long,
    val from: Long,
) {
    companion object {
        fun of(intent: Intent?): PlayRequest = PlayRequest(
            id = intent?.getLongExtra(PlayerActivity.EXTRA_ID, 0) ?: 0,
            tune = intent?.getStringExtra(PlayerActivity.EXTRA_TUNE),
            recording = intent?.getLongExtra(PlayerActivity.EXTRA_RECORDING, 0) ?: 0,
            from = intent?.getLongExtra(PlayerActivity.EXTRA_FROM, 0) ?: 0,
        )
    }
}

/** Settings and resolved target for [PlayerActivity.onCreate], fetched in parallel off the main thread. */
internal data class PlayLaunch(
    val settings: AppSettings,
    val tune: String?,
    val item: ItemEntity?,
    val allowed: Boolean,
    val hasSiblings: Boolean,
    /** What to say when [allowed] is false: a locked channel says so, since the PIN in the app opens it. */
    val refusal: Int = R.string.player_not_allowed,
)

/**
 * Loads settings and the requested item in parallel so playback doesn't wait sequentially on DataStore then Room.
 * Out here so [PlayerActivity] stays under detekt's LargeClass limit.
 */
internal suspend fun resolvePlayLaunch(
    container: AppContainer,
    intent: Intent,
): PlayLaunch {
    val req = PlayRequest.of(intent)
    val (settings, channel) =
        coroutineScope {
            val s = async { container.settings.settings.first() }
            val c = async { if (req.tune == null && req.id != 0L) container.db.items().get(req.id) else null }
            s.await() to c.await()
        }
    if (req.tune != null) return PlayLaunch(settings, req.tune, item = null, allowed = true, hasSiblings = false)
    val item =
        when {
            req.recording != 0L -> {
                container.recordings.get(req.recording)?.let(container.recordings::item)
            }

            channel != null && req.from > 0 -> {
                val title = intent.getStringExtra(PlayerActivity.EXTRA_TITLE).orEmpty()
                CatchUpLinks.item(container, channel, title, req.from, intent.getLongExtra(PlayerActivity.EXTRA_UNTIL, 0))
            }

            else -> {
                channel
            }
        }
    val allowed = channel == null || req.recording != 0L || settings.mayPlay(channel)
    val hasSiblings =
        item != null && item.id != CatchUpLinks.ID && req.recording == 0L && ContentKind.fromCode(item.kind) != ContentKind.MOVIE
    val locked = channel != null && req.recording == 0L && settings.lockedNow(channel.id, channel.groupName, channel.isLive())
    val refusal = if (locked && !settings.kidsProfile) R.string.player_channel_locked else R.string.player_not_allowed
    return PlayLaunch(settings, tune = null, item = item, allowed = allowed, hasSiblings = hasSiblings, refusal = refusal)
}

/**
 * Whether this profile may play [item]: the tile, the widget, TV home cards and other apps' play intents skip the
 * lists' filters, so the player checks again. Out here so [PlayerActivity] stays under detekt's size limit.
 */
internal fun AppSettings.mayPlay(item: ItemEntity): Boolean = PlayGate.allowed(
    item.adult,
    item.groupName,
    item.name,
    live = item.kind == ContentKind.LIVE.code,
    showAdult = showAdult,
    kidsProfile = kidsProfile,
    locked = lockedNow(item.id, item.groupName, item.isLive()),
)

private fun ItemEntity.isLive(): Boolean = kind == ContentKind.LIVE.code
