package com.tunedplayer.app.data

import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.yield

/**
 * Shared batch TMDB lookup runner for [TitleRatings] and [TitleGenres]: holds the single-flight [Mutex], publishes
 * [progress], looks up titles [AT_ONCE] at a time, backs off on 429s, retries a mixed chunk briefly before skipping
 * titles that refuse to answer (so a flaky title never freezes the bar mid-count), and applies results to SQLite
 * periodically and on finish — only for titles that answered since the last apply, so a huge catalogue is not
 * rewritten every few seconds.
 */
internal class MetadataBatchFiller(
    private val tag: String,
    private val lookupError: String,
    private val stopLabel: String,
    private val applyNames: suspend (names: List<String>, tv: Boolean) -> Unit,
    private val ask: suspend (name: String, tv: Boolean) -> RatingAsk,
    private val nowMs: () -> Long = System::currentTimeMillis,
    private val sleep: suspend (Long) -> Unit = { delay(it) },
) {
    private val running = MutableStateFlow<TitleRatings.Progress?>(null)

    /** The lookup under way, or null. */
    val progress: StateFlow<TitleRatings.Progress?> = running.asStateFlow()

    private val lock = Mutex()

    /**
     * Runs [prepare] under the single-flight lock (publishing a preparing state at once), then looks up every title
     * [prepare] returns. [prepare] may call `reportTotal` once the count is known so long pre-steps show progress.
     */
    suspend fun run(
        tv: Boolean,
        prepare: suspend (reportTotal: (Int) -> Unit) -> List<String>,
    ) = lock.withLock {
        val startedAt = nowMs()
        // Feedback at once: applying cached answers and listing unasked titles can take minutes on a huge library
        // (Melvin, 2026-11-29: Top rated on a TV showed nothing while that ran).
        running.value = TitleRatings.Progress(tv, done = 0, total = 0, startedAt)
        // Let collectors (and the screen) see the preparing state before a fast count overwrites it.
        yield()
        try {
            val names =
                prepare { total ->
                    running.value = TitleRatings.Progress(tv, done = 0, total = total, startedAt)
                }
            if (names.isEmpty()) return@withLock
            lookUp(names, tv, startedAt)
        } finally {
            running.value = null
        }
    }

    private suspend fun lookUp(
        names: List<String>,
        tv: Boolean,
        startedAt: Long,
    ) {
        var done = 0
        var failedInARow = 0
        var rateLimitedInARow = 0
        var applied = startedAt
        val dirty = ArrayList<String>()
        running.value = TitleRatings.Progress(tv, 0, names.size, startedAt)
        var index = 0
        while (index < names.size) {
            val end = minOf(index + AT_ONCE, names.size)
            val chunk = names.subList(index, end)
            val results =
                coroutineScope {
                    chunk
                        .map { name ->
                            async {
                                attempt(tag, lookupError) { ask(name, tv) }.getOrDefault(RatingAsk.FAILED)
                            }
                        }.awaitAll()
                }
            val rateLimited = results.any { it == RatingAsk.RATE_LIMITED }
            val allAnswered = results.all { it == RatingAsk.ANSWERED }
            val anyAnswered = results.any { it == RatingAsk.ANSWERED }

            fun noteAnswered() {
                for (i in chunk.indices) {
                    if (results[i] == RatingAsk.ANSWERED) dirty += chunk[i]
                }
            }
            when {
                allAnswered -> {
                    failedInARow = 0
                    rateLimitedInARow = 0
                    noteAnswered()
                    index = end
                    done = index
                    running.value = TitleRatings.Progress(tv, done, names.size, startedAt)
                }

                rateLimited -> {
                    // TMDB said slow down: wait longer each time, and retry the same titles (cached ones skip).
                    rateLimitedInARow++
                    failedInARow = 0
                    val wait = rateLimitWaitMs(rateLimitedInARow)
                    AppLog.i(tag) {
                        "TMDB rate-limited; waiting ${wait / 1_000}s then resume at $done of ${names.size}"
                    }
                    sleep(wait)
                }

                anyAnswered -> {
                    // Some landed, some failed: retry the chunk briefly so a flaky title can catch up. Without a
                    // give-up here a mixed chunk spins forever (answered titles stay ANSWERED from cache, the rest
                    // keep FAILED) and the bar freezes mid-count — e.g. 570 of 576 on the last six shows.
                    failedInARow++
                    rateLimitedInARow = 0
                    if (failedInARow >= GIVE_UP_AFTER) {
                        val skipped = results.count { it == RatingAsk.FAILED }
                        AppLog.i(tag) {
                            "Skipping $skipped title(s) that aren't answering; resume at $end of ${names.size}"
                        }
                        noteAnswered()
                        index = end
                        done = index
                        running.value = TitleRatings.Progress(tv, done, names.size, startedAt)
                        failedInARow = 0
                    } else {
                        sleep(RETRY_CHUNK_MS)
                    }
                }

                else -> {
                    // Offline, or TMDB down without a 429: wait a little, and stop after a few tries rather than spin.
                    failedInARow++
                    rateLimitedInARow = 0
                    if (failedInARow >= GIVE_UP_AFTER) {
                        AppLog.i(tag) { "TMDB isn't answering; $stopLabel stop at $done of ${names.size}" }
                        break
                    }
                    sleep(BACK_OFF_MS)
                }
            }
            // The list updates as answers land, every few seconds rather than with each one, so it doesn't jump.
            val now = nowMs()
            if (dirty.isNotEmpty() && now - applied >= APPLY_EVERY_MS) {
                applyNames(dirty.toList(), tv)
                dirty.clear()
                applied = now
            }
        }
        if (dirty.isNotEmpty()) applyNames(dirty, tv)
    }

    companion object {
        /** Lookups at once: well inside TMDB's limit of about 40 a second. */
        const val AT_ONCE = 6
        const val APPLY_EVERY_MS = 4_000L
        const val BACK_OFF_MS = 5_000L
        const val RETRY_CHUNK_MS = 1_000L
        const val GIVE_UP_AFTER = 3

        /** First wait after a 429; doubles each time up to [RATE_LIMIT_WAIT_MAX_MS]. */
        const val RATE_LIMIT_WAIT_MS = 30_000L
        const val RATE_LIMIT_WAIT_MAX_MS = 5 * 60_000L

        /** 30s, 60s, 120s, 240s, then 5 min while the screen stays open. */
        fun rateLimitWaitMs(streak: Int): Long {
            val shift = (streak - 1).coerceIn(0, 4)
            val wait = RATE_LIMIT_WAIT_MS shl shift
            return minOf(wait, RATE_LIMIT_WAIT_MAX_MS)
        }
    }
}
