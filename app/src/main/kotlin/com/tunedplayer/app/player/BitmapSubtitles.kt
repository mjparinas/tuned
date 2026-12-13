package com.tunedplayer.app.player

import androidx.annotation.OptIn
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi

/**
 * Image (bitmap) captions carried in the stream: Blu-ray PGS, DVD VobSub and broadcast DVB.
 * Media3's [androidx.media3.extractor.text.DefaultSubtitleParserFactory] already parses them into
 * [androidx.media3.common.text.Cue] bitmaps that [androidx.media3.ui.SubtitleView] draws. Settings ›
 * Captions text style does not restyle those pictures.
 */
@OptIn(UnstableApi::class)
internal object BitmapSubtitles {
    val MIMES =
        setOf(
            MimeTypes.APPLICATION_PGS,
            MimeTypes.APPLICATION_VOBSUB,
            MimeTypes.APPLICATION_DVBSUBS,
        )

    fun isBitmap(mime: String?): Boolean = mime != null && mime in MIMES

    fun isBitmap(format: Format): Boolean = isBitmap(format.sampleMimeType)

    /** Short technical label for the CC list (PGS, VobSub, DVB); null when the track is text. */
    fun formatName(mime: String?): String? = when (mime) {
        MimeTypes.APPLICATION_PGS -> "PGS"
        MimeTypes.APPLICATION_VOBSUB -> "VobSub"
        MimeTypes.APPLICATION_DVBSUBS -> "DVB"
        else -> null
    }

    fun formatName(format: Format): String? = formatName(format.sampleMimeType)
}
