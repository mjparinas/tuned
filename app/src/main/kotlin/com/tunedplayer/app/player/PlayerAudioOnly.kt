package com.tunedplayer.app.player

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.media3.common.C
import androidx.media3.common.Tracks
import coil3.SingletonImageLoader
import coil3.asImage
import coil3.request.ImageRequest
import coil3.target.ImageViewTarget
import com.tunedplayer.app.core.Titles
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.ui.common.InitialsDrawable

/**
 * Live radio / audio-only streams (Melvin, 2026-12-13): no picture arrives, so the player used to sit on black with
 * "Reconnecting…" forever. Once Media3 lists audio and no video, this clears that wait, treats the channel as on air
 * (same as a first frame for retries and hide-on-play), and shows the channel's name with its logo or an initials
 * placeholder — Tuned's usual missing-logo look, not an empty screen.
 */
internal class PlayerAudioOnly(
    private val activity: Activity,
    root: FrameLayout,
    private val current: () -> ItemEntity?,
    /** Audio is flowing with no video: clear reconnecting and count the channel as on air. */
    private val onAir: (itemId: Long) -> Unit,
) {
    private val density = activity.resources.displayMetrics.density
    private val artSize = (ART_DP * density).toInt()
    private val logo =
        ImageView(activity).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP
            contentDescription = null
            layoutParams = LinearLayout.LayoutParams(artSize, artSize)
        }
    private val name =
        TextView(activity).apply {
            setTextColor(Color.WHITE)
            typeface = Typeface.DEFAULT_BOLD
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(0, (12 * density).toInt(), 0, 0)
        }
    private val panel =
        LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            visibility = View.GONE
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
            addView(logo)
            addView(
                name,
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    gravity = Gravity.CENTER_HORIZONTAL
                    marginStart = (24 * density).toInt()
                    marginEnd = (24 * density).toInt()
                },
            )
        }

    init {
        root.addView(
            panel,
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER),
        )
    }

    fun onTracks(tracks: Tracks) {
        if (!isAudioOnly(tracks)) {
            hide()
            return
        }
        val item = current() ?: return
        show(item)
        onAir(item.id)
    }

    fun onChannelChanged() = hide()

    private fun show(item: ItemEntity) {
        val shown = Titles.display(item.name)
        name.text = shown
        panel.contentDescription = shown
        val initials = InitialsDrawable(shown, artSize / 8f)
        logo.setImageDrawable(initials)
        item.logo?.takeIf { it.isNotBlank() }?.let { url ->
            attempt(TAG, "Couldn't load radio artwork") {
                SingletonImageLoader.get(activity).enqueue(
                    ImageRequest
                        .Builder(activity)
                        .data(url)
                        .placeholder(initials.asImage())
                        .error(initials.asImage())
                        .target(ImageViewTarget(logo))
                        .build(),
                )
            }
        }
        panel.visibility = View.VISIBLE
    }

    private fun hide() {
        panel.visibility = View.GONE
    }

    companion object {
        private const val TAG = "AudioOnly"
        private const val ART_DP = 160f

        /** Audio tracks only — a radio station or an audio-only live feed. */
        fun isAudioOnly(tracks: Tracks): Boolean {
            var audio = false
            var video = false
            for (group in tracks.groups) {
                if (!group.isSupported) continue
                when (group.type) {
                    C.TRACK_TYPE_AUDIO -> audio = true
                    C.TRACK_TYPE_VIDEO -> video = true
                }
            }
            return audio && !video
        }
    }
}
