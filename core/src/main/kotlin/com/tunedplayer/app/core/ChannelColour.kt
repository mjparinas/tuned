package com.tunedplayer.app.core

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/**
 * Soft colours for Live TV rows and the guide grid, one per channel. UHF and similar apps pick a muted tone from each
 * logo; Tuned does the same when a logo is on the device, and otherwise uses a hue from the channel's name so the list
 * still has colour (docs/decisions/branding.md). Fills stay dark enough (or light enough) that white or near-black
 * titles keep WCAG AA contrast.
 */
object ChannelColour {
    /** Where the fill is used: a list card, a programme cell, or the empty "no guide" strip. */
    enum class Role {
        ROW,
        ON_NOW,
        UPCOMING,
        PAST,
        EMPTY,
    }

    /**
     * A channel's hue and how colourful it is. [chroma] is the saturation used for fills (clamped); logo extraction
     * may raise it a little when the brand colour is strong.
     */
    data class Swatch(
        val hue: Float,
        val chroma: Float = NAME_CHROMA,
    ) {
        /** Packed ARGB fill for [role] in light or dark theme. */
        fun fill(
            dark: Boolean,
            role: Role,
        ): Int {
            val (saturation, lightness) = tone(dark, role)
            return hslToRgb(hue, saturation, lightness) or OPAQUE
        }

        /** Title colour on [fill]: white on dark fills, near-black on light ones. */
        fun title(
            dark: Boolean,
            role: Role,
        ): Int {
            val (_, lightness) = tone(dark, role)
            return if (lightness < 0.55f) WHITE else INK
        }

        private fun tone(
            dark: Boolean,
            role: Role,
        ): Pair<Float, Float> {
            val base = chroma.coerceIn(MIN_CHROMA, MAX_CHROMA)
            return if (dark) {
                when (role) {
                    Role.ROW, Role.UPCOMING -> base to 0.22f
                    Role.ON_NOW -> (base * 1.08f).coerceAtMost(MAX_CHROMA) to 0.30f
                    Role.PAST -> (base * 0.55f).coerceAtLeast(MIN_CHROMA) to 0.14f
                    Role.EMPTY -> (base * 0.7f).coerceAtLeast(MIN_CHROMA) to 0.17f
                }
            } else {
                when (role) {
                    Role.ROW, Role.UPCOMING -> (base * 0.55f).coerceAtLeast(MIN_CHROMA) to 0.90f
                    Role.ON_NOW -> (base * 0.7f).coerceAtLeast(MIN_CHROMA) to 0.82f
                    Role.PAST -> (base * 0.4f).coerceAtLeast(MIN_CHROMA) to 0.94f
                    Role.EMPTY -> (base * 0.45f).coerceAtLeast(MIN_CHROMA) to 0.92f
                }
            }
        }
    }

    /** Stable colour from the channel's short name when there is no usable logo colour. */
    fun fromName(name: String): Swatch = Swatch(ChannelNames.hue(name).toFloat(), NAME_CHROMA)

    /**
     * Colour from a logo pixel. Near-greys, near-white and near-black are rejected so a white ESPN wordmark on red
     * still yields red rather than white. Null when the sample has no useful chroma.
     */
    fun fromRgb(
        red: Int,
        green: Int,
        blue: Int,
    ): Swatch? {
        val (hue, saturation, lightness) = rgbToHsl(red, green, blue)
        if (saturation < USEFUL_SATURATION) return null
        if (lightness < 0.08f || lightness > 0.92f) return null
        return Swatch(hue, saturation.coerceIn(MIN_CHROMA, MAX_CHROMA))
    }

    /** Relative luminance of a packed ARGB colour (sRGB), for contrast checks. */
    fun luminance(argb: Int): Double {
        fun channel(c: Int): Double {
            val s = c / 255.0
            return if (s <= 0.03928) s / 12.92 else ((s + 0.055) / 1.055).pow(2.4)
        }
        val r = channel((argb shr 16) and 0xFF)
        val g = channel((argb shr 8) and 0xFF)
        val b = channel(argb and 0xFF)
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }

    /** WCAG contrast ratio between two packed ARGB colours. */
    fun contrast(
        a: Int,
        b: Int,
    ): Double {
        val la = luminance(a)
        val lb = luminance(b)
        return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
    }

    internal fun rgbToHsl(
        red: Int,
        green: Int,
        blue: Int,
    ): Triple<Float, Float, Float> {
        val r = red / 255f
        val g = green / 255f
        val b = blue / 255f
        val max = max(r, max(g, b))
        val min = min(r, min(g, b))
        val lightness = (max + min) / 2f
        if (max == min) return Triple(0f, 0f, lightness)
        val delta = max - min
        val saturation = if (lightness > 0.5f) delta / (2f - max - min) else delta / (max + min)
        val hue =
            when (max) {
                r -> ((g - b) / delta + if (g < b) 6f else 0f) / 6f
                g -> ((b - r) / delta + 2f) / 6f
                else -> ((r - g) / delta + 4f) / 6f
            }
        return Triple(hue * 360f, saturation, lightness)
    }

    internal fun hslToRgb(
        hue: Float,
        saturation: Float,
        lightness: Float,
    ): Int {
        if (saturation <= 0f) {
            val grey = (lightness * 255f).toInt().coerceIn(0, 255)
            return (grey shl 16) or (grey shl 8) or grey
        }
        val h = ((hue % 360f) + 360f) % 360f / 360f
        val q = if (lightness < 0.5f) lightness * (1f + saturation) else lightness + saturation - lightness * saturation
        val p = 2f * lightness - q
        val r = (hueToRgb(p, q, h + 1f / 3f) * 255f).toInt().coerceIn(0, 255)
        val g = (hueToRgb(p, q, h) * 255f).toInt().coerceIn(0, 255)
        val b = (hueToRgb(p, q, h - 1f / 3f) * 255f).toInt().coerceIn(0, 255)
        return (r shl 16) or (g shl 8) or b
    }

    private fun hueToRgb(
        p: Float,
        q: Float,
        tIn: Float,
    ): Float {
        var t = tIn
        if (t < 0f) t += 1f
        if (t > 1f) t -= 1f
        return when {
            t < 1f / 6f -> p + (q - p) * 6f * t
            t < 1f / 2f -> q
            t < 2f / 3f -> p + (q - p) * (2f / 3f - t) * 6f
            else -> p
        }
    }

    private const val NAME_CHROMA = 0.38f
    private const val MIN_CHROMA = 0.22f
    private const val MAX_CHROMA = 0.52f
    private const val USEFUL_SATURATION = 0.12f
    private const val OPAQUE = 0xFF000000.toInt()
    private const val WHITE = 0xFFFFFFFF.toInt()
    private const val INK = 0xFF1A1520.toInt()

    /** True when two hues are close enough that a logo sample and the name colour would look the same family. */
    fun sameFamily(
        a: Float,
        b: Float,
    ): Boolean {
        val d = abs(a - b) % 360f
        return min(d, 360f - d) < 25f
    }
}
