package com.tunedplayer.app.player

import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import androidx.media3.exoplayer.ExoPlayer
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.IntroSkip
import com.tunedplayer.app.core.RecapSkip
import com.tunedplayer.app.data.IntroStore
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.launchSafely

/**
 * The "Skip recap" button on episodes (see [RecapSkip]): it shows at the bottom right after the intro window, and jumps
 * past the "previously on" segment. A skip forward by hand in the mid-open hides it for the rest of the episode and
 * teaches Tuned where this show's recap is. [SkipIntro] owns it and drives [update], so Skip intro, Skip recap and Skip
 * credits never fight.
 */
internal class SkipRecap(
    private val activity: ComponentActivity,
    private val player: () -> ExoPlayer?,
    private val current: () -> ItemEntity?,
    private val focusColour: () -> Int,
    private val lengthMs: () -> Long,
    private val introEndMs: () -> Long,
) {
    private val store = IntroStore(activity.applicationContext)
    private var showKey: String? = null
    private var itemId: Long? = null

    /** The show's saved recap from earlier episodes. What this episode teaches is saved for the next ones. */
    private var learned: IntroSkip.Intro? = null

    /** This episode's mid-open skips by hand, so taps of skip-forward in a row add up. */
    private var lesson = RecapSkip.Lesson()
    private var skipping = false
    private val button = skipButton(activity, R.string.skip_recap, focusColour, ::skip)

    fun attach(root: FrameLayout) {
        root.addSkipButton(button)
    }

    fun setSkipBottom(controlsVisible: Boolean) = button.setSkipBottom(controlsVisible)

    /**
     * A seek by hand after the intro: teaches the recap, or clears a spoiled chain. Returns true when the seek was
     * handled here (so Skip intro shouldn't also learn from it). The button's own jump doesn't count.
     */
    fun onSeek(
        fromMs: Long,
        toMs: Long,
    ): Boolean {
        if (skipping) {
            skipping = false
            return true
        }
        val key = showKey ?: return false
        val introEnd = introEndMs()
        if (!lesson.seek(fromMs, toMs, introEnd)) return true
        val keep = lesson.recap ?: learned
        activity.lifecycleScope.launchSafely("SkipRecap") {
            if (keep != null) store.setRecap(key, keep) else store.removeRecap(key)
        }
        return true
    }

    /** True when the button is showing, so Skip intro and Skip credits can step aside. */
    suspend fun update(introShowing: Boolean): Boolean {
        val item = current()?.takeIf { ContentKind.fromCode(it.kind) == ContentKind.SERIES }
        val key = item?.showKey
        if (item?.id != itemId) {
            itemId = item?.id
            lesson = RecapSkip.Lesson()
        }
        if (key != showKey) {
            showKey = key
            learned = null
            if (key != null) {
                val saved = store.recap(key)
                if (key == showKey) learned = saved
            }
        }
        val p = player()
        val offer = RecapSkip.recap(learned, lengthMs(), introEndMs())
        // playWhenReady (not isPlaying): a rebuffer pauses isPlaying and used to hide then re-show Skip recap.
        val show =
            !introShowing && key != null && !lesson.skipped && p != null && p.playWhenReady &&
                !(p.hasNextMediaItem() && p.nearEpisodeEnd()) && RecapSkip.showButton(p.currentPosition, offer)
        button.setSkipVisible(show)
        return show
    }

    private fun skip() {
        val p = player() ?: return
        val offer = RecapSkip.recap(learned, lengthMs(), introEndMs()) ?: return
        skipping = true
        p.seekTo(offer.endMs)
        button.setSkipVisible(false)
    }
}
