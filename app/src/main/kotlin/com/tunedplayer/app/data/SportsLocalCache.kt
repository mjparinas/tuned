package com.tunedplayer.app.data

import com.tunedplayer.app.core.SharedSports
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File

/**
 * On-device schedules, scores and badges so Live events survives a process death without re-asking ESPN
 * (docs/decisions/events.md). Tuned's shared cache and ESPN still fill misses; this is the local layer between
 * process memory and the network.
 */
class SportsLocalCache(
    private val file: File,
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val lock = Mutex()
    private var loaded = false

    /** Loads [file] into [into] once per process. Safe to call every enrich. */
    suspend fun loadInto(into: MutableMap<String, SharedSports.Row>) = lock.withLock {
        if (loaded) return@withLock
        loaded = true
        withContext(Dispatchers.IO) {
            attempt(TAG, "Couldn't read the sports cache") {
                if (!file.exists()) return@attempt
                val rows = json.decodeFromString(Disk.serializer(), file.readText()).rows.map { it.toRow() }
                for (row in rows) into.putIfAbsent(row.key, row)
                AppLog.i(TAG) { "Loaded ${rows.size} sports rows from the device" }
            }
        }
    }

    /** Rewrites [file] with the rows still worth keeping. */
    suspend fun save(
        rows: Map<String, SharedSports.Row>,
        keepMs: (SharedSports.Row) -> Long,
        now: Long,
    ) = lock.withLock {
        withContext(Dispatchers.IO) {
            attempt(TAG, "Couldn't save the sports cache") {
                val kept =
                    rows.values
                        .filter { now - it.fetchedAt < keepMs(it) }
                        .sortedBy { it.key }
                        .take(MAX_ROWS)
                val text = json.encodeToString(Disk.serializer(), Disk(kept.map { it.toDisk() }))
                val parent = file.parentFile
                if (parent != null && !parent.exists()) parent.mkdirs()
                val tmp = File(file.parentFile, "${file.name}.tmp")
                tmp.writeText(text)
                if (!tmp.renameTo(file)) {
                    file.writeText(text)
                    tmp.delete()
                }
            }
        }
    }

    fun clear() {
        loaded = false
        file.delete()
        File(file.parentFile, "${file.name}.tmp").delete()
    }

    private fun SharedSports.Row.toDisk() = DiskRow(
        key = key,
        found = found,
        fetchedAt = fetchedAt,
        sportsDbEventId = sportsDbEventId,
        league = league,
        season = season,
        homeTeam = homeTeam,
        awayTeam = awayTeam,
        homeBadge = homeBadge,
        awayBadge = awayBadge,
        startTime = startTime,
        startTimeUtc = startTimeUtc,
        venue = venue,
        thumb = thumb,
        sport = sport,
        homeScore = homeScore,
        awayScore = awayScore,
        scoreState = scoreState,
    )

    private fun DiskRow.toRow() = SharedSports.Row(
        key = key,
        found = found,
        fetchedAt = fetchedAt,
        sportsDbEventId = sportsDbEventId,
        league = league,
        season = season,
        homeTeam = homeTeam,
        awayTeam = awayTeam,
        homeBadge = homeBadge,
        awayBadge = awayBadge,
        startTime = startTime,
        startTimeUtc = startTimeUtc,
        venue = venue,
        thumb = thumb,
        sport = sport,
        homeScore = homeScore,
        awayScore = awayScore,
        scoreState = scoreState,
    )

    @Serializable
    private data class Disk(
        val rows: List<DiskRow> = emptyList(),
    )

    @Serializable
    private data class DiskRow(
        val key: String,
        val found: Boolean,
        val fetchedAt: Long,
        val sportsDbEventId: String? = null,
        val league: String? = null,
        val season: String? = null,
        val homeTeam: String? = null,
        val awayTeam: String? = null,
        val homeBadge: String? = null,
        val awayBadge: String? = null,
        val startTime: String? = null,
        val startTimeUtc: String? = null,
        val venue: String? = null,
        val thumb: String? = null,
        val sport: String? = null,
        val homeScore: String? = null,
        val awayScore: String? = null,
        val scoreState: String? = null,
    )

    companion object {
        const val TAG = "SportsDisk"
        const val FILE = "sportsdb-cache.json"

        /** Cap so a huge guide cannot grow the file without bound. */
        const val MAX_ROWS = 500
    }
}
