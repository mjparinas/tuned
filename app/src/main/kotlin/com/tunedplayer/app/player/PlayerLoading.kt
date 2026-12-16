package com.tunedplayer.app.player

import android.content.Context
import android.view.View
import androidx.media3.common.C
import com.tunedplayer.app.R
import com.tunedplayer.app.diagnostics.launchSafely
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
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
) {
    private var flashJob: Job? = null

    fun opening() = show(context.getString(R.string.player_loading), busy = true)

    /** Continue watching: name the seek; otherwise the same Loading note. */
    fun forResume(resumeAt: Long) {
        if (isResume(resumeAt)) {
            show(context.getString(R.string.player_resuming, formatTime(resumeAt)), busy = true)
        } else {
            opening()
        }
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
        flashJob?.cancel()
        note.visibility = View.GONE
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
            }
        }
    }

    companion object {
        private const val FLASH_MS = 900L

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
        /** After on air, play must not put Loading/Resuming back over the picture. */
        fun showOpeningOnHeldStart(pictured: Boolean): Boolean = !pictured
    }
}
