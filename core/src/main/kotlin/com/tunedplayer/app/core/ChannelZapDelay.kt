package com.tunedplayer.app.core

/**
 * Pause between closing one live stream and opening the next (UHF-style "Channel zapping delay"), for providers that
 * still count a connection for a moment after hang-up. Off (0) by default so zapping stays snappy; still one connection
 * either way ([docs/decisions/scope.md](scope)).
 */
object ChannelZapDelay {
    /** Off, then 0.25 s steps up to 2 s — the values Settings › Playback offers. */
    val CHOICES: List<Int> = listOf(0, 250, 500, 750, 1_000, 1_500, 2_000)

    /** Nearest offered stop; unknown values from an older build snap rather than reset to Off. */
    fun snap(ms: Int): Int = CHOICES.minByOrNull { kotlin.math.abs(it - ms) } ?: 0

    /** One step left (−1) or right (+1) through [CHOICES], stopping at the ends (TV remote on the stepper). */
    fun step(
        currentMs: Int,
        by: Int,
    ): Int {
        val at = CHOICES.indexOf(snap(currentMs)).coerceAtLeast(0)
        return CHOICES[(at + by).coerceIn(0, CHOICES.lastIndex)]
    }
}
