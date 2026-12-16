package com.tunedplayer.app.player

import android.content.Context
import android.view.View
import androidx.core.view.isVisible
import androidx.media3.common.C
import androidx.media3.common.Player
import com.tunedplayer.app.R
import com.tunedplayer.app.diagnostics.launchSafely
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * Opening and resume copy for the player's status note: words plus a spinner until the stream is on air (first frame
 * or real playback), so a mid-file seek or a hung-up download never leaves a black screen with nothing happening.
 * Lives outside [PlayerActivity] so that activity stays under detekt's LargeClass limit.
 */
internal class PlayerLoading(
    private val context: Context,
    private val note: StatusNote,
    private val scope: CoroutineScope,
    /** Auto-tune or backup search is naming its own step: leave that note alone. */
    private val holdOpen: () -> Boolean,
    private val player: () -> Player? = { null },
) {
    private var flashJob: Job? = null
    private var watchJob: Job? = null

    /** True only while this class is showing Loading… / Resuming…, not a reconnect or backup note. */
    private var ownNote = false

    fun opening() {
        if (suppressBecausePlaying()) return
        ownNote = true
        present(context.getString(R.string.player_loading), busy = true)
        armWatch()
    }

    /** Continue watching: name the seek; otherwise the same Loading note. */
    fun forResume(resumeAt: Long) {
        if (suppressBecausePlaying()) return
        ownNote = true
        if (isResume(resumeAt)) {
            present(context.getString(R.string.player_resuming, formatTime(resumeAt)), busy = true)
        } else {
            present(context.getString(R.string.player_loading), busy = true)
        }
        armWatch()
    }

    /**
     * Play pressed while held (account full) or after stop: show Loading only until on air. Once a picture has
     * already shown, just drop any leftover note — re-showing Loading over a playing stream stuck when on-air
     * clear was a one-shot (Melvin, 2026-12-15).
     */
    fun onHeldStart(pictured: Boolean) {
        if (Policy.showOpeningOnHeldStart(pictured)) opening() else clear()
    }

    fun show(
        text: String,
        busy: Boolean = false,
    ) {
        // Someone else owns the note (reconnect, backup, auto-tune): stop watching Loading… so we don't hide their step.
        ownNote = false
        watchJob?.cancel()
        present(text, busy)
    }

    private fun present(
        text: String,
        busy: Boolean,
    ) = note.show(text, busy)

    /** Short note (gestures); [busy] for work that still needs a spinner while it waits. */
    fun flash(
        text: String?,
        busy: Boolean = false,
    ) {
        if (text != null) show(text, busy)
        flashJob?.cancel()
        flashJob =
            scope.launchSafely("Player") {
                delay(FLASH_MS)
                if (!holdOpen()) note.visibility = View.GONE
            }
    }

    /** One-arg flash for hooks that only pass words ([Backups], [SubtitleSearch]). */
    fun flash(text: String) = flash(text, busy = false)

    /**
     * Drops the opening / reconnecting note once a picture is up. [force] also clears while a backup/auto-tune search
     * is naming its step — used when the stream is already playing so a stuck hold can't leave a spinner on air.
     */
    fun clear(force: Boolean = false) {
        if (!force && holdOpen()) return
        ownNote = false
        watchJob?.cancel()
        flashJob?.cancel()
        note.dismiss()
    }

    /**
     * Some TVs draw the picture and move the playhead while Media3 never flips [Player.isPlaying] or first-frame
     * (Melvin, 2026-12-16: "Loading…" stayed on the words). While this note is ours, drop it once the player is
     * ready to play or the position is actually advancing.
     */
    private fun armWatch() {
        watchJob?.cancel()
        watchJob =
            scope.launchSafely("PlayerLoading") {
                var armed: Long? = null
                while (isActive && ownNote && note.isVisible) {
                    delay(WATCH_MS)
                    val p = player() ?: continue
                    if (!p.playWhenReady || !Policy.bufferingOrReady(p.playbackState)) {
                        armed = null
                        continue
                    }
                    if (Policy.alreadyOnAir(p.isPlaying, p.playWhenReady, p.playbackState)) {
                        clear(force = true)
                        return@launchSafely
                    }
                    val position = p.currentPosition
                    val start = armed
                    if (start == null) {
                        armed = position
                        continue
                    }
                    if (Policy.positionMoved(position, start)) {
                        clear(force = true)
                        return@launchSafely
                    }
                }
            }
    }

    /** Picture is already up: don't put Loading… / Resuming… back over it. */
    private fun suppressBecausePlaying(): Boolean {
        val p = player() ?: return false
        if (!Policy.alreadyOnAir(p.isPlaying, p.playWhenReady, p.playbackState)) return false
        clear(force = true)
        return true
    }

    /**
     * After the queue is set: show Loading/Resuming, then hand off to a cast, wait on a full account, or prepare once
     * any download has hung up. Lives here so [PlayerActivity.start] stays under CyclomaticComplexMethod.
     */
    suspend fun openStream(
        resumeAt: Long,
        castLoad: (suspend () -> Unit)?,
        fullMessage: String?,
        onFull: () -> Unit,
        play: suspend () -> Unit,
    ) {
        forResume(resumeAt)
        when {
            castLoad != null -> {
                clear()
                castLoad()
            }

            fullMessage != null -> {
                show(fullMessage)
                onFull()
            }

            else -> {
                play()
                armWatch()
            }
        }
    }

    companion object {
        private const val FLASH_MS = 900L
        private const val WATCH_MS = 200L

        /**
         * Drop Opening/Loading/Resuming once a picture has shown or the player is actually playing. Some devices
         * never fire first-frame, so [isPlaying] alone must clear the note (Melvin photos, 2026-12-15).
         */
        fun clearWhenOnAir(
            pictured: Boolean,
            isPlaying: Boolean,
        ): Boolean = pictured || isPlaying

        /** `1:05:03` or `45:12`, for "Resuming from …". */
        fun formatTime(positionMs: Long): String {
            val total = TimeUnit.MILLISECONDS.toSeconds(positionMs.coerceAtLeast(0))
            val hours = total / 3600
            val minutes = (total % 3600) / 60
            val seconds = total % 60
            return if (hours > 0) {
                String.format(Locale.US, "%d:%02d:%02d", hours, minutes, seconds)
            } else {
                String.format(Locale.US, "%d:%02d", minutes, seconds)
            }
        }

        fun isResume(positionMs: Long): Boolean = positionMs != C.TIME_UNSET && positionMs > 0
    }

    /** Policy helpers kept testable without building a [StatusNote]. */
    internal object Policy {
        /** Playhead has moved this far while we were still saying Loading… — the picture is underway. */
        const val MOVE_MS = 400L

        /** After on air, play must not put Loading/Resuming back over the picture. */
        fun showOpeningOnHeldStart(pictured: Boolean): Boolean = !pictured

        fun bufferingOrReady(playbackState: Int): Boolean = playbackState == Player.STATE_BUFFERING || playbackState == Player.STATE_READY

        /**
         * Ready and asked to play counts even when [Player.isPlaying] never flips (some Android TVs).
         */
        fun alreadyOnAir(
            isPlaying: Boolean,
            playWhenReady: Boolean,
            playbackState: Int,
        ): Boolean = isPlaying || (playWhenReady && playbackState == Player.STATE_READY)

        fun positionMoved(
            positionMs: Long,
            armedPositionMs: Long,
        ): Boolean = positionMs != C.TIME_UNSET && armedPositionMs != C.TIME_UNSET && positionMs > armedPositionMs + MOVE_MS
    }
}
