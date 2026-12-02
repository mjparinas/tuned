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

@OptIn(UnstableApi::class)
internal class NextEpisode(
    context: Context,
    private val player: () -> Player?,
    private val hasNextEpisode: () -> Boolean,
    focusColour: () -> Int,
    private val casting: () -> Boolean = { false },
) {
    val button = playbackAction(context, R.string.player_next_episode, focusColour, ::play)

    fun update(controls: Boolean) {
        val shown = player()
        val ready = shown?.playbackState == Player.STATE_READY || shown?.playbackState == Player.STATE_ENDED
        button.visibility =
            if (controls && ready && shown.nearEpisodeEnd() && hasNextEpisode()) View.VISIBLE else View.GONE
    }

    private fun play() {
        val shown = player() ?: return
        if (!hasNextEpisode()) return
        button.visibility = View.GONE
        shown.seekToNextMediaItem()
        if (!casting()) shown.play()
    }
}
