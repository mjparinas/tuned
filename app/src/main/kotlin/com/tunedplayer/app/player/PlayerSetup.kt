package com.tunedplayer.app.player

import android.content.Context
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.LoadControl
import androidx.media3.exoplayer.SeekParameters
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.MediaSource
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.extractor.text.SubtitleParser
import androidx.media3.extractor.ts.DefaultTsPayloadReaderFactory
import com.tunedplayer.app.core.LanguagePriority
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.BufferMode
import kotlin.math.min

/**
 * The parts of the player that come straight from Settings: buffering, track choices and sound. Kept out of
 * [PlayerActivity] so it only puts them together.
 */
@OptIn(UnstableApi::class)
internal object PlayerSetup {
    /**
     * TS streams from IPTV servers often start on a non-IDR frame; these flags start them sooner. Constant-bitrate
     * seeking lets indexless VOD streams (such as `.ts` episodes) jump straight to a resume position instead of
     * scanning from the start.
     */
    fun extractors(): DefaultExtractorsFactory = DefaultExtractorsFactory()
        .setTsExtractorFlags(
            DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES or DefaultTsPayloadReaderFactory.FLAG_DETECT_ACCESS_UNITS,
        ).setConstantBitrateSeekingEnabled(true)

    /** Media sources with Tuned's capped load retries ([TunedLoadErrorPolicy]) so refused answers don't storm. */
    fun mediaSources(
        dataSource: DataSource.Factory,
        subtitleParsers: SubtitleParser.Factory,
    ): MediaSource.Factory = DefaultMediaSourceFactory(dataSource, extractors())
        .setSubtitleParserFactory(subtitleParsers)
        .setLoadErrorHandlingPolicy(TunedLoadErrorPolicy())

    /**
     * On-demand resume and scrubbing jump to the nearest keyframe at or before the target instead of [SeekParameters.EXACT],
     * which otherwise downloads and decodes-to-discard up to a full GOP (5–10 s of video) before showing the first frame.
     */
    fun seekParameters(live: Boolean): SeekParameters = if (live) SeekParameters.DEFAULT else SeekParameters.PREVIOUS_SYNC

    /**
     * [live] keeps the person's buffer start as chosen. Films and episodes (especially Continue watching) already wait
     * on a mid-file seek, so they start once Fast start's amount is buffered and then fill up to the usual min/max.
     */
    fun loadControl(
        settings: AppSettings,
        live: Boolean = true,
    ): LoadControl {
        val buffer = settings.buffer
        val startMs = if (live) buffer.startMs else min(buffer.startMs, BufferMode.FAST_START.startMs)
        // After a mid-playback stall, wait for StallBuffer's refill target (Balanced/Smooth longer than Fast start)
        // so playback doesn't resume with a 1–2 s cushion and stutter again.
        val afterMs = StallBuffer.Policy.afterRebufferMs(buffer)
        return DefaultLoadControl
            .Builder()
            .setBufferDurationsMs(buffer.minMs, buffer.maxMs, startMs, afterMs)
            .setPrioritizeTimeOverSizeThresholds(true)
            .build()
    }

    fun trackSelector(
        context: Context,
        settings: AppSettings,
    ): DefaultTrackSelector {
        val captions = settings.captions
        val audio = LanguagePriority.preferredCodes(settings.audioLanguages)
        val text = LanguagePriority.preferredCodes(captions.languages)
        return DefaultTrackSelector(context).apply {
            setParameters(
                buildUponParameters()
                    .also { it.preferAudio(audio).preferText(text) }
                    .setSelectUndeterminedTextLanguage(true)
                    .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, !captions.enabled)
                    // Android TV: the TV's video hardware keeps picture and sound together. Media3 uses it only
                    // when the TV's decoders for both the picture and the sound support it, and plays as usual otherwise.
                    .setTunnelingEnabled(settings.tunneledPlayback),
            )
        }
    }

    val audio: AudioAttributes =
        AudioAttributes
            .Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
            .build()

    /**
     * Media3 only offers a vararg preferred-language API. The Settings menu caps the list, so a fixed arity covers
     * every choice without a spread.
     */
    private fun DefaultTrackSelector.Parameters.Builder.preferAudio(codes: List<String>): DefaultTrackSelector.Parameters.Builder =
        when (codes.size) {
            0 -> setPreferredAudioLanguage(null)
            1 -> setPreferredAudioLanguage(codes[0])
            2 -> setPreferredAudioLanguages(codes[0], codes[1])
            3 -> setPreferredAudioLanguages(codes[0], codes[1], codes[2])
            4 -> setPreferredAudioLanguages(codes[0], codes[1], codes[2], codes[3])
            else -> setPreferredAudioLanguages(codes[0], codes[1], codes[2], codes[3], codes[4])
        }

    private fun DefaultTrackSelector.Parameters.Builder.preferText(codes: List<String>): DefaultTrackSelector.Parameters.Builder =
        when (codes.size) {
            0 -> setPreferredTextLanguage(null)
            1 -> setPreferredTextLanguage(codes[0])
            2 -> setPreferredTextLanguages(codes[0], codes[1])
            3 -> setPreferredTextLanguages(codes[0], codes[1], codes[2])
            4 -> setPreferredTextLanguages(codes[0], codes[1], codes[2], codes[3])
            else -> setPreferredTextLanguages(codes[0], codes[1], codes[2], codes[3], codes[4])
        }
}
