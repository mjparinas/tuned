package com.tunedplayer.app.player

import androidx.annotation.StringRes
import com.tunedplayer.app.R
import com.tunedplayer.app.core.CastCodecs

/**
 * Why a cast stopped short of a picture, in the person's terms. Same honesty as [PlayerFailure]: short words on the
 * casting screen, with Try again and Stop casting, and the receiver's code only in the log.
 */
internal enum class CastTrouble(
    @param:StringRes val words: Int,
) {
    /** The TV couldn't decode the picture or sound, or said the source isn't supported. */
    Format(R.string.cast_failed_format),

    /** Anything else: a load the TV turned down, a media error without a format code, or no clear reason. */
    Other(R.string.cast_failed),
    ;

    companion object {
        fun of(detailedErrorCode: Int?): CastTrouble = if (CastCodecs.isFormatError(detailedErrorCode)) Format else Other
    }
}
