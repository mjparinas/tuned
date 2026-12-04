package com.tunedplayer.app.player

import android.view.View
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.annotation.OptIn
import androidx.core.view.isVisible
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import com.tunedplayer.app.AppContainer
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.theme.playerAccent
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive

/** The contextual actions share one position check while the controls are up. */
@OptIn(UnstableApi::class)
internal class PlaybackExtras(
    private val activity: ComponentActivity,
    private val container: AppContainer,
    private val playerView: PlayerView,
    private val queue: () -> List<ItemEntity>,
    private val settings: () -> AppSettings,
    private val casting: () -> Boolean,
    timeshiftBehind: () -> Boolean,
    goLive: () -> Unit,
) {
    val title = PlayerTitle(activity, container, settings, ::focusColour)
    private lateinit var sleep: PlayerSleepTimer
    private val next = NextEpisode(activity, { playerView.player }, ::hasNextEpisode, ::focusColour, casting)
    private val jump = JumpToLive(activity, { !casting() && timeshiftBehind() }, goLive, ::focusColour)
    private var controls = false
    private var labelledNext = false
    private var refresh: Job? = null

    val listener =
        object : Player.Listener {
            override fun onEvents(
                player: Player,
                events: Player.Events,
            ) {
                if (events.containsAny(Player.EVENT_PLAY_WHEN_READY_CHANGED, Player.EVENT_PLAYBACK_STATE_CHANGED)) update()
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_ENDED) sleep.onItemEnded()
            }

            override fun onPlayWhenReadyChanged(
                playWhenReady: Boolean,
                reason: Int,
            ) {
                if (!playWhenReady && reason == Player.PLAY_WHEN_READY_CHANGE_REASON_END_OF_MEDIA_ITEM) sleep.onItemEnded()
            }

            override fun onMediaItemTransition(
                mediaItem: MediaItem?,
                reason: Int,
            ) {
                if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO) sleep.onItemEnded()
            }
        }

    fun attach(
        root: FrameLayout,
        addButton: (View) -> Unit,
        say: (String) -> Unit,
    ) {
        sleep = PlayerSleepTimer(activity, container, ::activeItem, settings, casting, ::focusColour, say)
        addButton(sleep.button)
        title.attach(root)
        sleep.attach(root)
        root.placePlaybackAction(next.button)
        root.placePlaybackAction(jump.button)
    }

    fun onControls(visibility: Int) {
        controls = visibility == View.VISIBLE
        sleep.onControls(visibility)
        refresh?.cancel()
        update()
        if (controls) {
            refresh =
                activity.lifecycleScope.launchSafely("PlaybackExtras") {
                    while (isActive) {
                        delay(250)
                        update()
                    }
                }
        }
    }

    fun localActions(player: ExoPlayer): ViewPlayer.LocalActions {
        sleep.attachPlayer(player)
        return LocalPlaybackActions(
            activity,
            activity.lifecycleScope,
            container.appScope,
            player,
            show = { currentEpisode()?.showKey?.let { "${settings().profileId}|$it" } },
            settings = settings,
            casting = casting,
        )
    }

    private fun activeItem(): ItemEntity? = playerView.player?.let(::currentItem) ?: queue().firstOrNull()

    private fun currentEpisode(): ItemEntity? = playerView.player?.let { shown ->
        currentItem(shown)?.takeIf { it.kind == ContentKind.SERIES.code }
    }

    private fun currentItem(shown: Player): ItemEntity? {
        val id = shown.currentMediaItem?.mediaId?.toLongOrNull() ?: return null
        return queue().firstOrNull { it.id == id }
    }

    private fun hasNextEpisode(): Boolean {
        val shown = playerView.player ?: return false
        val episode = currentEpisode() ?: return false
        val next = queue().getOrNull(shown.nextMediaItemIndex) ?: return false
        return next.kind == ContentKind.SERIES.code && next.showKey == episode.showKey
    }

    private fun update() {
        val shown = playerView.player
        val paused = shown?.playWhenReady == false && shown.playbackState == Player.STATE_READY
        title.paused(paused, controls)
        next.update(controls)
        if (labelledNext != next.button.isVisible) {
            labelledNext = next.button.isVisible
            val standard = playerView.findViewById<View>(androidx.media3.ui.R.id.exo_next)
            val moveFocus = labelledNext && standard?.hasFocus() == true
            // Keep the space for Next so play/pause doesn't move while someone is using it.
            if (labelledNext) standard?.visibility = View.INVISIBLE else playerView.setShowNextButton(queue().size > 1)
            if (moveFocus) next.button.requestFocus()
        }
        jump.update(controls)
    }

    private fun focusColour() = settings().let { playerAccent(activity, it.accent, it.dynamicColour) }
}
