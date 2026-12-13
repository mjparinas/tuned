package com.tunedplayer.app.data

import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import com.tunedplayer.app.data.db.ChannelWithNow
import com.tunedplayer.app.data.db.GuideHit
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ItemTags
import com.tunedplayer.app.data.db.ShowSummary

/**
 * Search everything over another playlist's on-device copy ([PlaylistCache]), without loading it into Room. Same word
 * matching as the live catalogue (`items_fts` / `programmes_fts`), with the usual hide filters. Favourites and watched
 * marks stay with the active playlist — copies have neither table.
 */
object CachedPlaylistSearch {
    data class Found(
        val channels: List<ChannelWithNow> = emptyList(),
        val movies: List<ItemEntity> = emptyList(),
        val shows: List<ShowSummary> = emptyList(),
        val guide: List<GuideHit> = emptyList(),
    )

    @Suppress("LongParameterList") // Same filters and section flags as Search everything's active Room read.
    fun search(
        snap: SQLiteDatabase,
        match: String,
        now: Long,
        hidden: List<String>,
        adult: Boolean,
        limit: Int,
        guideLimit: Int,
        wantLive: Boolean,
        wantMovies: Boolean,
        wantShows: Boolean,
        wantGuide: Boolean,
    ): Found {
        if (match.isEmpty()) return Found()
        val keys = hidden.ifEmpty { listOf(NOTHING) }
        return Found(
            channels = if (wantLive) channels(snap, match, now, keys, adult, limit) else emptyList(),
            movies = if (wantMovies) movies(snap, match, keys, adult, limit) else emptyList(),
            shows = if (wantShows) shows(snap, match, keys, adult, limit) else emptyList(),
            guide = if (wantGuide) guide(snap, match, now, keys, adult, guideLimit) else emptyList(),
        )
    }

    private fun channels(
        snap: SQLiteDatabase,
        match: String,
        now: Long,
        keys: List<String>,
        adult: Boolean,
        limit: Int,
    ): List<ChannelWithNow> {
        val filter = itemFilter(keys)
        val args = mutableListOf<Any>()
        args.addAll(listOf(now, now))
        repeat(filter.uses) { args.addAll(keys) }
        args.add(if (adult) 1 else 0)
        repeat(filter.kidsUses) { args.addAll(keys) }
        args.addAll(listOf(match, match, now, now, now, limit))
        val sql =
            """
            SELECT i.id, i.name, i.logo, i.groupName, i.tvgId, i.number,
                p.title AS nowTitle, p.start AS nowStart, p.stop AS nowStop
            FROM items i
            LEFT JOIN programmes p ON p.rowid = (
                SELECT rowid FROM programmes WHERE channelId = i.tvgId AND start <= ? AND stop > ? ORDER BY start DESC LIMIT 1
            )
            WHERE ${filter.sql}
                AND (i.id IN (SELECT docid FROM items_fts WHERE items_fts MATCH ?) OR i.tvgId IN (
                    SELECT channelId FROM programmes
                    WHERE rowid IN (SELECT docid FROM programmes_fts WHERE programmes_fts MATCH ?)
                        AND start > ? - $DAY AND start < ? + $HOUR AND stop > ?
                ))
            ORDER BY i.sortOrder
            LIMIT ?
            """.trimIndent()
        return snap.rawQuery(sql, args.strings()).use { c ->
            buildList {
                while (c.moveToNext()) {
                    add(
                        ChannelWithNow(
                            id = c.getLong(0),
                            name = c.getString(1),
                            logo = c.nullableString(2),
                            groupName = c.getString(3),
                            tvgId = c.nullableString(4),
                            number = c.getInt(5),
                            nowTitle = c.nullableString(6),
                            nowStart = c.nullableLong(7),
                            nowStop = c.nullableLong(8),
                            favourite = false,
                        ),
                    )
                }
            }
        }
    }

    private fun movies(
        snap: SQLiteDatabase,
        match: String,
        keys: List<String>,
        adult: Boolean,
        limit: Int,
    ): List<ItemEntity> {
        val filter = itemFilter(keys, kind = 1)
        val args = mutableListOf<Any>()
        repeat(filter.uses) { args.addAll(keys) }
        args.add(if (adult) 1 else 0)
        repeat(filter.kidsUses) { args.addAll(keys) }
        args.addAll(listOf(match, limit))
        val sql =
            """
            SELECT i.id, i.kind, i.name, i.searchName, i.groupName, i.region, i.adult, i.logo, i.url, i.tvgId,
                i.showKey, i.showName, i.season, i.episode, i.sortOrder, i.number, i.added, i.year, i.rating,
                i.sortTitle, i.topRating, i.tags
            FROM items i
            WHERE ${filter.sql}
                AND i.id IN (SELECT docid FROM items_fts WHERE items_fts MATCH ?)
            ORDER BY i.sortOrder
            LIMIT ?
            """.trimIndent()
        return snap.rawQuery(sql, args.strings()).use { c -> buildList { while (c.moveToNext()) add(c.item()) } }
    }

    private fun shows(
        snap: SQLiteDatabase,
        match: String,
        keys: List<String>,
        adult: Boolean,
        limit: Int,
    ): List<ShowSummary> {
        val filter = itemFilter(keys, kind = 2)
        val args = mutableListOf<Any>()
        repeat(filter.uses) { args.addAll(keys) }
        args.add(if (adult) 1 else 0)
        repeat(filter.kidsUses) { args.addAll(keys) }
        args.addAll(listOf(match, limit))
        val sql =
            """
            SELECT showKey, MIN(showName) AS showName, MAX(logo) AS logo, MIN(groupName) AS groupName, COUNT(*) AS episodes
            FROM items i
            WHERE i.showKey IS NOT NULL AND ${filter.sql}
                AND i.id IN (SELECT docid FROM items_fts WHERE items_fts MATCH ?)
            GROUP BY showKey
            ORDER BY MIN(sortOrder)
            LIMIT ?
            """.trimIndent()
        return snap.rawQuery(sql, args.strings()).use { c ->
            buildList {
                while (c.moveToNext()) {
                    add(
                        ShowSummary(
                            showKey = c.getString(0),
                            showName = c.getString(1),
                            logo = c.nullableString(2),
                            groupName = c.getString(3),
                            episodes = c.getInt(4),
                            newEpisodes = 0,
                        ),
                    )
                }
            }
        }
    }

    private fun guide(
        snap: SQLiteDatabase,
        match: String,
        now: Long,
        keys: List<String>,
        adult: Boolean,
        limit: Int,
    ): List<GuideHit> {
        val filter = itemFilter(keys, kind = 0)
        val args = mutableListOf<Any>()
        repeat(filter.uses) { args.addAll(keys) }
        args.add(if (adult) 1 else 0)
        repeat(filter.kidsUses) { args.addAll(keys) }
        args.addAll(listOf(match, now, now + WEEK, limit))
        val sql =
            """
            SELECT p.rowid AS rowId, p.channelId AS channelId, p.start AS start, p.stop AS stop, p.title AS title,
                c.id AS itemId, c.name AS channelName, c.logo AS logo
            FROM programmes p
            JOIN items c ON c.id = (
                SELECT i.id FROM items i
                WHERE i.tvgId = p.channelId AND ${filter.sql}
                ORDER BY i.sortOrder
                LIMIT 1
            )
            WHERE p.rowid IN (SELECT docid FROM programmes_fts WHERE programmes_fts MATCH ?) AND p.stop > ? AND p.start < ?
            ORDER BY p.start, c.sortOrder
            LIMIT ?
            """.trimIndent()
        return snap.rawQuery(sql, args.strings()).use { c ->
            buildList {
                while (c.moveToNext()) {
                    add(
                        GuideHit(
                            rowId = c.getLong(0),
                            channelId = c.getString(1),
                            start = c.getLong(2),
                            stop = c.getLong(3),
                            title = c.getString(4),
                            itemId = c.getLong(5),
                            channelName = c.getString(6),
                            logo = c.nullableString(7),
                        ),
                    )
                }
            }
        }
    }

    private class Filter(
        val sql: String,
        val uses: Int,
        val kidsUses: Int,
    )

    /** Same hide rules as Live TV / catalogue search, with positional `?` lists. */
    private fun itemFilter(
        keys: List<String>,
        kind: Int? = 0,
    ): Filter {
        val marks = keys.joinToString { "?" }
        val kindSql = if (kind == null) "1" else "i.kind = $kind"
        val before =
            "$kindSql AND COALESCE(i.region, 'none') NOT IN ($marks) AND ('g:' || i.kind || ':' || i.groupName) NOT IN ($marks) " +
                "AND NOT ('scan:dead' IN ($marks) AND i.id IN (SELECT itemId FROM channel_scan WHERE hidden = 1)) " +
                "AND NOT ('247' IN ($marks) AND (i.tags & ${ItemTags.ROUND_THE_CLOCK}) != 0) " +
                "AND NOT ('placeholder' IN ($marks) AND (i.tags & ${ItemTags.PLACEHOLDER}) != 0) " +
                "AND (? OR i.adult = 0) "
        val kids = "AND NOT ('kids' IN ($marks) AND (i.tags & ${ItemTags.KIDS}) = 0)"
        return Filter(before + kids, uses = 5, kidsUses = 1)
    }

    private fun Cursor.item(): ItemEntity = ItemEntity(
        id = getLong(0),
        kind = getInt(1),
        name = getString(2),
        searchName = getString(3),
        groupName = getString(4),
        region = nullableString(5),
        adult = getInt(6) != 0,
        logo = nullableString(7),
        url = getString(8),
        tvgId = nullableString(9),
        showKey = nullableString(10),
        showName = nullableString(11),
        season = nullableInt(12),
        episode = nullableInt(13),
        sortOrder = getInt(14),
        number = getInt(15),
        added = getLong(16),
        year = nullableInt(17),
        rating = if (isNull(18)) null else getDouble(18),
        sortTitle = getString(19).orEmpty(),
        topRating = if (isNull(20)) null else getDouble(20),
        tags = getInt(21),
    )

    private fun Cursor.nullableString(i: Int): String? = if (isNull(i)) null else getString(i)

    private fun Cursor.nullableLong(i: Int): Long? = if (isNull(i)) null else getLong(i)

    private fun Cursor.nullableInt(i: Int): Int? = if (isNull(i)) null else getInt(i)

    private fun List<Any>.strings(): Array<String> = map { it.toString() }.toTypedArray()

    private const val NOTHING = "\u0000"
    private const val WEEK = 7L * 24 * 60 * 60 * 1000
    private const val DAY = 24L * 60 * 60 * 1000
    private const val HOUR = 60L * 60 * 1000
}
