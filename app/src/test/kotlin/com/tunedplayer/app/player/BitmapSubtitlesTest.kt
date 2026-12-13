package com.tunedplayer.app.player

import android.app.Activity
import androidx.annotation.OptIn
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.extractor.text.DefaultSubtitleParserFactory
import androidx.media3.ui.DefaultTrackNameProvider
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Image captions (PGS / VobSub / DVB) Media3 already parses; Tuned names them in the CC list. */
@OptIn(UnstableApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class BitmapSubtitlesTest {
    private val parsers = SubtitleTiming().parsers
    private val media3 = DefaultSubtitleParserFactory()

    @Test
    fun recognizesBitmapMimes() {
        assertTrue(BitmapSubtitles.isBitmap(MimeTypes.APPLICATION_PGS))
        assertTrue(BitmapSubtitles.isBitmap(MimeTypes.APPLICATION_VOBSUB))
        assertTrue(BitmapSubtitles.isBitmap(MimeTypes.APPLICATION_DVBSUBS))
        assertFalse(BitmapSubtitles.isBitmap(MimeTypes.APPLICATION_SUBRIP))
        assertFalse(BitmapSubtitles.isBitmap(MimeTypes.TEXT_VTT))
        assertFalse(BitmapSubtitles.isBitmap(null))
    }

    @Test
    fun formatNamesAreTechnicalLabels() {
        assertEquals("PGS", BitmapSubtitles.formatName(MimeTypes.APPLICATION_PGS))
        assertEquals("VobSub", BitmapSubtitles.formatName(MimeTypes.APPLICATION_VOBSUB))
        assertEquals("DVB", BitmapSubtitles.formatName(MimeTypes.APPLICATION_DVBSUBS))
        assertNull(BitmapSubtitles.formatName(MimeTypes.APPLICATION_SUBRIP))
    }

    @Test
    fun tunedParsersSupportTheSameBitmapFormatsAsMedia3() {
        for (mime in BitmapSubtitles.MIMES) {
            val format = format(mime, language = "en")
            assertTrue(media3.supportsFormat(format), mime)
            assertTrue(parsers.supportsFormat(format), mime)
        }
    }

    @Test
    fun ccLabelAppendsBitmapFormatBesideLanguage() {
        val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
        val names = CaptionTrackNames(activity.resources)
        val french = format(MimeTypes.APPLICATION_PGS, language = "fr")
        val expected =
            activity.getString(
                com.tunedplayer.app.R.string.caption_track_with_format,
                DefaultTrackNameProvider(activity.resources).getTrackName(french),
                "PGS",
            )
        assertEquals(expected, names.getTrackName(french))
    }

    @Test
    fun ccLabelIsJustTheFormatWhenLanguageIsMissing() {
        val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
        val names = CaptionTrackNames(activity.resources)
        assertEquals("VobSub", names.getTrackName(format(MimeTypes.APPLICATION_VOBSUB)))
        assertEquals("DVB", names.getTrackName(format(MimeTypes.APPLICATION_DVBSUBS)))
    }

    private fun format(
        mime: String,
        language: String? = null,
    ): Format = Format
        .Builder()
        .setSampleMimeType(mime)
        .setLanguage(language)
        .build()
}
