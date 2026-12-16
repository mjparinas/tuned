package com.tunedplayer.app.player

import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import com.tunedplayer.app.data.TuneRepository
import com.tunedplayer.app.diagnostics.launchSafely
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay

/**
 * Auto-tune in the player: the queue holds the ranked channels for an event, and this tries them in order like a
 * radio's scan. A channel that errors, or shows no picture within [timeoutMs], is noted as dead and the player moves
 * on; the first one that draws a picture (at least [minHeight] tall, if set) is noted as good and stays on.
 *
 * Only one channel is ever open: moving on releases the current stream before the next one starts, and nothing is
 * fetched ahead, so a provider's connection limit is respected.
 */
internal class AutoTune(
    private val scope: CoroutineScope,
    private val tune: TuneRepository,
    private val timeoutMs: Long,
    private val minHeight: Int,
    /** Shows "trying 3 of 40" for a 1-based position, or hides the note for null. */
    private val onStatus: (Int?) -> Unit,
    /** Every channel failed. */
    private val onGiveUp: () -> Unit,
    /** A channel failed to play (to hide it if the internet and the service were fine). */
    private val onDead: (Long) -> Unit = {},
    /** First picture landed (or a soft fallback was accepted): offer save-for-next-time. */
    private val onFound: () -> Unit = {},
) : Player.Listener {
    lateinit var player: Player
    private var probe: Job? = null

    /** True from when a channel starts until it shows a picture. */
    var searching = false
        private set

    /** The first channel that played but below [minHeight], to fall back to if nothing sharper works. */
    private var fallback = -1
    private var settleOnNext = false

    fun begin() = probeCurrent()

    override fun onMediaItemTransition(
        mediaItem: MediaItem?,
        reason: Int,
    ) = probeCurrent()

    override fun onRenderedFirstFrame() = onChannelPlaying()

    /** Some TVs play without a first-frame callback; treat real playback as on air (same as Loading…). */
    override fun onIsPlayingChanged(isPlaying: Boolean) {
        if (isPlaying) onChannelPlaying()
    }

    override fun onVideoSizeChanged(videoSize: VideoSize) {
        if (videoSize.height > 0) onChannelPlaying()
    }

    private fun onChannelPlaying() {
        if (!searching) return
        when (tuneOnPicture(minHeight, player.videoSize.height)) {
            TunePicture.WAIT -> return
            TunePicture.NEXT -> skipShort()
            TunePicture.SETTLE -> accept()
        }
    }

    private fun skipShort() {
        val id = currentId() ?: return
        probe?.cancel()
        scope.launchSafely("AutoTune") { tune.played(id, player.videoSize.height) }
        if (fallback < 0) fallback = player.currentMediaItemIndex
        next()
    }

    private fun accept() {
        val id = currentId() ?: return
        probe?.cancel()
        scope.launchSafely("AutoTune") { tune.played(id, player.videoSize.height) }
        settle()
    }

    /** The current channel failed for good (while searching, or once its own retries ran out): try the next. */
    fun failCurrent() {
        val id = currentId() ?: return
        probe?.cancel()
        scope.launchSafely("AutoTune") { tune.failed(id) }
        onDead(id)
        next()
    }

    private fun probeCurrent() {
        probe?.cancel()
        if (settleOnNext) {
            settleOnNext = false
            settle()
            return
        }
        val id = currentId() ?: return
        searching = true
        onStatus(player.currentMediaItemIndex + 1)
        probe =
            scope.launchSafely("AutoTune") {
                delay(timeoutMs)
                if (!searching || currentId() != id) return@launchSafely
                if (!player.isPlaying) {
                    failCurrent()
                    return@launchSafely
                }
                // Playing, but the size never arrived: stay, rather than skipping a channel the TV wouldn't measure.
                if (tuneOnPicture(minHeight, player.videoSize.height) == TunePicture.NEXT) skipShort() else accept()
            }
    }

    private fun next() {
        when {
            player.hasNextMediaItem() -> {
                player.seekToNextMediaItem()
            }

            fallback >= 0 -> {
                settleOnNext = true
                player.seekToDefaultPosition(fallback)
            }

            else -> {
                settle(found = false)
                player.stop()
                onGiveUp()
                return
            }
        }
        player.prepare()
        player.play()
    }

    private fun settle(found: Boolean = true) {
        searching = false
        onStatus(null)
        if (found) onFound()
    }

    private fun currentId(): Long? = player.currentMediaItem?.mediaId?.toLongOrNull()

    fun release() {
        probe?.cancel()
    }
}

/** Whether a playing channel is tall enough, still unknown, or too short to keep. */
internal enum class TunePicture { WAIT, NEXT, SETTLE }

/**
 * [height] 0 means the size has not arrived yet. With a minimum set, that is not "tall enough": settling then
 * would keep an SD picture. Any (`minHeight` 0) settles at once.
 */
internal fun tuneOnPicture(
    minHeight: Int,
    height: Int,
): TunePicture = when {
    minHeight > 0 && height <= 0 -> TunePicture.WAIT
    minHeight > 0 && height < minHeight -> TunePicture.NEXT
    else -> TunePicture.SETTLE
}
