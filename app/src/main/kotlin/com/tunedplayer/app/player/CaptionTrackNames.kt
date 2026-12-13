package com.tunedplayer.app.player

import android.content.res.Resources
import androidx.annotation.OptIn
import androidx.media3.common.Format
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.DefaultTrackNameProvider
import androidx.media3.ui.TrackNameProvider
import com.tunedplayer.app.R
import androidx.media3.ui.R as Media3R

/**
 * CC list labels: Media3's language/role name, with PGS / VobSub / DVB appended so an image track is
 * obvious when the same language also has a text track. Media3's built-in CC popup hard-codes
 * [DefaultTrackNameProvider], so Tuned opens its own picker with this provider ([CaptionButtons]).
 */
@OptIn(UnstableApi::class)
internal class CaptionTrackNames(
    private val resources: Resources,
    private val inner: TrackNameProvider = DefaultTrackNameProvider(resources),
) : TrackNameProvider {
    override fun getTrackName(format: Format): String {
        val base = inner.getTrackName(format)
        val kind = BitmapSubtitles.formatName(format) ?: return base
        val unknown = resources.getString(Media3R.string.exo_track_unknown)
        if (base.isEmpty() || base == unknown) return kind
        return resources.getString(R.string.caption_track_with_format, base, kind)
    }
}
