package com.tunedplayer.app.player

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ClipDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.text.TextUtils
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.isVisible
import androidx.media3.common.Player
import com.tunedplayer.app.R
import kotlin.math.ceil

/** How long before an episode ends the countdown to the next one starts. */
internal const val NEXT_COUNTDOWN_MS = 10_000L

/** The last ten seconds of an episode, where the countdown to the next one runs (with Autoplay next episode on). */
internal fun Player.inNextCountdown(): Boolean = duration > 0 && duration - currentPosition in 1..NEXT_COUNTDOWN_MS

/**
 * The end of an episode with Autoplay next episode on (delight audit, 2026-12-05): a card at the bottom right, shown
 * whether or not the controls are, with the next episode's real name, a "Next episode in 8" button that fills as the
 * seconds run out, and Cancel. The count is the episode's own time left, so pausing pauses it and the player moves on
 * by itself when it reaches nothing; the button starts it at once, and Cancel lets the episode end where it is. On a TV
 * the remote lands on the button, so OK alone plays it, and left and right move to Cancel.
 */
internal class NextEpisodeCountdown(
    context: Context,
    private val focusColour: () -> Int,
    onPlay: () -> Unit,
    onCancel: () -> Unit,
) {
    private val density = context.resources.displayMetrics.density
    private val strings = context.resources
    private val fill = ClipDrawable(rounded(FILL_ALPHA_WHITE, 0, Color.TRANSPARENT), Gravity.START, ClipDrawable.HORIZONTAL)

    private val upNext =
        TextView(context).apply {
            setTextColor(Color.WHITE)
            alpha = UP_NEXT_ALPHA
            textSize = 13f
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            setShadowLayer(SHADOW_RADIUS, 0f, 1f, Color.BLACK)
            maxWidth = (MAX_WIDTH_DP * density).toInt()
        }

    val play: TextView =
        TextView(context).apply {
            setTextColor(Color.WHITE)
            textSize = 15f
            setTypeface(typeface, Typeface.BOLD)
            gravity = Gravity.CENTER
            isSingleLine = true
            minimumHeight = (48 * density).toInt()
            val horizontal = (18 * density).toInt()
            setPadding(horizontal, 0, horizontal, 0)
            // Wide enough for the longest count, so the button doesn't change size as it counts down.
            minWidth = paint.measureText(strings.getString(R.string.player_next_in, LONGEST_COUNT)).toInt() + 2 * horizontal
            isFocusable = true
            background = playBackground(focused = false)
            setOnFocusChangeListener { _, focused -> background = playBackground(focused) }
            setOnClickListener { onPlay() }
        }

    val cancel: TextView = playbackAction(context, R.string.player_next_cancel, focusColour, onCancel).apply { visibility = View.VISIBLE }

    val view: LinearLayout =
        LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.END
            visibility = View.GONE
            addView(upNext, LinearLayout.LayoutParams(WRAP, WRAP).apply { bottomMargin = (8 * density).toInt() })
            addView(
                LinearLayout(context).apply {
                    orientation = LinearLayout.HORIZONTAL
                    isBaselineAligned = false
                    gravity = Gravity.CENTER_VERTICAL
                    addView(cancel)
                    addView(play, LinearLayout.LayoutParams(WRAP, WRAP).apply { marginStart = (12 * density).toInt() })
                },
                // Its own width: a vertical LinearLayout's default would squeeze the row to the "Up next" line's.
                LinearLayout.LayoutParams(WRAP, WRAP),
            )
        }

    val shown: Boolean get() = view.isVisible

    /** The next episode's name (TMDB's where there is one), for "Up next". */
    fun name(title: String?) {
        upNext.text = title?.let { strings.getString(R.string.player_up_next, it) }.orEmpty()
        upNext.visibility = if (title.isNullOrBlank()) View.GONE else View.VISIBLE
    }

    /** Shows the count with [remainingMs] left in the episode, or hides it when [counting] is false. */
    fun update(
        counting: Boolean,
        remainingMs: Long,
    ) {
        if (!counting) {
            view.visibility = View.GONE
            return
        }
        val seconds = ceil(remainingMs.coerceAtLeast(0) / MS_PER_S).toInt().coerceAtLeast(1)
        play.text = strings.getString(R.string.player_next_in, seconds)
        fill.level = (FULL_LEVEL * (1 - remainingMs.toDouble() / NEXT_COUNTDOWN_MS)).toInt().coerceIn(0, FULL_LEVEL)
        if (view.visibility != View.VISIBLE) {
            view.visibility = View.VISIBLE
            // The remote lands on it (on a phone, in touch mode, this does nothing).
            play.requestFocus()
        }
    }

    /** Left and right between Cancel and the button while it counts; OK is the focused view's own click. */
    fun onKey(event: KeyEvent): Boolean {
        if (!shown) return false
        val down = event.action == KeyEvent.ACTION_DOWN
        when (event.keyCode) {
            KeyEvent.KEYCODE_DPAD_LEFT -> if (down) cancel.requestFocus()
            KeyEvent.KEYCODE_DPAD_RIGHT -> if (down) play.requestFocus()
            else -> return false
        }
        return true
    }

    private fun playBackground(focused: Boolean): Drawable {
        val stroke = if (focused) focusColour() else Color.WHITE
        return LayerDrawable(
            arrayOf(
                rounded(BACKGROUND, 0, Color.TRANSPARENT),
                fill,
                rounded(Color.TRANSPARENT, if (focused) 3 else 1, stroke),
            ),
        )
    }

    private fun rounded(
        colour: Int,
        strokeDp: Int,
        strokeColour: Int,
    ) = GradientDrawable().apply {
        cornerRadius = 100 * density
        setColor(colour)
        if (strokeDp > 0) setStroke((strokeDp * density).toInt(), strokeColour)
    }

    private companion object {
        const val WRAP = ViewGroup.LayoutParams.WRAP_CONTENT
        const val MS_PER_S = 1_000.0
        const val FULL_LEVEL = 10_000
        const val LONGEST_COUNT = 10
        const val MAX_WIDTH_DP = 320
        const val UP_NEXT_ALPHA = 0.85f
        const val SHADOW_RADIUS = 4f
        const val BACKGROUND = 0xCC000000.toInt()
        const val FILL_ALPHA_WHITE = 0x40FFFFFF
    }
}
