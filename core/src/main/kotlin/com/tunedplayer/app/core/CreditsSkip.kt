package com.tunedplayer.app.core

/**
 * Skip credits (Melvin, 2026-12-05). IPTV servers don't mark where an episode's credits start, so Tuned offers a
 * "Skip credits" button for the last part of an episode that has a next one, and starts the next episode. It shows for
 * the length set in Settings, and learns each show's real one: going to the next episode by hand with between
 * [MIN_LENGTH_MS] and [MAX_LENGTH_MS] left is remembered as how long that show's credits run.
 */
object CreditsSkip {
    /** With less than this left, skipping would barely move and a press of Next says nothing about the credits. */
    const val MIN_LENGTH_MS = 10_000L

    /** The longest credits Tuned believes; leaving earlier than this is giving up on the episode, not skipping credits. */
    const val MAX_LENGTH_MS = 5 * 60_000L

    /** The button hides just before the end, when the next episode is about to start anyway. */
    const val LATE_MS = 3_000L

    /** Credits never count as more than this share of an episode, so a short clip isn't all credits. */
    private const val MAX_SHARE = 4

    /**
     * Learned credits are kept in the same small store, and the same part of the account backup, as learned intros
     * ([IntroSkip.encode]), under this prefix. A show key is letters, digits and spaces ([Search.normalize]), so no
     * show's intro can share a key with it, and devices on an older version carry the entry along untouched.
     */
    const val KEY_PREFIX = "credits|"

    fun key(showKey: String): String = KEY_PREFIX + showKey

    /**
     * How long before the end the button shows: the show's learned length, otherwise [defaultMs] (0 turns the button
     * off), and never more than a quarter of the episode. Null when there is nothing to offer.
     */
    fun length(
        learnedMs: Long?,
        defaultMs: Long,
        durationMs: Long,
    ): Long? {
        if (defaultMs <= 0 || durationMs <= 0) return null
        val length = learnedMs?.takeIf { it in MIN_LENGTH_MS..MAX_LENGTH_MS } ?: defaultMs
        return minOf(length, durationMs / MAX_SHARE)
    }

    fun showButton(
        positionMs: Long,
        durationMs: Long,
        lengthMs: Long?,
    ): Boolean {
        if (lengthMs == null || durationMs <= 0) return false
        val left = durationMs - positionMs
        return left <= lengthMs && left > LATE_MS
    }

    /**
     * Going to the next episode by hand at [positionMs] of [durationMs], read as how long the credits are, or null when
     * it doesn't look like skipping them (too early, or right at the end).
     */
    fun learn(
        positionMs: Long,
        durationMs: Long,
    ): Long? {
        if (durationMs <= 0) return null
        val left = durationMs - positionMs
        return left.takeIf { it in MIN_LENGTH_MS..minOf(MAX_LENGTH_MS, durationMs / MAX_SHARE) }
    }

    fun encode(lengthMs: Long): String = IntroSkip.encode(IntroSkip.Intro(0, lengthMs))

    fun decode(text: String?): Long? = IntroSkip.decode(text)?.takeIf { it.startMs == 0L }?.endMs
}
