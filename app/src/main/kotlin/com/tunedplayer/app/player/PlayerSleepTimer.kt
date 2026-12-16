package com.tunedplayer.app.player

import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.format.DateFormat
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.annotation.OptIn
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import com.tunedplayer.app.AppContainer
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.SleepTimer
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.ThemeMode
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.common.TunedDialog
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.startFocus
import com.tunedplayer.app.ui.theme.TunedTheme
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import java.util.Date

internal data class SleepTimerDialogState(
    val state: SleepTimer.State,
    val nowMs: Long,
    val isEpisode: Boolean,
    val showEndOfItem: Boolean,
    val programmeEndMs: Long?,
    val programmeEndLabel: String?,
)

/**
 * The player's sleep timer (docs/decisions/player.md › Sleep timer; Melvin, 2026-12-03).
 *
 * Lives in its own file so [PlayerActivity] stays under detekt's LargeClass limit. Wires itself to the activity's
 * lifecycle and picture-in-picture changes, exposes its toolbar [button], shows a 1-minute warning banner with +15 min
 * and Turn off, and stops playback cleanly (releasing ExoPlayer, Cast, PiP/mini player and background playback so
 * downloads and scans can carry on) when the timer ends.
 */
@OptIn(UnstableApi::class)
internal class PlayerSleepTimer(
    private val activity: ComponentActivity,
    private val container: AppContainer,
    private val currentItem: () -> ItemEntity?,
    private val settings: () -> AppSettings,
    private val casting: () -> Boolean,
    private val focusColour: () -> Int,
    private val say: (String) -> Unit,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val density = activity.resources.displayMetrics.density
    private var root: FrameLayout? = null
    private var exo: ExoPlayer? = null
    private var timerJob: Job? = null
    private var warned = false
    private var inPip = false
    private var dialogState by mutableStateOf<SleepTimerDialogState?>(null)

    private val icon =
        ImageView(activity).apply {
            setImageResource(R.drawable.ic_player_sleep)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }

    private val badge =
        TextView(activity).apply {
            textSize = BADGE_TEXT_SP
            setTypeface(typeface, Typeface.BOLD)
            visibility = View.GONE
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }

    /** Toolbar button: moon icon, plus remaining minutes / "End" when active, tinted with the app accent. */
    val button: View =
        LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            isFocusable = true
            isClickable = true
            val ripple = TypedValue()
            activity.theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, ripple, true)
            setBackgroundResource(ripple.resourceId)
            val pad = (TOOLBAR_PAD_DP * density).toInt()
            setPadding(pad, pad, pad, pad)
            minimumWidth = (MIN_TOUCH_DP * density).toInt()
            minimumHeight = (MIN_TOUCH_DP * density).toInt()
            addView(icon)
            addView(
                badge,
                LinearLayout
                    .LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
                    .apply { marginStart = (BADGE_GAP_DP * density).toInt() },
            )
            setOnClickListener { openDialog() }
        }

    private val warningBanner = buildWarningBanner()

    private val composeHost by lazy {
        val parent = requireNotNull(root)
        ComposeView(activity).apply {
            parent.addView(this, FrameLayout.LayoutParams(0, 0))
            setContent {
                dialogState?.let { ui ->
                    val look = settings()
                    TunedTheme(ThemeMode.DARK, look.dynamicColour, look.pureBlack, look.accent) {
                        SleepTimerDialog(
                            ui = ui,
                            onPickMinutes = { minutes ->
                                setMinutes(minutes)
                                closeDialog()
                            },
                            onPickEndOfProgramme = { endMs ->
                                setUntil(endMs)
                                closeDialog()
                            },
                            onPickEndOfItem = {
                                setEndOfItem()
                                closeDialog()
                            },
                            onExtend = {
                                extend()
                                closeDialog()
                            },
                            onTurnOff = {
                                cancel(announce = true)
                                closeDialog()
                            },
                            onDismiss = ::closeDialog,
                        )
                    }
                }
            }
        }
    }

    init {
        activity.addOnPictureInPictureModeChangedListener { change ->
            inPip = change.isInPictureInPictureMode
            if (inPip) {
                warningBanner.visibility = View.GONE
            } else if (warned && activeState is SleepTimer.State.At) {
                showWarning()
            }
        }
        activity.lifecycle.addObserver(
            LifecycleEventObserver { _, event ->
                if (event == Lifecycle.Event.ON_DESTROY) onDestroy()
            },
        )
        // Carry a running timer across mini-player channel switches / activity recreation.
        if (activeState != SleepTimer.State.Off) {
            schedule()
            refreshButton()
        }
    }

    fun attach(root: FrameLayout) {
        this.root = root
        val margin = (BANNER_MARGIN_DP * density).toInt()
        root.addView(
            warningBanner,
            FrameLayout
                .LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL,
                ).apply {
                    bottomMargin = (BANNER_BOTTOM_DP * density).toInt()
                    marginStart = margin
                    marginEnd = margin
                },
        )
        refreshButton()
    }

    fun attachPlayer(player: ExoPlayer) {
        exo = player
        if (activeState == SleepTimer.State.EndOfItem) syncPauseAtEnd()
    }

    fun onControls(visibility: Int) {
        if (visibility == View.VISIBLE) refreshButton()
    }

    /** Called when ExoPlayer reaches [androidx.media3.common.Player.STATE_ENDED] or auto-advances to the next episode. */
    fun onItemEnded(): Boolean {
        if (activeState != SleepTimer.State.EndOfItem) return false
        fire()
        return true
    }

    internal fun setMinutes(minutes: Int) {
        val next = SleepTimer.afterMinutes(minutes, now()) ?: return
        replace(next)
        say(describeState(next))
    }

    internal fun setUntil(deadlineMs: Long) {
        val next = SleepTimer.until(deadlineMs, now()) ?: return
        replace(next)
        say(describeState(next))
    }

    internal fun setEndOfItem() {
        replace(SleepTimer.State.EndOfItem)
        say(describeState(SleepTimer.State.EndOfItem))
    }

    internal fun extend() {
        val next = SleepTimer.extend(activeState, now()) ?: return
        replace(next)
        say(describeState(next))
    }

    internal fun cancel(announce: Boolean = false) {
        if (activeState == SleepTimer.State.Off) return
        replace(SleepTimer.State.Off)
        if (announce) say(activity.getString(R.string.sleep_timer_turned_off))
    }

    private fun openDialog() {
        val item = currentItem()
        val live = item?.kind == ContentKind.LIVE.code
        val isEpisode = item?.kind == ContentKind.SERIES.code
        val showEndOfItem = item != null && !live && !casting()
        val tvgId = item?.tvgId
        if (!live || tvgId == null) {
            showDialog(isEpisode, showEndOfItem, null, null)
            return
        }
        activity.lifecycleScope.launchSafely(TAG, onError = { showDialog(isEpisode, showEndOfItem, null, null) }) {
            val current = now()
            val programme =
                container.db
                    .programmes()
                    .nowAndNext(tvgId, current)
                    .firstOrNull { it.start <= current && it.stop > current }
            val endMs = programme?.stop
            val endLabel = endMs?.let { DateFormat.getTimeFormat(activity).format(Date(it)) }
            showDialog(isEpisode, showEndOfItem, endMs, endLabel)
        }
    }

    private fun showDialog(
        isEpisode: Boolean,
        showEndOfItem: Boolean,
        programmeEndMs: Long?,
        programmeEndLabel: String?,
    ) {
        dialogState =
            SleepTimerDialogState(
                state = activeState,
                nowMs = now(),
                isEpisode = isEpisode,
                showEndOfItem = showEndOfItem,
                programmeEndMs = programmeEndMs,
                programmeEndLabel = programmeEndLabel,
            )
        composeHost.requestLayout()
    }

    private fun closeDialog() {
        dialogState = null
    }

    private fun replace(state: SleepTimer.State) {
        timerJob?.cancel()
        timerJob = null
        activeState = state
        warned = false
        warningBanner.visibility = View.GONE
        syncPauseAtEnd()
        schedule()
        refreshButton()
    }

    private fun schedule() {
        val state = activeState as? SleepTimer.State.At ?: return
        timerJob?.cancel()
        timerJob =
            activity.lifecycleScope.launchSafely(TAG) {
                while (true) {
                    val wait = SleepTimer.nextWaitMs(state.deadlineMs, now(), warned)
                    if (wait == null) {
                        fire()
                        return@launchSafely
                    }
                    if (wait == 0L) {
                        warned = true
                        showWarning()
                    } else {
                        val toNextMinute = (state.deadlineMs - now() - 1).mod(SleepTimer.MINUTE_MS) + 1
                        delay(minOf(wait, toNextMinute))
                        refreshButton()
                        dialogState = dialogState?.copy(nowMs = now())
                    }
                }
            }
    }

    private fun showWarning() {
        if (inPip) return
        warningBanner.visibility = View.VISIBLE
        refreshButton()
    }

    private fun fire() {
        AppLog.i(TAG) { "Sleep timer ended; stopping playback" }
        timerJob?.cancel()
        timerJob = null
        activeState = SleepTimer.State.Off
        warned = false
        dialogState = null
        warningBanner.visibility = View.GONE
        refreshButton()
        exo?.stop()
        Toast.makeText(activity.applicationContext, R.string.sleep_timer_stopped, Toast.LENGTH_SHORT).show()
        // Finishing the player releases ExoPlayer, Cast, PlaybackService (background play) and PiP, and resumes downloads.
        activity.finish()
    }

    private fun onDestroy() {
        timerJob?.cancel()
        timerJob = null
        // Watching ended normally: turn off the sleep timer so it doesn't cut short the next session.
        if (activity.isFinishing && !MiniPlayer.handingOver) {
            activeState = SleepTimer.State.Off
        }
    }

    /** Re-applies End of episode after a skip, so cancelling Up next cannot turn autoplay back on. */
    internal fun syncPauseAtEnd() {
        val p = exo ?: return
        p.pauseAtEndOfMediaItems =
            SleepTimer.pauseAtEnd(
                endOfItem = activeState == SleepTimer.State.EndOfItem,
                series = currentItem()?.kind == ContentKind.SERIES.code,
                autoPlayNext = settings().autoPlayNext,
            )
    }

    private fun refreshButton() {
        val state = activeState
        val tint = if (state == SleepTimer.State.Off) Color.WHITE else focusColour()
        icon.imageTintList = ColorStateList.valueOf(tint)
        badge.setTextColor(tint)
        when (state) {
            SleepTimer.State.Off -> {
                badge.visibility = View.GONE
                button.contentDescription = activity.getString(R.string.sleep_timer)
            }

            is SleepTimer.State.At -> {
                val mins = SleepTimer.minutesLeft(state.deadlineMs, now())
                badge.text = activity.getString(R.string.sleep_timer_badge_min, mins)
                badge.visibility = View.VISIBLE
                button.contentDescription = activity.getString(R.string.sleep_timer_button_active, describeState(state))
            }

            SleepTimer.State.EndOfItem -> {
                badge.text = activity.getString(R.string.sleep_timer_badge_end)
                badge.visibility = View.VISIBLE
                button.contentDescription = activity.getString(R.string.sleep_timer_button_active, describeState(state))
            }
        }
    }

    private fun describeState(state: SleepTimer.State): String = when (state) {
        SleepTimer.State.Off -> {
            activity.getString(R.string.sleep_timer_turned_off)
        }

        is SleepTimer.State.At -> {
            val mins = SleepTimer.minutesLeft(state.deadlineMs, now())
            activity.resources.getQuantityString(R.plurals.sleep_timer_left, mins, mins)
        }

        SleepTimer.State.EndOfItem -> {
            val res =
                if (currentItem()?.kind == ContentKind.SERIES.code) {
                    R.string.sleep_timer_stopping_episode
                } else {
                    R.string.sleep_timer_stopping_movie
                }
            activity.getString(res)
        }
    }

    private fun buildWarningBanner(): LinearLayout = LinearLayout(activity).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        visibility = View.GONE
        accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        val padH = (BANNER_PAD_H_DP * density).toInt()
        val padV = (BANNER_PAD_V_DP * density).toInt()
        setPadding(padH, padV, padH, padV)
        background =
            GradientDrawable().apply {
                cornerRadius = BANNER_RADIUS_DP * density
                setColor(BANNER_BG)
            }
        addView(
            TextView(activity).apply {
                text = activity.getString(R.string.sleep_timer_stopping_soon)
                setTextColor(Color.WHITE)
                textSize = BANNER_TEXT_SP
            },
        )
        addView(
            bannerAction(R.string.sleep_timer_extend) { extend() },
            LinearLayout
                .LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
                .apply { marginStart = (BANNER_GAP_DP * density).toInt() },
        )
        addView(
            bannerAction(R.string.sleep_timer_turn_off) { cancel(announce = true) },
            LinearLayout
                .LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
                .apply { marginStart = (BANNER_ACTION_GAP_DP * density).toInt() },
        )
    }

    private fun bannerAction(
        label: Int,
        onClick: () -> Unit,
    ): Button = Button(activity).apply {
        text = activity.getString(label)
        isAllCaps = false
        setTextColor(Color.WHITE)
        setBackgroundColor(Color.TRANSPARENT)
        minimumHeight = (MIN_TOUCH_DP * density).toInt()
        setOnClickListener { onClick() }
    }

    internal companion object {
        private const val TAG = "SleepTimer"
        private const val TOOLBAR_PAD_DP = 12
        private const val MIN_TOUCH_DP = 48
        private const val BADGE_GAP_DP = 4
        private const val BADGE_TEXT_SP = 12f
        private const val BANNER_MARGIN_DP = 16
        private const val BANNER_BOTTOM_DP = 88
        private const val BANNER_PAD_H_DP = 16
        private const val BANNER_PAD_V_DP = 8
        private const val BANNER_RADIUS_DP = 12
        private const val BANNER_TEXT_SP = 14f
        private const val BANNER_GAP_DP = 12
        private const val BANNER_ACTION_GAP_DP = 4
        private const val BANNER_BG = 0xDD1A1A1F.toInt()

        /** Process-scoped active timer so channel flips via MiniPlayer / recreate keep the countdown. */
        @Volatile
        internal var activeState: SleepTimer.State = SleepTimer.State.Off
    }
}

@Composable
internal fun SleepTimerDialog(
    ui: SleepTimerDialogState,
    onPickMinutes: (Int) -> Unit,
    onPickEndOfProgramme: (Long) -> Unit,
    onPickEndOfItem: () -> Unit,
    onExtend: () -> Unit,
    onTurnOff: () -> Unit,
    onDismiss: () -> Unit,
) {
    val focus = rememberStartFocus()
    TunedDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.sleep_timer)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                if (ui.state != SleepTimer.State.Off) {
                    val status =
                        when (val s = ui.state) {
                            is SleepTimer.State.At -> {
                                val mins = SleepTimer.minutesLeft(s.deadlineMs, ui.nowMs)
                                pluralStringResource(R.plurals.sleep_timer_left, mins, mins)
                            }

                            SleepTimer.State.EndOfItem -> {
                                stringResource(
                                    if (ui.isEpisode) R.string.sleep_timer_stopping_episode else R.string.sleep_timer_stopping_movie,
                                )
                            }

                            SleepTimer.State.Off -> {
                                ""
                            }
                        }
                    Text(status, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        if (ui.state is SleepTimer.State.At) {
                            OutlinedButton(onClick = onExtend, modifier = Modifier.startFocus(focus)) {
                                Text(stringResource(R.string.sleep_timer_extend))
                            }
                        }
                        OutlinedButton(
                            onClick = onTurnOff,
                            modifier = if (ui.state !is SleepTimer.State.At) Modifier.startFocus(focus) else Modifier,
                        ) {
                            Text(stringResource(R.string.sleep_timer_turn_off))
                        }
                    }
                    HorizontalDivider(Modifier.padding(vertical = 4.dp))
                }
                var firstRow = ui.state == SleepTimer.State.Off
                if (ui.programmeEndMs != null) {
                    val label =
                        if (ui.programmeEndLabel != null) {
                            stringResource(R.string.sleep_timer_end_programme_at, ui.programmeEndLabel)
                        } else {
                            stringResource(R.string.sleep_timer_end_programme)
                        }
                    SleepOptionRow(
                        label = label,
                        modifier = if (firstRow) Modifier.startFocus(focus) else Modifier,
                        onClick = { onPickEndOfProgramme(ui.programmeEndMs) },
                    )
                    firstRow = false
                }
                if (ui.showEndOfItem) {
                    SleepOptionRow(
                        label = stringResource(if (ui.isEpisode) R.string.sleep_timer_end_episode else R.string.sleep_timer_end_movie),
                        modifier = if (firstRow) Modifier.startFocus(focus) else Modifier,
                        onClick = onPickEndOfItem,
                    )
                    firstRow = false
                }
                SleepTimer.PRESETS_MINUTES.forEach { minutes ->
                    SleepOptionRow(
                        label = stringResource(presetLabelRes(minutes)),
                        modifier = if (firstRow) Modifier.startFocus(focus) else Modifier,
                        onClick = { onPickMinutes(minutes) },
                    )
                    firstRow = false
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text(stringResource(android.R.string.cancel)) }
        },
    )
}

@Composable
private fun SleepOptionRow(
    label: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = 48.dp)
                .clickable(role = Role.Button, onClick = onClick)
                .padding(horizontal = 8.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, style = MaterialTheme.typography.bodyLarge)
    }
}

private fun presetLabelRes(minutes: Int): Int = when (minutes) {
    15 -> R.string.sleep_timer_preset_15
    30 -> R.string.sleep_timer_preset_30
    45 -> R.string.sleep_timer_preset_45
    60 -> R.string.sleep_timer_preset_60
    90 -> R.string.sleep_timer_preset_90
    else -> R.string.sleep_timer_preset_120
}
