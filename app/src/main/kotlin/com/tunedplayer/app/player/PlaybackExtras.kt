package com.tunedplayer.app.player

import android.view.KeyEvent
import android.view.View
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.annotation.OptIn
import androidx.core.view.isVisible
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import com.tunedplayer.app.AppContainer
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Titles
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.theme.playerAccent
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive

private const val TICK_MS = 250L
private const val SLOW_TICK_MS = 1_000L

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
    private var exo: ExoPlayer? = null
    private val next =
        NextEpisode(
            activity,
            { playerView.player },
            ::hasNextEpisode,
            ::focusColour,
            casting,
            goesOn = { settings().autoPlayNext && exo?.pauseAtEndOfMediaItems == false },
            stopAtEnd = {
                exo?.pauseAtEndOfMediaItems = true
                cancelledNext = true
            },
        )

    /** A stream that won't play, said in the player with Try again and Back; see [PlayerFailure]. */
    val failure = PlayerFailure(activity, { playerView.player }, ::focusColour)

    private val parseRetry = ParseRetry()

    /** The last unreadable body was a provider page or an empty answer, not a format the device lacks. */
    fun refusedBody(): Boolean = PlayerSources.lastStream.refused()

    /**
     * Tries an unreadable stream again when the bytes were a page, an empty answer, or an HLS playlist.
     * Returns true when another attempt is under way, so the error stays off the picture until that ends.
     */
    fun retryUnreadable(
        error: PlaybackException,
        player: ExoPlayer,
        showBusy: (String) -> Unit,
        busyText: (Int, Int) -> String,
    ): Boolean {
        if (error.errorCode != PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED) return false
        val seen = PlayerSources.lastStream
        AppLog.w("Player", "Unreadable stream body: ${seen.describe()}")
        parseRetry.onItem(player.currentMediaItem?.mediaId)
        PlayerSources.forgetRedirects()
        if (!settings().autoReconnect) return false
        if (parseRetry.takeHls(error.errorCode, seen.kind)) {
            AppLog.i("Player") { "Stream body was a playlist; opening it as HLS" }
            showBusy(busyText(1, ParseRetry.MAX))
            val items =
                (0 until player.mediaItemCount).map { i ->
                    val item = player.getMediaItemAt(i)
                    if (i == player.currentMediaItemIndex) {
                        item.buildUpon().setMimeType(MimeTypes.APPLICATION_M3U8).build()
                    } else {
                        item
                    }
                }
            player.setMediaItems(items, player.currentMediaItemIndex, player.currentPosition)
            player.prepare()
            player.playWhenReady = true
            return true
        }
        if (!parseRetry.takeRetry(error.errorCode, seen.kind)) return false
        showBusy(busyText(parseRetry.attempts, ParseRetry.MAX))
        val wait = parseRetry.delayMs()
        activity.lifecycleScope.launchSafely("Player") {
            delay(wait)
            if (player.playerError != null) {
                player.prepare()
                player.playWhenReady = true
            }
        }
        return true
    }

    /** Cancel was pressed on the countdown: the player waits at the end of this one episode only. */
    private var cancelledNext = false

    /** The episode "Up next" is named for. */
    private var namedFor: Long? = null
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
                if (events.containsAny(Player.EVENT_IS_PLAYING_CHANGED, Player.EVENT_MEDIA_ITEM_TRANSITION)) tick()
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_ENDED) sleep.onItemEnded()
                if (playbackState == Player.STATE_READY) parseRetry.ready()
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
                // Cancel held back one episode; the next one goes on as Settings say.
                if (cancelledNext) {
                    cancelledNext = false
                    if (::sleep.isInitialized) sleep.syncPauseAtEnd()
                }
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
        root.placePlaybackAction(next.countdown.view)
        root.placePlaybackAction(jump.button)
        failure.attach(root)
    }

    /** The remote, before the player's own keys: the failure message and the countdown take left, right and OK. */
    fun onKey(event: KeyEvent): Boolean = failure.onKey(event) || next.countdown.onKey(event)

    fun onControls(visibility: Int) {
        controls = visibility == View.VISIBLE
        sleep.onControls(visibility)
        update()
        tick()
    }

    /**
     * Checks the position while the controls are up, and while an episode plays so its end can count down with the
     * controls hidden: four times a second near the end, once a second before that.
     */
    private fun tick() {
        val shown = playerView.player
        val want = controls || (shown?.isPlaying == true && currentEpisode() != null)
        if (want == (refresh?.isActive == true)) return
        refresh?.cancel()
        refresh =
            if (!want) {
                null
            } else {
                activity.lifecycleScope.launchSafely("PlaybackExtras") {
                    while (isActive) {
                        val near = playerView.player?.nearEpisodeEnd() == true
                        delay(if (controls || near) TICK_MS else SLOW_TICK_MS)
                        update()
                    }
                }
            }
    }

    fun localActions(player: ExoPlayer): ViewPlayer.LocalActions {
        exo = player
        sleep.attachPlayer(player)
        return LocalPlaybackActions(
            activity,
            activity.lifecycleScope,
            container.appScope,
            player,
            show = {
                playerView.player?.let(::currentItem)?.let { playbackTrackMemoryKey(it, settings().profileId) }
            },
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
        if (shown?.nearEpisodeEnd() == true) nameUpNext(shown)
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

    /** The next episode's real name for the countdown's "Up next", from TMDB's cache first. */
    private fun nameUpNext(shown: Player) {
        val upcoming = queue().getOrNull(shown.nextMediaItemIndex)?.takeIf { it.kind == ContentKind.SERIES.code } ?: return
        if (upcoming.id == namedFor) return
        namedFor = upcoming.id
        val show = upcoming.showName
        val season = upcoming.season
        val episode = upcoming.episode
        val numbered =
            if (show != null && season != null && episode != null) {
                activity.getString(R.string.continue_episode, Titles.display(show), season, episode)
            } else {
                Titles.display(upcoming.name)
            }
        next.countdown.name(numbered)
        if (show == null || season == null || episode == null) return
        activity.lifecycleScope.launchSafely("PlaybackExtras") {
            val info = container.metadata.cachedEpisode(show, season, episode) ?: container.metadata.episode(show, season, episode)
            val name = info?.name
            if (name != null && namedFor == upcoming.id) next.countdown.name(name)
        }
    }

    private fun focusColour() = settings().let { playerAccent(activity, it.accent, it.dynamicColour) }
}
