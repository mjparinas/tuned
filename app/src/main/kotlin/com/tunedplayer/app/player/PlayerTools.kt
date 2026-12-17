package com.tunedplayer.app.player

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.LinearLayout
import androidx.activity.ComponentActivity
import androidx.annotation.OptIn
import androidx.core.view.isVisible
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.tunedplayer.app.R
import com.tunedplayer.app.core.FitScale
import com.tunedplayer.app.core.RemoteKeys
import com.tunedplayer.app.core.RemoteRemap
import com.tunedplayer.app.data.VideoFit
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.launchSafely
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay

/**
 * The buttons at the top right of the player, shown with the controls: channels and flip back (live), quality, fit and
 * screen lock, each its own button with no menu behind three dots (Melvin, 2026-11-19: "I don't like the 3 dots"). The
 * subtitle timing button sits beside the audio and CC buttons ([placeBesideCaptions]). Each stays out of the way
 * until asked for, as everything in the player does.
 */
@OptIn(UnstableApi::class)
class PlayerTools(
    private val activity: ComponentActivity,
    private val playerView: PlayerView,
    private val overlay: View,
    private val hooks: Hooks,
    /** The channel's copies in other picture qualities, for the HQ button. */
    private val copies: QualityCopies,
) {
    /** What the tools need from the player screen, read when used so they always see the current player. */
    class Hooks(
        val player: () -> ExoPlayer?,
        val queue: () -> List<ItemEntity>,
        val isLive: () -> Boolean,
        val touch: () -> View.OnTouchListener?,
        val say: (String) -> Unit,
        val onFitChanged: (VideoFit) -> Unit,
        val subtitles: SubtitleTiming,
        val casting: () -> Boolean,
        /** Typing a channel number and flipping back, on live TV. */
        val dial: ChannelDial,
        /** Android TV: no screen lock there, since a remote has no touches to ignore. */
        val tv: Boolean = false,
        /** Settings › Remote map; read when used so a change applies on the next key. */
        val remap: () -> RemoteRemap = { RemoteRemap.DEFAULT },
        val nextRecent: suspend (Long) -> ItemEntity? = { null },
        val jump: suspend (ItemEntity) -> Unit = {},
        val currentId: () -> Long? = { null },
        val refreshStream: () -> Unit = {},
    )

    private val density = activity.resources.displayMetrics.density
    private val playbackButtons = PlaybackButtons(playerView)
    private val guide = MiniGuide(activity, hooks.player, hooks.queue, beside = listOf(playerView, overlay), onClosed = { syncBack() })
    private val guideButton = button(R.drawable.ic_player_guide, R.string.player_guide) { toggleGuide() }
    private val flipButton = button(R.drawable.ic_player_flip_back, R.string.player_flip_back) { hooks.dial.flipBack() }
    private val qualityButton =
        button(R.drawable.ic_player_quality, R.string.player_quality) { pickQuality() }.apply { visibility = View.GONE }
    private val unlockButton =
        button(R.drawable.ic_player_lock, R.string.player_unlock) { unlock() }.apply {
            visibility = View.GONE
            setBackgroundColor(0x99000000.toInt())
        }
    private var unlockJob: Job? = null
    private var fit = VideoFit.FIT
    private val fitButton = button(R.drawable.ic_player_fit, R.string.player_fit) { nextFit() }.apply { describeFit(this) }
    private val lockButton =
        button(R.drawable.ic_player_lock, R.string.player_lock) { lock() }.apply { if (hooks.tv) visibility = View.GONE }
    private var remote: PlayerRemote? = null

    var locked = false
        private set

    /** Back hides the play controls first. The guide and the lock still come before that. */
    private val controlsBack: PlayControlsBack =
        PlayControlsBack(
            activity = activity,
            playerView = playerView,
            casting = hooks.casting,
            locked = { locked },
            guideOpen = { guide.isOpen },
            onLocked = ::showUnlock,
            closeGuide = { guide.close() },
        )

    /** The button beside the title leaves. System Back still hides the controls first. */
    fun onTitleBack() = controlsBack.leaveFromTitle()

    val toolbar: LinearLayout =
        LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            addView(guideButton)
            addView(flipButton)
            addView(qualityButton)
            addView(fitButton)
            addView(lockButton)
        }

    init {
        // Rotation, picture-in-picture or the guide docking beside the video change the screen's shape.
        playerView.addOnLayoutChangeListener { _, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
            if (right - left != oldRight - oldLeft || bottom - top != oldBottom - oldTop) refreshFitScale()
        }
        if (hooks.tv) {
            remote =
                PlayerRemote(
                    activity,
                    playerView,
                    PlayerRemote.Hooks(
                        remap = hooks.remap,
                        isLive = hooks.isLive,
                        say = hooks.say,
                        live =
                            PlayerRemote.Live(
                                dial = hooks.dial,
                                queue = hooks.queue,
                                nextRecent = hooks.nextRecent,
                                jump = hooks.jump,
                                currentId = hooks.currentId,
                                refreshStream = hooks.refreshStream,
                            ),
                        performDefault = ::perform,
                        toggleGuide = ::toggleGuide,
                    ),
                )
        }
    }

    /** Moves the captions earlier or later; placed beside the CC button by the player. */
    val subtitleTimingButton: ImageButton =
        button(R.drawable.ic_player_subtitle_timing, R.string.subtitle_timing) { pickSubtitleTiming() }.apply { visibility = View.GONE }

    /** Puts another button (the cast button) at the start of the toolbar. */
    fun addButton(view: View) {
        toolbar.addView(view, 0)
    }

    /** Adds the panels (guide, unlock) over the video. */
    fun attach(root: FrameLayout) {
        root.addView(
            guide.scrim,
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT),
        )
        root.addView(
            guide.view,
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.END),
        )
        guide.place()
        root.addView(
            unlockButton,
            FrameLayout
                .LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    Gravity.CENTER_VERTICAL or Gravity.START,
                ).apply { marginStart = (24 * density).toInt() },
        )
        controlsBack.attach()
    }

    /** Called as the controls show or hide: the channels button only makes sense with channels to flip through. */
    fun onControls(visibility: Int) {
        controlsBack.onControls(visibility)
        if (visibility == View.VISIBLE) {
            refreshQuality()
            refreshSubtitleTiming()
            playbackButtons.update(tracks, hooks.isLive(), hooks.casting())
            guideButton.visibility = if (hooks.isLive() && hooks.queue().size > 1) View.VISIBLE else View.GONE
            flipButton.visibility = if (hooks.isLive() && hooks.dial.canFlipBack) View.VISIBLE else View.GONE
            // The TV draws the picture, so the fit can't change there.
            fitButton.usable(!hooks.casting())
        }
    }

    private var tracks: Tracks = Tracks.EMPTY

    /**
     * The quality (HQ) button shows only when there is something to switch to (Melvin, 2026-11-18: "otherwise the hq
     * button is useless"): another copy of the channel in a different picture quality ([QualityCopies]), or a stream
     * with several renditions of its own (an HLS stream). Most IPTV channels are one TS rendition with no copies.
     */
    fun onTracks(tracks: Tracks) {
        this.tracks = tracks
        refreshQuality()
        refreshSubtitleTiming()
        playbackButtons.update(tracks, hooks.isLive(), hooks.casting())
    }

    /** The copies or the stream changed, or the controls showed. */
    fun refreshQuality() {
        qualityButton.isVisible = renditionChoice(tracks) || copies.exist
        qualityButton.usable(!hooks.casting())
    }

    /**
     * Subtitle timing is available once a text track is active. Casting shows it disabled because the TV draws the captions.
     */
    private fun refreshSubtitleTiming() {
        subtitleTimingButton.updateSubtitleTiming(SubtitleTiming.showing(tracks), hooks.casting())
    }

    private fun renditionChoice(tracks: Tracks): Boolean =
        StreamInfo.hasQualityChoice(qualityOptions(tracks).map { it.height to it.bitrate })

    private class QualityOption(
        val group: Tracks.Group,
        val index: Int,
        val height: Int,
        val bitrate: Int,
    )

    private fun qualityOptions(tracks: Tracks): List<QualityOption> = tracks.groups
        .filter { it.type == C.TRACK_TYPE_VIDEO }
        .flatMap { group ->
            (0 until group.length).filter(group::isTrackSupported).map { i ->
                val f = group.getTrackFormat(i)
                QualityOption(group, i, f.height, f.bitrateOrAverage())
            }
        }.sortedByDescending { it.height }

    fun applyFit(value: VideoFit) {
        fit = value
        playerView.resizeMode =
            when (value) {
                VideoFit.FIT -> AspectRatioFrameLayout.RESIZE_MODE_FIT
                VideoFit.ZOOM -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                VideoFit.STRETCH -> AspectRatioFrameLayout.RESIZE_MODE_FILL
            }
        refreshFitScale()
        describeFit(fitButton)
    }

    /**
     * Zoom and Stretch when the picture is already the screen's shape (16:9 on a TV): Media3's resize mode can't change
     * anything then, so the surface itself is scaled ([FitScale]). Captions live outside the content frame
     * (`tuned_player_surface`), so only the picture moves. Again when the video's size or the screen changes, and never
     * in picture-in-picture, whose window is the picture's own shape.
     */
    fun refreshFitScale() {
        val surface = playerView.videoSurfaceView ?: return
        val size = hooks.player()?.videoSize
        val videoAspect = if (size == null || size.height == 0) 0f else size.width * size.pixelWidthHeightRatio / size.height
        val screenAspect = if (playerView.height == 0) 0f else playerView.width.toFloat() / playerView.height
        val mode =
            when (fit) {
                VideoFit.FIT -> FitScale.Mode.FIT
                VideoFit.ZOOM -> FitScale.Mode.ZOOM
                VideoFit.STRETCH -> FitScale.Mode.STRETCH
            }
        val scale = if (activity.isInPictureInPictureMode) FitScale.NONE else FitScale.of(mode, videoAspect, screenAspect)
        if (surface.scaleX != scale.x) surface.scaleX = scale.x
        if (surface.scaleY != scale.y) surface.scaleY = scale.y
    }

    /** TalkBack hears what the fit button is set to, since the icon is the same for all three. */
    private fun describeFit(view: View) {
        view.contentDescription = activity.getString(R.string.player_fit_now, activity.getString(fitLabel(fit)))
    }

    private fun fitLabel(value: VideoFit): Int = when (value) {
        VideoFit.FIT -> R.string.player_fit_fit
        VideoFit.ZOOM -> R.string.player_fit_zoom
        VideoFit.STRETCH -> R.string.player_fit_stretch
    }

    /** Rotation, folding or split screen: the guide moves beside or over the video to suit. */
    fun onScreenChanged() = guide.place()

    /** Picture-in-picture: nothing but the video. */
    fun hidePanels() {
        guide.close()
        unlockButton.visibility = View.GONE
        syncBack()
    }

    /**
     * TV remotes ([RemoteKeys] and Settings › Remote remaps): channel up and down, the guide and info buttons (info
     * shows the controls, with the stream's pills), and the arrows while the controls are hidden. True when the key
     * was used here; both the press and the release are taken, so Media3 doesn't also show its controls for it.
     * Nothing changes while the screen is locked, and while the guide is open only the guide and menu buttons (which
     * close it) are taken; the arrows move through its list.
     */
    fun onKey(event: KeyEvent): Boolean {
        val guideKey = event.keyCode == RemoteKeys.GUIDE || event.keyCode == RemoteKeys.MENU
        if (locked || (guide.isOpen && !guideKey)) return false
        if (remote?.onKey(event) == true) return true
        val digit = RemoteKeys.digit(event.keyCode)
        if (digit != null && hooks.isLive()) {
            if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) hooks.dial.type(digit)
            return true
        }
        val action = RemoteKeys.action(event.keyCode, hooks.isLive(), playerView.isControllerFullyVisible)
        if (action == RemoteKeys.Action.NONE) return false
        val seek = action == RemoteKeys.Action.SEEK_FORWARD || action == RemoteKeys.Action.SEEK_BACK
        // Holding an arrow keeps skipping; holding a channel button changes channel once.
        if (event.action == KeyEvent.ACTION_DOWN && (event.repeatCount == 0 || seek)) perform(action)
        return true
    }

    private fun perform(action: RemoteKeys.Action) {
        val player = playerView.player
        when (action) {
            // Through the on-screen player, so a flip shows the channel card at once ([ChannelZap]).
            RemoteKeys.Action.NEXT_CHANNEL -> {
                playerView.player?.seekToNextMediaItem()
            }

            RemoteKeys.Action.PREVIOUS_CHANNEL -> {
                playerView.player?.seekToPreviousMediaItem()
            }

            RemoteKeys.Action.SEEK_FORWARD -> {
                player?.let {
                    it.seekForward()
                    hooks.say(activity.getString(R.string.gesture_forward, (it.seekForwardIncrement / MS_PER_S).toInt()))
                }
            }

            RemoteKeys.Action.SEEK_BACK -> {
                player?.let {
                    it.seekBack()
                    hooks.say(activity.getString(R.string.gesture_back, (it.seekBackIncrement / MS_PER_S).toInt()))
                }
            }

            RemoteKeys.Action.GUIDE -> {
                if (hooks.queue().size > 1) toggleGuide()
            }

            RemoteKeys.Action.INFO -> {
                playerView.showController()
            }

            RemoteKeys.Action.LAST_CHANNEL -> {
                hooks.dial.flipBack()
            }

            RemoteKeys.Action.NONE -> {}
        }
    }

    fun release() {
        unlockJob?.cancel()
        remote?.release()
    }

    private fun nextFit() {
        val next = VideoFit.entries[(fit.ordinal + 1) % VideoFit.entries.size]
        applyFit(next)
        hooks.onFitChanged(next)
        hooks.say(activity.getString(fitLabel(next)))
    }

    private fun toggleGuide() {
        if (guide.isOpen) guide.close() else guide.open(activity.lifecycleScope)
        if (guide.isOpen) playerView.hideController()
        syncBack()
    }

    // ---- Screen lock: the video keeps playing, every touch is ignored except the lock button that a tap reveals.

    @SuppressLint("ClickableViewAccessibility") // performClick is still called; with the controller off it does nothing
    private fun lock() {
        locked = true
        playerView.hideController()
        playerView.useController = false
        overlay.visibility = View.GONE
        hidePanels()
        playerView.setOnTouchListener { v, event ->
            if (event.actionMasked == MotionEvent.ACTION_UP) {
                v.performClick()
                showUnlock()
            }
            true
        }
        hooks.say(activity.getString(R.string.player_locked))
        syncBack()
    }

    private fun showUnlock() {
        unlockButton.visibility = View.VISIBLE
        unlockButton.requestFocus()
        unlockJob?.cancel()
        unlockJob =
            activity.lifecycleScope.launchSafely("PlayerTools") {
                delay(UNLOCK_SHOWN_MS)
                unlockButton.visibility = View.GONE
            }
    }

    private fun unlock() {
        locked = false
        unlockJob?.cancel()
        unlockButton.visibility = View.GONE
        playerView.setOnTouchListener(hooks.touch())
        playerView.useController = true
        playerView.showController()
        syncBack()
    }

    private fun syncBack() {
        controlsBack.sync()
    }

    private fun Format.bitrateOrAverage(): Int = if (bitrate != Format.NO_VALUE) bitrate else averageBitrate

    // ---- Quality: the stream's own renditions (HLS variants); most single-rendition TS channels have just one.

    private fun pickSubtitleTiming() {
        val p = hooks.player() ?: return
        if (hooks.casting()) {
            hooks.say(activity.getString(R.string.subtitle_timing_not_casting))
        } else {
            hooks.subtitles.pick(activity, p, hooks.say)
        }
    }

    private fun pickQuality() {
        val p = hooks.player() ?: return
        val options = qualityOptions(p.currentTracks)
        if (!StreamInfo.hasQualityChoice(options.map { it.height to it.bitrate })) {
            // One rendition: the choice is between the channel's copies, if it has any.
            if (copies.available) copies.pick(activity) else hooks.say(activity.getString(R.string.player_quality_only_one))
            return
        }
        val chosen =
            options.indexOfFirst { o ->
                p.trackSelectionParameters.overrides[o.group.mediaTrackGroup]?.trackIndices == listOf(o.index)
            }
        val labels = listOf(activity.getString(R.string.player_quality_auto)) + options.map { StreamInfo.quality(it.height, it.bitrate) }
        AlertDialog
            .Builder(activity, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle(R.string.player_quality)
            .setSingleChoiceItems(labels.toTypedArray(), chosen + 1) { dialog, which ->
                val builder = p.trackSelectionParameters.buildUpon().clearOverridesOfType(C.TRACK_TYPE_VIDEO)
                if (which > 0) {
                    val o = options[which - 1]
                    builder.addOverride(TrackSelectionOverride(o.group.mediaTrackGroup, o.index))
                }
                p.trackSelectionParameters = builder.build()
                dialog.dismiss()
            }.show()
    }

    private fun button(
        icon: Int,
        label: Int,
        onClick: (View) -> Unit,
    ) = ImageButton(activity).apply {
        setImageResource(icon)
        contentDescription = activity.getString(label)
        val ripple = TypedValue()
        activity.theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, ripple, true)
        setBackgroundResource(ripple.resourceId)
        val pad = (12 * density).toInt()
        setPadding(pad, pad, pad, pad)
        setOnClickListener { onClick(it) }
    }

    private companion object {
        const val UNLOCK_SHOWN_MS = 3_000L
        const val MS_PER_S = 1_000L
    }
}
