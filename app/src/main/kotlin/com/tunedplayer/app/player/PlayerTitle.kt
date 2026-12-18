package com.tunedplayer.app.player

import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.core.view.ViewCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import androidx.lifecycle.lifecycleScope
import com.tunedplayer.app.AppContainer
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Titles
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.work.TvHome
import kotlinx.coroutines.Job

/**
 * The title opens cached details while playback is paused and the controls are up.
 * On Android TV a film or show title stays plain text — never a remote target for details
 * (Melvin: selecting it only repeated the description; do not bring that back).
 */
internal fun titleOpensDetails(
    onTv: Boolean,
    kind: Int,
    paused: Boolean,
    controlsVisible: Boolean,
): Boolean {
    if (!paused || !controlsVisible) return false
    if (!onTv) return true
    // Live programme summary only. Films and shows: never reopen from the player title on TV.
    return kind == ContentKind.LIVE.code
}

/** The player title and subtitle, with a focusable details action while paused. */
internal class PlayerTitle(
    private val activity: ComponentActivity,
    private val container: AppContainer,
    private val settings: () -> AppSettings,
    private val focusColour: () -> Int,
) {
    private val title = titleText(activity)
    private val subtitle = subtitleText(activity)
    val view = titleColumn(activity, title, subtitle)
    private var details: PlayerDetails? = null
    private var current: ItemEntity? = null
    private var labelJob: Job? = null
    private var playbackPaused = false
    private var controlsVisible = false

    init {
        val density = activity.resources.displayMetrics.density
        title.compoundDrawablePadding = (8 * density).toInt()
        title.setOnFocusChangeListener { _, focused ->
            title.background =
                if (focused) {
                    GradientDrawable().apply {
                        cornerRadius = 6 * density
                        setColor(Color.TRANSPARENT)
                        setStroke((3 * density).toInt(), focusColour())
                    }
                } else {
                    null
                }
        }
        title.setOnClickListener { openDetails() }
        applySelection()
    }

    fun attach(root: FrameLayout) {
        details = PlayerDetails(activity, root, container, settings) { if (title.isFocusable) title.requestFocus() }
    }

    fun paused(
        paused: Boolean,
        controls: Boolean,
    ) {
        playbackPaused = paused
        controlsVisible = controls
        if (!paused) details?.close()
        applySelection()
    }

    /** The title is selectable only while [titleOpensDetails] says so, including after the item changes. */
    private fun applySelection() {
        val item = current
        val onTv = TvHome.isTv(activity)
        if (item != null && onTv && item.kind != ContentKind.LIVE.code) details?.close()
        val clickable = item != null && titleOpensDetails(onTv, item.kind, playbackPaused, controlsVisible)
        if (title.isClickable == clickable && title.isFocusable == clickable) return
        title.isClickable = clickable
        title.isFocusable = clickable
        title.setCompoundDrawablesRelativeWithIntrinsicBounds(0, 0, if (clickable) R.drawable.ic_player_details else 0, 0)
        title.minimumHeight = if (clickable) (48 * activity.resources.displayMetrics.density).toInt() else 0
        val action = AccessibilityNodeInfoCompat.AccessibilityActionCompat.ACTION_CLICK
        if (clickable) {
            ViewCompat.replaceAccessibilityAction(title, action, activity.getString(R.string.a11y_details)) { view, _ ->
                view.performClick()
            }
        } else {
            ViewCompat.removeAccessibilityAction(title, action.id)
        }
    }

    private fun openDetails() {
        val item = current ?: return
        val opens = titleOpensDetails(TvHome.isTv(activity), item.kind, paused = true, controlsVisible = true)
        if (!opens) return
        details?.open(item, title.text.toString())
    }

    fun show(item: ItemEntity) {
        if (current?.id != item.id) details?.close()
        current = item
        applySelection()
        title.text = Titles.display(item.name)
        subtitle.text = if (item.id == CatchUpLinks.ID) item.groupName else ""
        labelJob?.cancel()
        labelJob =
            activity.lifecycleScope.launchSafely("PlayerTitle") {
                when (item.kind) {
                    ContentKind.SERIES.code -> episodeLabel(item)
                    ContentKind.LIVE.code -> liveLabel(item.tvgId)
                }
            }
    }

    private suspend fun episodeLabel(item: ItemEntity) {
        val show = item.showName ?: return
        val season = item.season ?: return
        val episode = item.episode ?: return
        val info = container.metadata.cachedEpisode(show, season, episode) ?: container.metadata.episode(show, season, episode)
        if (info?.name != null && current?.id == item.id) {
            title.text = info.name
            subtitle.text = activity.getString(R.string.continue_episode, Titles.display(show), season, episode)
        }
    }

    private suspend fun liveLabel(tvgId: String?) {
        if (tvgId == null) return
        val now = System.currentTimeMillis()
        val shows = container.db.programmes().nowAndNext(tvgId, now)
        val current = shows.firstOrNull { it.start <= now }
        val next = shows.firstOrNull { it.start > now }
        subtitle.text =
            listOfNotNull(
                current?.let { activity.getString(R.string.player_now, it.title) },
                next?.let { activity.getString(R.string.player_next, it.title) },
            ).joinToString("  ·  ")
    }
}
