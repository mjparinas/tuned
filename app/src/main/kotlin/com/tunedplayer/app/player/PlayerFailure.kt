package com.tunedplayer.app.player

import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.annotation.StringRes
import androidx.core.view.isVisible
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import com.tunedplayer.app.R

/**
 * A stream that won't play says so in the player itself, in words a person can act on, with Try again and Back, as
 * the Samsung app does (delight audit, 2026-12-05; SWIPTV polish 2026-12-13: never an endless spinner after Tuned
 * has stopped asking). It used to be a long Toast naming Media3's error code (`ERROR_CODE_IO_BAD_HTTP_STATUS`) with
 * no way to try again. The code still goes to the log ([PlayerActivity]'s `onPlayerError`), never to the screen. A
 * new channel, or the stream coming back, hides it.
 */
internal class PlayerFailure(
    private val activity: ComponentActivity,
    private val player: () -> Player?,
    focusColour: () -> Int,
) {
    /** What went wrong, in the person's terms, from Media3's error code ([troubleOf]). */
    enum class Trouble(
        @param:StringRes val words: Int,
    ) {
        Network(R.string.player_error_network),
        TimedOut(R.string.player_error_timeout),
        Refused(R.string.player_error_refused),
        Format(R.string.player_error_format),
        Other(R.string.player_error_other),

        /** Opened but never drew a picture; Tuned stopped asking on its own ([PlaybackRetry]). */
        StartFailed(R.string.player_error_start),

        /** A live channel and every backup copy of it failed ([Backups]). */
        NoCopy(R.string.player_no_copy_works),
    }

    private val density = activity.resources.displayMetrics.density

    private val message =
        TextView(activity).apply {
            setTextColor(Color.WHITE)
            textSize = 17f
            gravity = Gravity.CENTER
        }

    private val retry = playbackAction(activity, R.string.retry, focusColour) { tryAgain() }.apply { visibility = View.VISIBLE }
    private val back = playbackAction(activity, R.string.back, focusColour) { activity.finish() }.apply { visibility = View.VISIBLE }

    val view: LinearLayout =
        LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            val pad = (24 * density).toInt()
            setPadding(pad, pad, pad, pad)
            background =
                GradientDrawable().apply {
                    cornerRadius = 16 * density
                    setColor(BACKGROUND)
                }
            visibility = View.GONE
            // The message is read out as it appears, like a status line.
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            addView(message, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, WRAP))
            addView(
                LinearLayout(activity).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER
                    addView(retry)
                    addView(back, LinearLayout.LayoutParams(WRAP, WRAP).apply { marginStart = (12 * density).toInt() })
                },
                LinearLayout.LayoutParams(WRAP, WRAP).apply { topMargin = (20 * density).toInt() },
            )
        }

    private var watched: Player? = null

    private val listener =
        object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_READY) hide()
            }

            override fun onMediaItemTransition(
                mediaItem: MediaItem?,
                reason: Int,
            ) = hide()
        }

    val shown: Boolean get() = view.isVisible

    /** While the message is up, Back leaves, the same as the button. Registered after the controls, so it wins. */
    private val leave =
        object : OnBackPressedCallback(false) {
            override fun handleOnBackPressed() {
                activity.finish()
            }
        }

    fun attach(root: FrameLayout) {
        // A set width, so the message wraps to as many lines as it needs; never wider than the screen less a margin.
        val screen = activity.resources.displayMetrics.widthPixels
        val width = minOf((MAX_WIDTH_DP * density).toInt(), screen - (2 * EDGE_DP * density).toInt())
        root.addView(view, FrameLayout.LayoutParams(width, WRAP, Gravity.CENTER))
        activity.onBackPressedDispatcher.addCallback(activity, leave)
    }

    /**
     * Says why the stream stopped; [noCopy] when a live channel's backup copies were all tried too.
     * [neverStarted] when no picture ever arrived (provider start failure): clearer copy, then Try again only.
     */
    fun show(
        error: PlaybackException?,
        noCopy: Boolean = false,
        refused: Boolean = false,
        neverStarted: Boolean = false,
    ) {
        val kind = troubleOf(error?.errorCode)
        val trouble =
            when {
                noCopy -> Trouble.NoCopy
                refused -> Trouble.Refused
                neverStarted && kind != Trouble.Format && kind != Trouble.Refused -> Trouble.StartFailed
                else -> kind
            }
        message.setText(trouble.words)
        view.visibility = View.VISIBLE
        leave.isEnabled = true
        view.bringToFront()
        // A TV remote lands on Try again, so OK alone does it.
        retry.requestFocus()
        player()?.let { p ->
            if (watched !== p) {
                watched?.removeListener(listener)
                p.addListener(listener)
                watched = p
            }
        }
    }

    fun hide() {
        view.visibility = View.GONE
        leave.isEnabled = false
    }

    /**
     * The remote while the message is up: left and right move between Try again and Back, OK presses the one with
     * focus. Up and down still flip a live channel, which hides the message.
     */
    fun onKey(event: KeyEvent): Boolean {
        if (!shown) return false
        val down = event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0
        when (event.keyCode) {
            KeyEvent.KEYCODE_DPAD_LEFT -> {
                if (down) retry.requestFocus()
            }

            KeyEvent.KEYCODE_DPAD_RIGHT -> {
                if (down) back.requestFocus()
            }

            KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                if (down) (if (back.isFocused) back else retry).performClick()
            }

            else -> {
                return false
            }
        }
        return true
    }

    private fun tryAgain() {
        hide()
        val p = player() ?: return
        // Media3's own spinner shows while it opens again; another failure brings this back.
        p.prepare()
        p.playWhenReady = true
    }

    companion object {
        private const val WRAP = ViewGroup.LayoutParams.WRAP_CONTENT
        private const val MAX_WIDTH_DP = 468
        private const val EDGE_DP = 24
        private const val BACKGROUND = 0xE0101418.toInt()

        /** The kind of failure behind Media3's [code], for the words on screen. */
        fun troubleOf(code: Int?): Trouble = when (code) {
            null -> Trouble.Other

            PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT, PlaybackException.ERROR_CODE_TIMEOUT -> Trouble.TimedOut

            PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS,
            PlaybackException.ERROR_CODE_IO_NO_PERMISSION,
            PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND,
            PlaybackException.ERROR_CODE_IO_CLEARTEXT_NOT_PERMITTED,
            -> Trouble.Refused

            in PlaybackException.ERROR_CODE_IO_UNSPECIFIED..PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE -> Trouble.Network

            // Parsing (3xxx), decoding (4xxx), audio output (5xxx) and DRM (6xxx): the device can't play what came.
            in PARSING_FIRST..DRM_LAST -> Trouble.Format

            else -> Trouble.Other
        }

        private const val PARSING_FIRST = 3000
        private const val DRM_LAST = 6999
    }
}
