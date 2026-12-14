package com.tunedplayer.app.core

import java.time.Instant
import java.time.ZoneId

/**
 * For you's "Channels for this time of day" shelf (docs/decisions/home.md): live channels that have a guide programme
 * on now, drawn from favourites, recent and other on-now live (playlist order), labelled by the local daypart. Cache
 * and Room only — never opens a stream.
 */
object TimeOfDayChannels {
    /** How many channels the shelf keeps, matching the other For you rows. */
    const val LIMIT = 20

    /**
     * Local daypart for the shelf title ("On now this evening"). Hours are wall-clock in the zone [bucketAt] uses:
     * morning 5–11, afternoon 12–16, evening 17–21, late 22–4.
     */
    enum class Bucket {
        MORNING,
        AFTERNOON,
        EVENING,
        LATE,
    }

    /** The daypart for a local hour-of-day (0–23). Out-of-range hours fall through to [Bucket.LATE]. */
    fun bucket(hour: Int): Bucket = when (hour) {
        in 5..11 -> Bucket.MORNING
        in 12..16 -> Bucket.AFTERNOON
        in 17..21 -> Bucket.EVENING
        else -> Bucket.LATE
    }

    /** Daypart at [nowMs] in [zone] (device local by default). */
    fun bucketAt(
        nowMs: Long,
        zone: ZoneId = ZoneId.systemDefault(),
    ): Bucket = bucket(Instant.ofEpochMilli(nowMs).atZone(zone).hour)

    /**
     * Up to [limit] channels that are on now: favourites first, then recent, then [popular] (other live with a
     * programme on now), each id once. Rows that fail [onNow] are skipped so a channel without guide stays out.
     */
    fun <T> pick(
        favourites: List<T>,
        recent: List<T>,
        popular: List<T>,
        id: (T) -> Long,
        onNow: (T) -> Boolean,
        limit: Int = LIMIT,
    ): List<T> {
        if (limit <= 0) return emptyList()
        val out = ArrayList<T>(limit.coerceAtMost(LIMIT))
        val seen = HashSet<Long>()

        fun take(rows: List<T>) {
            for (row in rows) {
                if (out.size >= limit) return
                if (!onNow(row)) continue
                val key = id(row)
                if (!seen.add(key)) continue
                out += row
            }
        }
        take(favourites)
        take(recent)
        take(popular)
        return out
    }
}
