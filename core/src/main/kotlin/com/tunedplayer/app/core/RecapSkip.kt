package com.tunedplayer.app.core

import kotlin.math.abs

/**
 * Skip recap. IPTV servers don't mark where a "previously on" segment is, so Tuned offers a "Skip recap" button after
 * the intro window that jumps ahead by the length set in Settings, and learns each show's real recap: a skip forward by
 * hand in the mid-open (after the intro ends, landing within [LEARN_UNTIL_MS]) is remembered as where that show's
 * recap starts and ends. Separate from [IntroSkip] and [CreditsSkip]; the three never share a button at once.
 */
object RecapSkip {
    /** Gap after the intro ends before the button can show, so Skip intro and Skip recap never overlap. */
    const val AFTER_INTRO_MS = 15_000L

    /** A seek that starts later than this isn't mid-open any more. */
    const val LEARN_BEFORE_MS = 8 * 60_000L

    /** Landing later than this isn't a recap (the middle of the episode). */
    const val LEARN_UNTIL_MS = 10 * 60_000L

    const val MIN_JUMP_MS = 10_000L

    /** The longest recap Tuned believes; longer is fast-forwarding through the opening scenes. */
    const val MAX_LENGTH_MS = 3 * 60_000L

    /** The button shows from a little before a learned recap starts. */
    const val EARLY_MS = 15_000L

    /** And hides just before the recap ends, when skipping would barely move. */
    const val LATE_MS = 3_000L

    /** Taps of the skip-forward button a few seconds apart count as one skip. */
    const val CHAIN_MS = 5_000L

    /**
     * Learned recaps are kept in the same small store, and the same part of the account backup, as learned intros
     * ([IntroSkip.encode]), under this prefix. A show key is letters, digits and spaces ([Search.normalize]), so no
     * show's intro or credits can share a key with it, and devices on an older version carry the entry along untouched.
     */
    const val KEY_PREFIX = "recap|"

    fun key(showKey: String): String = KEY_PREFIX + showKey

    /** Where the intro ends for placing the default recap window (learned intro, else Settings' skip-intro length, else 0). */
    fun introEndMs(
        learnedIntro: IntroSkip.Intro?,
        skipIntroMs: Long,
    ): Long = when {
        learnedIntro != null && learnedIntro.endMs - learnedIntro.startMs <= IntroSkip.MAX_LENGTH_MS -> learnedIntro.endMs
        skipIntroMs > 0 -> skipIntroMs
        else -> 0L
    }

    /**
     * The recap to offer: the show's learned one, otherwise from [introEndMs] + [AFTER_INTRO_MS] for [defaultLengthMs]
     * (0 turns the button off). A learned recap longer than [MAX_LENGTH_MS] is ignored.
     */
    fun recap(
        learned: IntroSkip.Intro?,
        defaultLengthMs: Long,
        introEndMs: Long,
    ): IntroSkip.Intro? = when {
        defaultLengthMs <= 0 -> {
            null
        }

        learned != null && learned.endMs - learned.startMs <= MAX_LENGTH_MS -> {
            learned
        }

        else -> {
            val start = introEndMs + AFTER_INTRO_MS
            IntroSkip.Intro(start, start + defaultLengthMs)
        }
    }

    fun showButton(
        positionMs: Long,
        recap: IntroSkip.Intro?,
    ): Boolean = recap != null && positionMs >= recap.startMs - EARLY_MS && positionMs < recap.endMs - LATE_MS

    /**
     * A seek by hand from [fromMs] to [toMs] after the intro, read as the recap it skipped, or null when it doesn't look
     * like one. A seek that starts where [previous] ended extends it.
     */
    fun learn(
        fromMs: Long,
        toMs: Long,
        introEndMs: Long,
        previous: IntroSkip.Intro? = null,
    ): IntroSkip.Intro? {
        if (toMs > LEARN_UNTIL_MS || toMs - fromMs < MIN_JUMP_MS) return null
        val recap =
            when {
                previous != null && abs(fromMs - previous.endMs) <= CHAIN_MS -> IntroSkip.Intro(previous.startMs, toMs)
                fromMs < introEndMs || fromMs > LEARN_BEFORE_MS -> return null
                else -> IntroSkip.Intro(fromMs.coerceAtLeast(introEndMs), toMs)
            }
        return recap.takeIf { it.endMs - it.startMs <= MAX_LENGTH_MS }
    }

    /**
     * One episode's mid-open skips by hand. The first one after the intro ends the button for this episode (the person
     * is past the recap already), and what it teaches is for the show's next episodes. Skips in a row that run past what
     * a recap could be are fast-forwarding, so the episode teaches nothing.
     */
    class Lesson {
        var recap: IntroSkip.Intro? = null
            private set

        var spoiled = false
            private set

        val skipped get() = recap != null || spoiled

        fun seek(
            fromMs: Long,
            toMs: Long,
            introEndMs: Long,
        ): Boolean {
            if (spoiled) return false
            val previous = recap
            val chained = previous != null && abs(fromMs - previous.endMs) <= CHAIN_MS && toMs > fromMs
            val next = learn(fromMs, toMs, introEndMs, previous)
            if (next != null) {
                recap = next
                return true
            }
            if (!chained) return false
            recap = null
            spoiled = true
            return true
        }
    }

    fun encode(recap: IntroSkip.Intro): String = IntroSkip.encode(recap)

    fun decode(text: String?): IntroSkip.Intro? = IntroSkip.decode(text)
}
