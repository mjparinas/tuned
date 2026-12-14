package com.tunedplayer.app.ui.settings

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ChannelZapDelay
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.BufferMode
import com.tunedplayer.app.data.LiveBufferPace
import com.tunedplayer.app.premium.LockedRow
import com.tunedplayer.app.premium.premiumUnlocked
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.ui.offline.SeriesRulesSection
import com.tunedplayer.app.work.TvHome
import kotlin.math.roundToInt

@Composable
internal fun PlaybackPage(
    settings: AppSettings,
    vm: SettingsViewModel,
) {
    LanguagePriorityRow(stringResource(R.string.settings_audio_language), settings.audioLanguages) { next ->
        vm.update { it.copy(audioLanguages = next) }
    }
    SwitchRow(
        stringResource(R.string.settings_resume),
        settings.resumePlayback,
    ) { on -> vm.update { it.copy(resumePlayback = on) } }
    SwitchRow(stringResource(R.string.settings_autoplay), settings.autoPlayNext) { on -> vm.update { it.copy(autoPlayNext = on) } }
    ChoiceRow(
        stringResource(R.string.settings_skip_intro),
        listOf(0L, 30_000L, 60_000L, 85_000L, 90_000L, 120_000L),
        settings.skipIntroMs,
        label = { ms ->
            if (ms == 0L) {
                stringResource(R.string.settings_skip_intro_off)
            } else {
                pluralStringResource(R.plurals.seconds, (ms / 1000).toInt(), (ms / 1000).toInt())
            }
        },
    ) { ms -> vm.update { it.copy(skipIntroMs = ms) } }
    ChoiceRow(
        stringResource(R.string.settings_skip_recap),
        listOf(0L, 30_000L, 45_000L, 60_000L, 75_000L, 90_000L, 120_000L),
        settings.skipRecapMs,
        label = { ms ->
            if (ms == 0L) {
                stringResource(R.string.settings_skip_intro_off)
            } else {
                pluralStringResource(R.plurals.seconds, (ms / 1000).toInt(), (ms / 1000).toInt())
            }
        },
    ) { ms -> vm.update { it.copy(skipRecapMs = ms) } }
    ChoiceRow(
        stringResource(R.string.settings_skip_credits),
        listOf(0L, 15_000L, 30_000L, 45_000L, 60_000L, 90_000L, 120_000L),
        settings.skipCreditsMs,
        label = { ms ->
            if (ms == 0L) {
                stringResource(R.string.settings_skip_intro_off)
            } else {
                pluralStringResource(R.plurals.seconds, (ms / 1000).toInt(), (ms / 1000).toInt())
            }
        },
    ) { ms -> vm.update { it.copy(skipCreditsMs = ms) } }
    // Pause and rewind live TV is Premium (docs/decisions/premium.md).
    if (!premiumUnlocked()) {
        LockedRow(stringResource(R.string.settings_live_rewind))
    } else {
        ChoiceRow(
            stringResource(R.string.settings_live_rewind),
            listOf(0, 15, 30, 60),
            settings.liveRewindMinutes,
            label = { m ->
                if (m == 0) {
                    stringResource(R.string.settings_live_rewind_off)
                } else {
                    pluralStringResource(R.plurals.settings_live_rewind_minutes, m, m)
                }
            },
        ) { m -> vm.update { it.copy(liveRewindMinutes = m) } }
        ChoiceRow(
            stringResource(R.string.settings_record_padding),
            listOf(0, 1, 2, 5, 10),
            settings.recordPaddingMinutes,
            label = { m ->
                if (m == 0) {
                    stringResource(R.string.settings_record_padding_off)
                } else {
                    pluralStringResource(R.plurals.settings_record_padding_minutes, m, m)
                }
            },
        ) { m -> vm.update { it.copy(recordPaddingMinutes = m) } }
        // On a TV there is no Downloads page; series rules live here beside the padding. Phones use Downloads.
        if (isTelevision()) SeriesRulesSection()
    }
    ChoiceRow(
        stringResource(R.string.settings_buffer),
        BufferMode.entries,
        settings.buffer,
        label = { stringResource(bufferLabel(it)) },
    ) { b ->
        vm.update { it.copy(buffer = b) }
    }
    ChoiceRow(
        stringResource(R.string.settings_live_buffer_pace),
        LiveBufferPace.entries,
        settings.liveBufferPace,
        label = { stringResource(liveBufferPaceLabel(it)) },
    ) { pace ->
        vm.update { it.copy(liveBufferPace = pace) }
    }
    SectionHeader(stringResource(R.string.settings_header_screen))
    // Landscape, PiP, the mini player, background play and gestures are phone concepts; a TV remote never uses them.
    if (!isTelevision()) {
        SwitchRow(
            stringResource(R.string.settings_landscape),
            settings.landscapePlayback,
        ) { on -> vm.update { it.copy(landscapePlayback = on) } }
        SwitchRow(
            stringResource(R.string.settings_pip),
            settings.pictureInPicture,
            stringResource(R.string.settings_pip_summary),
        ) { on ->
            vm.update { it.copy(pictureInPicture = on) }
        }
        SwitchRow(
            stringResource(R.string.settings_mini_player),
            settings.miniPlayer,
            stringResource(R.string.settings_mini_player_summary),
        ) { on -> vm.update { it.copy(miniPlayer = on) } }
        SwitchRow(
            stringResource(R.string.settings_background_play),
            settings.backgroundPlay,
            stringResource(R.string.settings_background_play_summary),
        ) { on -> vm.update { it.copy(backgroundPlay = on) } }
    }
    SwitchRow(
        stringResource(R.string.settings_media_buttons),
        settings.mediaButtons,
        stringResource(R.string.settings_media_buttons_summary),
    ) { on -> vm.update { it.copy(mediaButtons = on) } }
    SwitchRow(
        stringResource(R.string.settings_match_frame_rate),
        settings.matchFrameRate,
        stringResource(R.string.settings_match_frame_rate_summary),
    ) { on -> vm.update { it.copy(matchFrameRate = on) } }
    // ±50 ms stepper (−500…500): left/right on a TV, drag on a phone (UHF-style global sound delay).
    val delayOff = stringResource(R.string.settings_audio_delay_off)
    val delayEarlier = stringResource(R.string.settings_audio_delay_earlier)
    val delayLater = stringResource(R.string.settings_audio_delay_later)
    SliderRow(
        stringResource(R.string.settings_audio_delay),
        settings.audioDelayMs.toFloat(),
        AUDIO_DELAY_RANGE,
        AUDIO_DELAY_STEPS,
        label = { ms -> audioDelayLabel(ms.roundToInt(), delayOff, delayEarlier, delayLater) },
    ) { ms -> vm.update { it.copy(audioDelayMs = snapAudioDelay(ms)) } }
    // Gap between closing one live stream and opening the next (UHF-style); Off by default for snappiness.
    val zapOff = stringResource(R.string.settings_channel_zap_delay_off)
    SliderRow(
        stringResource(R.string.settings_channel_zap_delay),
        settings.channelZapDelayMs.toFloat(),
        CHANNEL_ZAP_DELAY_RANGE,
        CHANNEL_ZAP_DELAY_STEPS,
        label = { ms -> channelZapDelayLabel(ms.roundToInt(), zapOff) },
    ) { ms -> vm.update { it.copy(channelZapDelayMs = ChannelZapDelay.snap(ms.roundToInt())) } }
    if (!isTelevision()) {
        SwitchRow(
            stringResource(R.string.settings_channel_zap_haptic),
            settings.channelZapHaptic,
            stringResource(R.string.settings_channel_zap_haptic_summary),
        ) { on -> vm.update { it.copy(channelZapHaptic = on) } }
    }
    // Phones and tablets almost never have tunnelled decoders, so the switch shows on Android TV only.
    if (TvHome.isTv(LocalContext.current)) {
        SwitchRow(
            stringResource(R.string.settings_tunneled_playback),
            settings.tunneledPlayback,
            stringResource(R.string.settings_tunneled_playback_summary),
        ) { on -> vm.update { it.copy(tunneledPlayback = on) } }
    }
    if (!isTelevision()) {
        SwitchRow(
            stringResource(R.string.settings_gestures),
            settings.playerGestures,
            stringResource(R.string.settings_gestures_summary),
        ) { on -> vm.update { it.copy(playerGestures = on) } }
    }
    SwitchRow(
        stringResource(R.string.settings_vod_scrub_preview),
        settings.vodScrubPreview,
        stringResource(R.string.settings_vod_scrub_preview_summary),
    ) { on -> vm.update { it.copy(vodScrubPreview = on) } }
    ChoiceRow(
        stringResource(R.string.settings_controls_timeout),
        listOf(2_000, 3_000, 5_000, 8_000),
        settings.controlsTimeoutMs,
        label = { ms -> pluralStringResource(R.plurals.seconds, ms / 1000, ms / 1000) },
    ) { ms -> vm.update { it.copy(controlsTimeoutMs = ms) } }
    ChoiceRow(
        stringResource(R.string.settings_seek_back),
        listOf(5_000L, 10_000L, 15_000L, 30_000L),
        settings.seekBackMs,
        label = { ms -> pluralStringResource(R.plurals.seconds, (ms / 1000).toInt(), (ms / 1000).toInt()) },
    ) { ms -> vm.update { it.copy(seekBackMs = ms) } }
    ChoiceRow(
        stringResource(R.string.settings_seek_forward),
        listOf(10_000L, 15_000L, 30_000L, 60_000L),
        settings.seekForwardMs,
        label = { ms -> pluralStringResource(R.plurals.seconds, (ms / 1000).toInt(), (ms / 1000).toInt()) },
    ) { ms -> vm.update { it.copy(seekForwardMs = ms) } }
    val historyCleared by vm.historyCleared.collectAsStateWithLifecycle()
    SettingRow(
        stringResource(R.string.settings_clear_history),
        if (historyCleared) stringResource(R.string.settings_history_cleared) else null,
        onClick = vm::clearHistory,
    )
    SubtitleSettings(settings, vm::update)
}

/** Sound earlier (negative) or later than the picture, in milliseconds (±50 ms stops). */
private val AUDIO_DELAY_RANGE = -500f..500f

/** Material steps between the ends: (−500…500) at 50 ms is 21 stops → 19 notches. */
private const val AUDIO_DELAY_STEPS = 19

private const val AUDIO_DELAY_STEP_MS = 50

/** Channel zapping delay: Off…2 s at 250 ms (9 stops → 7 notches). */
private val CHANNEL_ZAP_DELAY_RANGE = 0f..2_000f

private const val CHANNEL_ZAP_DELAY_STEPS = 7

/** Nearest 50 ms stop inside [AUDIO_DELAY_RANGE]. */
internal fun snapAudioDelay(ms: Float): Int = ((ms / AUDIO_DELAY_STEP_MS).roundToInt() * AUDIO_DELAY_STEP_MS).coerceIn(
    AUDIO_DELAY_RANGE.start.roundToInt(),
    AUDIO_DELAY_RANGE.endInclusive.roundToInt(),
)

private fun audioDelayLabel(
    ms: Int,
    off: String,
    earlier: String,
    later: String,
): String = when {
    ms < 0 -> earlier.format(-ms)
    ms > 0 -> later.format(ms)
    else -> off
}

internal fun channelZapDelayLabel(
    ms: Int,
    off: String,
): String = when (val snapped = ChannelZapDelay.snap(ms)) {
    0 -> off
    250 -> "0.25 s"
    500 -> "0.5 s"
    750 -> "0.75 s"
    1_000 -> "1 s"
    1_500 -> "1.5 s"
    2_000 -> "2 s"
    else -> "$snapped ms"
}

private fun bufferLabel(mode: BufferMode): Int = when (mode) {
    BufferMode.FAST_START -> R.string.buffer_fast
    BufferMode.BALANCED -> R.string.buffer_balanced
    BufferMode.SMOOTH -> R.string.buffer_smooth
}

private fun liveBufferPaceLabel(pace: LiveBufferPace): Int = when (pace) {
    LiveBufferPace.WAIT -> R.string.live_buffer_wait
    LiveBufferPace.SLOW_DOWN -> R.string.live_buffer_slow_down
}
