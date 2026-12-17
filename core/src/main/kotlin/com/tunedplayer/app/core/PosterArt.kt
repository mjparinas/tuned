package com.tunedplayer.app.core

/**
 * How a film's or show's picture fills its 2:3 tile. A real poster is cropped to fill it. A wide still or a square
 * logo sits whole in the middle, because cropping a small logo blew its middle up (Melvin, 2026-11-18). Behind that
 * sharp copy, the same picture is blurred to fill the tile, and the placeholder is not drawn (Melvin, 2026-12-16).
 * A show's card still prefers the show's cover (Melvin, 2026-11-20): TMDB's poster first, then the provider's cover.
 */
object PosterArt {
    /** Pictures this tall or taller (width ÷ height up to 0.8) are posters; 2:3 is 0.67. */
    private const val POSTER_MAX_RATIO = 0.8f

    /** Logos get a little room around them inside the tile. */
    const val LOGO_FILL = 0.8f

    fun isPoster(
        width: Float,
        height: Float,
    ): Boolean = width > 0f && height > 0f && width / height <= POSTER_MAX_RATIO

    /** How a picture sits in its tile. */
    enum class Fit {
        /** A real poster, cropped to fill the tile. */
        CROP,

        /** A show's wide or square picture: sharp, whole, over a blurred fill of itself ([draw]). */
        WHOLE_ON_BACKDROP,

        /** A channel logo filed under films: sharp and centred, over a blurred fill of itself ([draw]). */
        LOGO,
    }

    fun fit(
        width: Float,
        height: Float,
        show: Boolean,
    ): Fit = when {
        isPoster(width, height) -> Fit.CROP
        show -> Fit.WHOLE_ON_BACKDROP
        else -> Fit.LOGO
    }

    /**
     * What a tile paints once the picture's size is known. A cover that fills the tile is one crop, and the placeholder
     * is dropped. A picture that would sit small is that same bitmap twice: a blurred fill, and a sharp copy in the
     * middle. The placeholder is not under either. An unknown size counts as a cover so a loaded picture doesn't keep
     * the placeholder underneath.
     */
    enum class Draw {
        /** Cropped to the tile. The placeholder is not drawn. */
        COVER,

        /** Blurred fill, with the sharp picture whole in the middle. The placeholder is not drawn. */
        BLUR,
    }

    fun draw(
        width: Float,
        height: Float,
        show: Boolean,
    ): Draw = when {
        // NaN compares false with <=, so an unknown size is named on its own and still counts as a cover.
        width <= 0f || height <= 0f || width.isNaN() || height.isNaN() -> Draw.COVER

        fit(width, height, show) == Fit.CROP -> Draw.COVER

        else -> Draw.BLUR
    }

    /** A show card's picture: TMDB's poster when the device knows one, otherwise the provider's cover. */
    fun showCover(
        tmdbPoster: String?,
        providerCover: String?,
    ): String? = tmdbPoster?.takeIf { it.isNotBlank() } ?: providerCover?.takeIf { it.isNotBlank() }

    /**
     * A film or show tile's Coil URL: blank strings are treated as missing so the UI can show the built-in
     * placeholder cover instead of asking Coil to load nothing.
     */
    fun coverUrl(url: String?): String? = url?.takeIf { it.isNotBlank() }
}
