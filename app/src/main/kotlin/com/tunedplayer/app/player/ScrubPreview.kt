package com.tunedplayer.app.player

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.PixelCopy
import android.view.SurfaceView
import android.view.TextureView
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.annotation.OptIn
import androidx.core.graphics.createBitmap
import androidx.core.graphics.scale
import androidx.core.view.isVisible
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.DefaultTimeBar
import androidx.media3.ui.PlayerView
import androidx.media3.ui.TimeBar
import com.tunedplayer.app.R
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import java.util.Locale
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * VOD scrubbing image previews (SWIPTV-style). While dragging the seek bar on a film or episode, a thumbnail sits
 * above the bar. Frames come from the **same** Media3 player (scrubbing mode via [PlayerView.setTimeBarScrubbingEnabled]
 * + PixelCopy / TextureView bitmap) — never a second stream connection. Live TV is left out; catch-up is VOD-shaped
 * ([CatchUpLinks] uses movie kind).
 *
 * Default on: Media3 scrubbing mode is built for this and stays on the one connection. Unbuffered network seeks can
 * still feel slow (same connection, waiting on Range bytes); turn the setting off if that is too noisy.
 *
 * Lives outside [PlayerActivity] so that activity stays under detekt's LargeClass limit.
 */
@OptIn(UnstableApi::class)
internal class ScrubPreview(
    private val activity: Activity,
    private val playerView: () -> PlayerView,
    private val player: () -> ExoPlayer?,
    private val enabled: () -> Boolean,
    private val isLive: () -> Boolean,
    private val casting: () -> Boolean,
    private val accent: () -> Int,
) {
    private val density = activity.resources.displayMetrics.density
    private val main = Handler(Looper.getMainLooper())
    private val cache = FrameCache()
    private var scrubbing = false
    private var scrubPositionMs = 0L
    private var bound: ExoPlayer? = null
    private var timeBar: DefaultTimeBar? = null
    private var capturePending = false

    private val thumb =
        ImageView(activity).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
    private val time =
        TextView(activity).apply {
            setTextColor(Color.WHITE)
            textSize = 12f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setShadowLayer(3f, 0f, 1f, 0x99000000.toInt())
        }
    private val card =
        LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            isVisible = false
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
            background =
                GradientDrawable().apply {
                    cornerRadius = 8 * density
                    setColor(0xCC121212.toInt())
                    setStroke(max(1, density.roundToInt()), 0x66FFFFFF)
                }
            val pad = (6 * density).toInt()
            setPadding(pad, pad, pad, pad)
            val w = (PREVIEW_WIDTH_DP * density).toInt()
            val h = (PREVIEW_HEIGHT_DP * density).toInt()
            addView(thumb, LinearLayout.LayoutParams(w, h))
            addView(
                time,
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    topMargin = (4 * density).toInt()
                },
            )
        }

    private val scrubListener =
        object : TimeBar.OnScrubListener {
            override fun onScrubStart(
                timeBar: TimeBar,
                position: Long,
            ) {
                if (!Policy.shouldEnable(enabled(), isLive(), casting())) return
                scrubbing = true
                scrubPositionMs = position
                // Seeking and scrubbing mode are Media3's ([setTimeBarScrubbingEnabled]); this only draws the preview.
                showAt(position)
                captureFrame(position, force = true)
            }

            override fun onScrubMove(
                timeBar: TimeBar,
                position: Long,
            ) {
                if (!scrubbing) return
                scrubPositionMs = position
                showAt(position)
                captureFrame(position, force = false)
            }

            override fun onScrubStop(
                timeBar: TimeBar,
                position: Long,
                canceled: Boolean,
            ) {
                if (!scrubbing) return
                scrubbing = false
                scrubPositionMs = position
                hide()
            }
        }

    private val playbackListener =
        object : Player.Listener {
            override fun onRenderedFirstFrame() {
                val p = player() ?: return
                val position = if (scrubbing) scrubPositionMs else p.currentPosition
                captureFrame(position, force = scrubbing)
            }

            override fun onMediaItemTransition(
                mediaItem: MediaItem?,
                reason: Int,
            ) {
                cache.clear()
                hide()
                applyMode()
            }

            override fun onEvents(
                player: Player,
                events: Player.Events,
            ) {
                if (events.contains(Player.EVENT_TIMELINE_CHANGED) || events.contains(Player.EVENT_PLAYBACK_STATE_CHANGED)) {
                    applyMode()
                }
            }
        }

    fun attach(root: FrameLayout) {
        root.addView(
            card,
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                gravity = Gravity.TOP or Gravity.START
            },
        )
        val bar = playerView().findViewById<View>(androidx.media3.ui.R.id.exo_progress) as? DefaultTimeBar
        timeBar = bar
        bar?.addListener(scrubListener)
    }

    /** Call when the ExoPlayer is created or replaced; [live] turns scrubbing previews off. */
    fun bind(
        exo: ExoPlayer,
        live: Boolean,
    ) {
        bound?.removeListener(playbackListener)
        bound = exo
        exo.addListener(playbackListener)
        applyMode(liveOverride = live)
    }

    fun release() {
        hide()
        timeBar?.removeListener(scrubListener)
        timeBar = null
        bound?.removeListener(playbackListener)
        bound = null
        cache.clear()
        playerView().setTimeBarScrubbingEnabled(false)
    }

    /** Re-read the setting / live state (after cast ends, for example). */
    fun applyMode(liveOverride: Boolean? = null) {
        val live = liveOverride ?: isLive()
        val on = Policy.shouldEnable(enabled(), live, casting())
        // ViewPlayer forwards scrubbing-mode methods so Media3's reflection finds them on the shown player.
        playerView().setTimeBarScrubbingEnabled(on)
        if (!on) {
            scrubbing = false
            hide()
        }
    }

    private fun showAt(positionMs: Long) {
        val bar = timeBar ?: return
        val duration = player()?.duration ?: C.TIME_UNSET
        if (!Policy.canShow(enabled(), isLive(), casting(), duration)) {
            hide()
            return
        }
        time.text = Policy.formatTime(positionMs)
        card.contentDescription = activity.getString(R.string.player_scrub_preview, Policy.formatTime(positionMs))
        cache.nearest(positionMs)?.let { thumb.setImageBitmap(it) }
        (card.background as? GradientDrawable)?.setStroke(max(1, density.roundToInt()), accent())
        card.isVisible = true
        card.post {
            val barLoc = IntArray(2)
            val rootLoc = IntArray(2)
            bar.getLocationInWindow(barLoc)
            (card.parent as View).getLocationInWindow(rootLoc)
            val barWidth = bar.width.coerceAtLeast(1)
            val fraction = (positionMs.toDouble() / duration.toDouble()).coerceIn(0.0, 1.0)
            val thumbX = barLoc[0] - rootLoc[0] + (barWidth * fraction).toInt()
            val x = Policy.cardX(thumbX, card.width, (card.parent as View).width)
            val y = (barLoc[1] - rootLoc[1] - card.height - (12 * density).toInt()).coerceAtLeast((8 * density).toInt())
            card.translationX = x.toFloat()
            card.translationY = y.toFloat()
        }
    }

    private fun hide() {
        card.isVisible = false
        thumb.setImageDrawable(null)
    }

    private fun captureFrame(
        positionMs: Long,
        force: Boolean,
    ) {
        if (capturePending && !force) return
        if (!force && cache.hasNear(positionMs)) return
        val surface = playerView().videoSurfaceView ?: return
        capturePending = true
        when (surface) {
            is TextureView -> {
                val bitmap = surface.bitmap
                capturePending = false
                if (bitmap != null) onFrame(positionMs, bitmap)
            }

            is SurfaceView -> {
                if (!surface.holder.surface.isValid) {
                    capturePending = false
                    return
                }
                val w = (PREVIEW_WIDTH_DP * density).toInt().coerceAtLeast(1)
                val h = (PREVIEW_HEIGHT_DP * density).toInt().coerceAtLeast(1)
                val out = createBitmap(w, h)
                val src = Rect(0, 0, surface.width.coerceAtLeast(1), surface.height.coerceAtLeast(1))
                attempt(TAG, "Couldn't copy the scrub frame") {
                    PixelCopy.request(surface, src, out, { result ->
                        capturePending = false
                        if (result == PixelCopy.SUCCESS) {
                            onFrame(positionMs, out)
                        } else {
                            out.recycle()
                        }
                    }, main)
                }.onFailure {
                    capturePending = false
                    out.recycle()
                }
            }

            else -> {
                capturePending = false
                AppLog.d(TAG) { "No surface for scrub preview (${surface.javaClass.simpleName})" }
            }
        }
    }

    private fun onFrame(
        positionMs: Long,
        bitmap: Bitmap,
    ) {
        val w = (PREVIEW_WIDTH_DP * density).toInt()
        val h = (PREVIEW_HEIGHT_DP * density).toInt()
        val scaled = Policy.scalePreview(bitmap, w, h)
        if (scaled !== bitmap) bitmap.recycle()
        cache.put(positionMs, scaled)
        if (scrubbing && abs(positionMs - scrubPositionMs) <= CACHE_BUCKET_MS) {
            thumb.setImageBitmap(scaled)
        }
    }

    /** Pure rules, tested on the JVM. */
    internal object Policy {
        /** Media3 time-bar scrubbing + preview chrome for films/episodes (not live, not casting). */
        fun shouldEnable(
            setting: Boolean,
            live: Boolean,
            casting: Boolean,
        ): Boolean = setting && !live && !casting

        /** A known duration is required to place the preview over the thumb. */
        fun canShow(
            setting: Boolean,
            live: Boolean,
            casting: Boolean,
            durationMs: Long,
        ): Boolean = shouldEnable(setting, live, casting) && durationMs != C.TIME_UNSET && durationMs > 0

        fun formatTime(positionMs: Long): String {
            val ms = positionMs.coerceAtLeast(0)
            val hours = TimeUnit.MILLISECONDS.toHours(ms)
            val minutes = TimeUnit.MILLISECONDS.toMinutes(ms) % 60
            val seconds = TimeUnit.MILLISECONDS.toSeconds(ms) % 60
            return if (hours > 0) {
                String.format(Locale.US, "%d:%02d:%02d", hours, minutes, seconds)
            } else {
                String.format(Locale.US, "%d:%02d", minutes, seconds)
            }
        }

        fun cardX(
            thumbCentreX: Int,
            cardWidth: Int,
            parentWidth: Int,
        ): Int {
            if (parentWidth <= 0 || cardWidth <= 0) return 0
            val ideal = thumbCentreX - cardWidth / 2
            return ideal.coerceIn(0, (parentWidth - cardWidth).coerceAtLeast(0))
        }

        fun cacheKey(positionMs: Long): Long = positionMs.coerceAtLeast(0) / CACHE_BUCKET_MS

        fun scalePreview(
            source: Bitmap,
            width: Int,
            height: Int,
        ): Bitmap {
            if (width <= 0 || height <= 0) return source
            if (source.width == width && source.height == height) return source
            return source.scale(width, height)
        }
    }

    /** Sparse frames from the same player, keyed by ~2 s buckets, so scrubbing over watched parts is instant. */
    private class FrameCache {
        private val frames = LinkedHashMap<Long, Bitmap>(CACHE_MAX, 0.75f, true)

        fun put(
            positionMs: Long,
            bitmap: Bitmap,
        ) {
            val key = Policy.cacheKey(positionMs)
            frames.put(key, bitmap)?.takeIf { it !== bitmap }?.recycle()
            while (frames.size > CACHE_MAX) {
                val eldest = frames.entries.iterator().next()
                frames.remove(eldest.key)
                if (eldest.value !== bitmap) eldest.value.recycle()
            }
        }

        fun nearest(positionMs: Long): Bitmap? {
            val key = Policy.cacheKey(positionMs)
            frames[key]?.let { return it }
            frames[key - 1]?.let { return it }
            frames[key + 1]?.let { return it }
            return null
        }

        fun hasNear(positionMs: Long): Boolean = nearest(positionMs) != null

        fun clear() {
            frames.values.forEach { it.recycle() }
            frames.clear()
        }
    }

    private companion object {
        const val TAG = "ScrubPreview"
        const val PREVIEW_WIDTH_DP = 160
        const val PREVIEW_HEIGHT_DP = 90
        const val CACHE_BUCKET_MS = 2_000L
        const val CACHE_MAX = 24
    }
}
