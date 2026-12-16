package com.tunedplayer.app.player

import android.view.KeyEvent
import androidx.activity.ComponentActivity
import androidx.annotation.OptIn
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import com.tunedplayer.app.R
import com.tunedplayer.app.core.RemoteKeys
import com.tunedplayer.app.core.RemotePressDetector
import com.tunedplayer.app.core.RemoteRemap
import com.tunedplayer.app.core.RemoteRemap.LiveAction
import com.tunedplayer.app.core.RemoteRemap.PressKind
import com.tunedplayer.app.core.RemoteRemap.Shortcut
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.RemoteShortcutKeys
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay

/**
 * Settings › Remote remaps for the player: live D-pad gestures and double-press Play/Pause. Kept out of
 * [PlayerTools] / [PlayerActivity] so those stay under detekt's size limits.
 */
@OptIn(UnstableApi::class)
class PlayerRemote(
    private val activity: ComponentActivity,
    private val playerView: PlayerView,
    private val hooks: Hooks,
) {
    /** Live navigation and stream actions used by remapped keys. */
    class Live(
        val dial: ChannelDial,
        val queue: () -> List<ItemEntity>,
        val nextRecent: suspend (Long) -> ItemEntity?,
        val jump: suspend (ItemEntity) -> Unit,
        val currentId: () -> Long?,
        val refreshStream: () -> Unit,
    )

    class Hooks(
        val remap: () -> RemoteRemap,
        val isLive: () -> Boolean,
        val say: (String) -> Unit,
        val live: Live,
        val performDefault: (RemoteKeys.Action) -> Unit,
        val toggleGuide: () -> Unit,
    )

    private val detector = RemotePressDetector()
    private var pending: Job? = null

    fun onKey(event: KeyEvent): Boolean {
        val remap = hooks.remap()
        if (RemoteRemap.isPlayPause(event.keyCode)) return playPause(event, remap.doublePlayPause)
        if (!hooks.isLive() || playerView.isControllerFullyVisible) return false
        return liveDpad(event, remap)
    }

    fun release() {
        pending?.cancel()
        detector.cancel()
    }

    private fun playPause(
        event: KeyEvent,
        target: Shortcut,
    ): Boolean {
        if (target == Shortcut.DEFAULT) return false
        if (event.action != KeyEvent.ACTION_DOWN || event.repeatCount != 0) return true
        val key = event.keyCode
        pending?.cancel()
        val kind =
            detector.onDown(event.keyCode, event.repeatCount, mayDouble = true)
                ?: return waitForDouble(event.keyCode) {
                    playerView.player?.let { p ->
                        when (key) {
                            KeyEvent.KEYCODE_MEDIA_PLAY -> p.play()
                            KeyEvent.KEYCODE_MEDIA_PAUSE -> p.pause()
                            else -> if (p.playWhenReady) p.pause() else p.play()
                        }
                    }
                }
        if (kind == PressKind.DOUBLE) RemoteShortcutKeys.openFromActivity(activity, target)
        return true
    }

    private fun liveDpad(
        event: KeyEvent,
        remap: RemoteRemap,
    ): Boolean {
        val key = event.keyCode
        val mayDouble = RemoteRemap.delaysPress(remap, key)
        val mayLong = RemoteRemap.delaysLong(remap, key)
        val slotPress = RemoteRemap.liveSlot(key, PressKind.PRESS) ?: return false
        if (!mayDouble && !mayLong && remap.action(slotPress) == LiveAction.DEFAULT) return false
        val kind = gesture(event, mayDouble, mayLong)
        if (kind == null) {
            val waitAfter = if (mayLong) KeyEvent.ACTION_UP else KeyEvent.ACTION_DOWN
            if (detector.waiting && event.action == waitAfter && event.repeatCount == 0) {
                waitForDouble(key) { if (!playerView.isControllerFullyVisible) runSlot(slotPress, remap) }
            }
            return true
        }
        runSlot(RemoteRemap.liveSlot(key, kind), remap)
        return true
    }

    private fun gesture(
        event: KeyEvent,
        mayDouble: Boolean,
        mayLong: Boolean,
    ): PressKind? {
        if (event.action == KeyEvent.ACTION_UP) return detector.onUp(event.keyCode)
        if (event.action != KeyEvent.ACTION_DOWN || (event.repeatCount != 0 && !mayLong)) return null
        pending?.cancel()
        return detector.onDown(event.keyCode, event.repeatCount, mayDouble, mayLong)
    }

    private fun waitForDouble(
        key: Int,
        onSingle: () -> Unit,
    ): Boolean {
        pending =
            activity.lifecycleScope.launchSafely("PlayerRemote") {
                delay(RemoteRemap.DOUBLE_MS)
                if (detector.confirmPress(key)) onSingle()
            }
        return true
    }

    private fun runSlot(
        slot: RemoteRemap.LiveSlot?,
        remap: RemoteRemap,
    ) {
        if (slot == null) return
        val mapped = remap.action(slot)
        if (mapped != LiveAction.DEFAULT) {
            runAction(mapped)
            return
        }
        val key =
            when (slot) {
                RemoteRemap.LiveSlot.UP -> RemoteKeys.DPAD_UP
                RemoteRemap.LiveSlot.DOWN -> RemoteKeys.DPAD_DOWN
                RemoteRemap.LiveSlot.LEFT -> RemoteKeys.DPAD_LEFT
                RemoteRemap.LiveSlot.RIGHT -> RemoteKeys.DPAD_RIGHT
                else -> return
            }
        val action = RemoteKeys.action(key, live = true, controlsShown = playerView.isControllerFullyVisible)
        if (action != RemoteKeys.Action.NONE) hooks.performDefault(action)
    }

    private fun runAction(action: LiveAction) {
        val live = hooks.live
        when (action) {
            LiveAction.DEFAULT -> {}

            LiveAction.NEXT_CHANNEL -> {
                playerView.player?.seekToNextMediaItem()
            }

            LiveAction.PREVIOUS_CHANNEL -> {
                playerView.player?.seekToPreviousMediaItem()
            }

            LiveAction.GUIDE -> {
                if (live.queue().size > 1) hooks.toggleGuide()
            }

            LiveAction.RECENT -> {
                openRecent()
            }

            LiveAction.LAST_CHANNEL -> {
                live.dial.flipBack()
            }

            LiveAction.INFO -> {
                playerView.showController()
            }

            LiveAction.REFRESH -> {
                hooks.say(activity.getString(R.string.remote_player_refreshed))
                live.refreshStream()
            }

            LiveAction.NONE -> {}
        }
    }

    private fun openRecent() {
        val current = hooks.live.currentId() ?: return
        activity.lifecycleScope.launchSafely("PlayerRemote") {
            val next = hooks.live.nextRecent(current)
            if (next == null) hooks.say(activity.getString(R.string.remote_player_no_recent)) else hooks.live.jump(next)
        }
    }

    companion object {
        /** Recent live channel after [currentId] for the Recent remap (one connection). */
        suspend fun nextRecent(
            settings: AppSettings,
            load: suspend () -> List<ItemEntity>,
            currentId: Long,
        ): ItemEntity? {
            val recent = load().filter { settings.mayPlay(it) }
            if (recent.isEmpty()) return null
            val i = recent.indexOfFirst { it.id == currentId }
            return recent[(i + 1).coerceAtLeast(0) % recent.size].takeUnless { it.id == currentId }
                ?: recent.firstOrNull { it.id != currentId }
        }

        fun refresh(player: ExoPlayer?) {
            player?.let { p ->
                p.stop()
                p.seekToDefaultPosition()
                p.prepare()
                p.playWhenReady = true
            }
        }

        /** A saved download or a recording, which play from the device and open no connection. */
        fun playsFromDevice(
            item: ItemEntity,
            saved: Map<Long, *>,
        ): Boolean = item.id in saved || item.url.startsWith("file:")
    }
}
