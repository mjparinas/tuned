package com.tunedplayer.app.player

import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.annotation.OptIn
import androidx.core.view.children
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.CreditsSkip
import com.tunedplayer.app.data.IntroStore
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.launchSafely

/**
 * The "Skip credits" button on episodes (see [CreditsSkip]): it shows at the bottom right for the last part of an
 * episode that has a next one, and starts the next episode. Going to the next episode by hand near the end teaches
 * Tuned how long this show's credits run. [SkipIntro] owns it and drives [update].
 */
internal class SkipCredits(
    private val activity: ComponentActivity,
    private val player: () -> ExoPlayer?,
    private val current: () -> ItemEntity?,
    private val focusColour: () -> Int,
    private val lengthMs: () -> Long,
) {
    private val store = IntroStore(activity.applicationContext)
    private var playerView: PlayerView? = null
    private var showKey: String? = null
    private var itemId: Long? = null

    /** The show's saved credits length from earlier episodes. */
    private var learned: Long? = null

    /** The length of the episode playing, kept so a press of Next can be read after the player has moved on. */
    private var durationMs = 0L
    private var skipping = false
    private val button = skipButton(activity, R.string.skip_credits, focusColour, ::skip)

    fun attach(root: FrameLayout) {
        playerView = root.find()
        root.addSkipButton(button)
    }

    fun setSkipBottom(controlsVisible: Boolean) = button.setSkipBottom(controlsVisible)

    /** The player moved to another episode because of a seek: by hand it teaches, the button's own jump doesn't. */
    fun onEpisodeChanged(
        oldPosition: Player.PositionInfo,
        newPosition: Player.PositionInfo,
    ) {
        val wasSkipping = skipping
        skipping = false
        val key = showKey ?: return
        if (wasSkipping || newPosition.mediaItemIndex != oldPosition.mediaItemIndex + 1) return
        val length = CreditsSkip.learn(oldPosition.positionMs, durationMs) ?: return
        learned = length
        activity.lifecycleScope.launchSafely("SkipCredits") { store.setCredits(key, length) }
    }

    @OptIn(UnstableApi::class)
    suspend fun update(otherShowing: Boolean = false) {
        val item = current()?.takeIf { ContentKind.fromCode(it.kind) == ContentKind.SERIES }
        val key = item?.showKey
        if (item?.id != itemId) {
            itemId = item?.id
            durationMs = 0
        }
        if (key != showKey) {
            showKey = key
            learned = null
            if (key != null) {
                val saved = store.credits(key)
                if (key == showKey) learned = saved
            }
        }
        val p = player()
        if (p != null && item != null && p.duration > 0) durationMs = p.duration
        val length = CreditsSkip.length(learned, lengthMs(), durationMs)
        // With the controls up near the end, the labelled Next episode button is already there; in the last seconds
        // the countdown to it is ([NextEpisodeCountdown]).
        val counting = p != null && !p.pauseAtEndOfMediaItems && p.inNextCountdown()
        val nextShown = counting || (playerView?.isControllerFullyVisible == true && p?.nearEpisodeEnd() == true)
        // playWhenReady (not isPlaying): same as Skip recap — do not flicker the offer across a rebuffer.
        val show =
            !otherShowing && key != null && p != null && p.playWhenReady && p.hasNextMediaItem() && !nextShown &&
                CreditsSkip.showButton(p.currentPosition, durationMs, length)
        button.setSkipVisible(show)
    }

    private fun skip() {
        val p = player()?.takeIf { it.hasNextMediaItem() } ?: return
        skipping = true
        button.setSkipVisible(false)
        p.seekToNextMediaItem()
        p.play()
    }

    private fun ViewGroup.find(): PlayerView? = children.firstNotNullOfOrNull { it as? PlayerView ?: (it as? ViewGroup)?.find() }
}
