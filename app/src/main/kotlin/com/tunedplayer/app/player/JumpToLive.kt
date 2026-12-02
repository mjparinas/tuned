package com.tunedplayer.app.player

import android.content.Context
import android.graphics.drawable.GradientDrawable
import androidx.core.view.isVisible
import com.tunedplayer.app.R

/** A single tap returns from the live rewind buffer to the broadcast. */
internal class JumpToLive(
    context: Context,
    private val behind: () -> Boolean,
    goLive: () -> Unit,
    focusColour: () -> Int,
) {
    val button =
        playbackAction(context, R.string.jump_to_live_description, focusColour, goLive).apply {
            val dot = (8 * resources.displayMetrics.density).toInt()
            val live =
                GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(0xFFE53935.toInt())
                    setBounds(0, 0, dot, dot)
                }
            setCompoundDrawablesRelative(live, null, null, null)
            compoundDrawablePadding = dot
        }

    fun update(controls: Boolean) {
        button.isVisible = controls && behind()
    }
}
