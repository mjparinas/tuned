package com.tunedplayer.app.player

import android.content.Context
import android.content.Intent
import com.tunedplayer.app.AppContainer
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.PlayGate
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.Vpn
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
    /** Rebuilds the player intent so the mini player's Watch button can bring the same stream full screen. */
    fun intent(context: Context): Intent {
        val built =
            when {
                !tune.isNullOrBlank() -> PlayerActivity.tuneIntent(context, tune)
                recording != 0L -> Intent(context, PlayerActivity::class.java).putExtra(PlayerActivity.EXTRA_RECORDING, recording)
                else -> PlayerActivity.intent(context, id)
            }
        if (from != 0L) built.putExtra(PlayerActivity.EXTRA_FROM, from)
        return built
    }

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
    /** Require-VPN is on and no system VPN is up; the player shows Open VPN settings instead of a toast. */
    val needsVpn: Boolean = false,
)

/**
 * Loads settings and the requested item in parallel so playback doesn't wait sequentially on DataStore then Room.
 * Out here so [PlayerActivity] stays under detekt's LargeClass limit.
 */
internal suspend fun resolvePlayLaunch(
    container: AppContainer,
    context: Context,
    intent: Intent,
): PlayLaunch {
    val req = PlayRequest.of(intent)
    val (settings, channel) =
        coroutineScope {
            val s = async { container.settings.settings.first() }
            val c =
                async {
                    if (req.tune == null && req.id != 0L) {
                        container.db.items().get(req.id) ?: container.db
                            .deferred()
                            .byId(req.id)
                            ?.toItem()
                    } else {
                        null
                    }
                }
            s.await() to c.await()
        }
    val vpnUp = Vpn.active(context)
    if (req.tune != null) return tuneLaunch(settings, req.tune, vpnUp)
    val item = resolvePlayItem(container, intent, req, channel)
    return itemLaunch(container, settings, req, channel, item, vpnUp)
}

private fun tuneLaunch(
    settings: AppSettings,
    tune: String,
    vpnUp: Boolean,
): PlayLaunch {
    val needsVpn = Vpn.blocksStream(settings.requireVpn, vpnUp)
    return PlayLaunch(
        settings,
        tune,
        item = null,
        allowed = !needsVpn,
        hasSiblings = false,
        refusal = if (needsVpn) R.string.vpn_required_title else R.string.player_not_allowed,
        needsVpn = needsVpn,
    )
}

private suspend fun resolvePlayItem(
    container: AppContainer,
    intent: Intent,
    req: PlayRequest,
    channel: ItemEntity?,
): ItemEntity? = when {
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

private suspend fun itemLaunch(
    container: AppContainer,
    settings: AppSettings,
    req: PlayRequest,
    channel: ItemEntity?,
    item: ItemEntity?,
    vpnUp: Boolean,
): PlayLaunch {
    val fromDevice =
        req.recording != 0L ||
            (item != null && item.id != CatchUpLinks.ID && container.offline.files(listOf(item.id)).isNotEmpty())
    val needsVpn = Vpn.blocksStream(settings.requireVpn, vpnUp, fromDevice)
    val profileOk = channel == null || req.recording != 0L || settings.mayPlay(channel)
    val hasSiblings =
        item != null && item.id != CatchUpLinks.ID && req.recording == 0L && ContentKind.fromCode(item.kind) != ContentKind.MOVIE
    val locked = channel != null && req.recording == 0L && settings.lockedNow(channel.id, channel.groupName, channel.isLive())
    return PlayLaunch(
        settings,
        tune = null,
        item = item,
        allowed = profileOk && !needsVpn,
        hasSiblings = hasSiblings,
        refusal = playRefusal(needsVpn, locked, settings.kidsProfile),
        needsVpn = needsVpn,
    )
}

private fun playRefusal(
    needsVpn: Boolean,
    locked: Boolean,
    kidsProfile: Boolean,
): Int = when {
    needsVpn -> R.string.vpn_required_title
    locked && !kidsProfile -> R.string.player_channel_locked
    else -> R.string.player_not_allowed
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
