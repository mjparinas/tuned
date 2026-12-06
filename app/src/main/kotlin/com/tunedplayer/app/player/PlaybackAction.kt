package com.tunedplayer.app.player

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import androidx.annotation.OptIn
import androidx.core.view.isVisible
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import com.tunedplayer.app.R

/** The labelled actions above the seek bar. Leave room for the seek bar's own touch target. */
internal fun FrameLayout.placePlaybackAction(view: View) {
    val density = resources.displayMetrics.density
    val wrap = ViewGroup.LayoutParams.WRAP_CONTENT
    addView(
        view,
        FrameLayout.LayoutParams(wrap, wrap, Gravity.BOTTOM or Gravity.END).apply {
            marginEnd = (24 * density).toInt()
            bottomMargin = (112 * density).toInt()
        },
    )
}

internal fun playbackAction(
    context: Context,
    label: Int,
    focusColour: () -> Int,
    onClick: () -> Unit,
) = TextView(context).apply {
    val density = resources.displayMetrics.density
    text = context.getString(label)
    setTextColor(Color.WHITE)
    textSize = 15f
    setTypeface(typeface, Typeface.BOLD)
    gravity = Gravity.CENTER
    minimumHeight = (48 * density).toInt()
    val horizontal = (16 * density).toInt()
    val vertical = (8 * density).toInt()
    setPadding(horizontal, vertical, horizontal, vertical)

    fun shape(
        width: Int,
        colour: Int,
    ) = GradientDrawable().apply {
        cornerRadius = 100 * density
        setColor(0xCC000000.toInt())
        setStroke((width * density).toInt(), colour)
    }
    background = shape(1, Color.WHITE)
    setOnFocusChangeListener { _, focused -> background = if (focused) shape(3, focusColour()) else shape(1, Color.WHITE) }
    isFocusable = true
    visibility = View.GONE
    setOnClickListener { onClick() }
}

/** Show Next Episode in the final tenth of the episode, capped at 90 seconds. */
@OptIn(UnstableApi::class)
internal fun Player.nearEpisodeEnd(): Boolean = duration > 0 && duration - currentPosition <= minOf(duration / 10, 90_000L)

/**
 * Next episode, at the end of an episode that has one. With the controls up in the final tenth it is the labelled
 * button; with Autoplay next episode on, the last ten seconds count down to the next one on their own, controls or not
 * ([NextEpisodeCountdown]); and with it off, or after Cancel, the button stays at the very end, where the player waits.
 */
@OptIn(UnstableApi::class)
internal class NextEpisode(
    context: Context,
    private val player: () -> Player?,
    private val hasNextEpisode: () -> Boolean,
    focusColour: () -> Int,
    private val casting: () -> Boolean = { false },
    /** True while the player will go on to the next episode by itself (Autoplay next on, not cancelled). */
    private val goesOn: () -> Boolean = { false },
    /** Cancel: the player stops at the end of this episode instead. */
    private val stopAtEnd: () -> Unit = {},
) {
    val button = playbackAction(context, R.string.player_next_episode, focusColour, ::play)
    val countdown = NextEpisodeCountdown(context, focusColour, ::play, ::cancel)

    fun update(controls: Boolean) {
        val shown = player()
        if (shown == null) {
            countdown.update(counting = false, remainingMs = 0)
            button.visibility = View.GONE
            return
        }
        val ready = shown.playbackState == Player.STATE_READY || shown.playbackState == Player.STATE_ENDED
        val near = ready && shown.nearEpisodeEnd() && hasNextEpisode()
        val left = shown.duration - shown.currentPosition
        val counting = near && shown.isPlaying && shown.inNextCountdown() && goesOn() && !casting()
        countdown.update(counting, left)
        val atEnd = near && !shown.isPlaying && (shown.playbackState == Player.STATE_ENDED || left < END_MS)
        val wasShown = button.isVisible
        button.visibility = if (!counting && ((controls && near) || atEnd)) View.VISIBLE else View.GONE
        // Waiting at the end with the controls hidden: the remote lands on it.
        if (!wasShown && atEnd && !controls) button.requestFocus()
    }

    private fun cancel() {
        stopAtEnd()
        countdown.update(counting = false, remainingMs = 0)
    }

    private fun play() {
        val shown = player() ?: return
        if (!hasNextEpisode()) return
        button.visibility = View.GONE
        countdown.update(counting = false, remainingMs = 0)
        shown.seekToNextMediaItem()
        if (!casting()) shown.play()
    }

    private companion object {
        /** Paused this close to the end counts as waiting there. */
        const val END_MS = 1_500L
    }
}
