package com.tunedplayer.app.data.db

import androidx.room.withTransaction

/**
 * Side-table write for [deferred_episodes] during a playlist import, matching [PlaylistWriter]: a failed refresh
 * leaves the previous deferred rows in place.
 */
class DeferredEpisodesWriter(
    private val db: TunedDatabase,
) {
    private val sql get() = db.openHelper.writableDatabase
    private var active = false

    fun begin() {
        discard()
        sql.execSQL(
            "CREATE TABLE $NEXT (" +
                "`id` INTEGER NOT NULL, `kind` INTEGER NOT NULL, `name` TEXT NOT NULL, `searchName` TEXT NOT NULL, " +
                "`groupName` TEXT NOT NULL, `region` TEXT, `adult` INTEGER NOT NULL, `logo` TEXT, `url` TEXT NOT NULL, " +
                "`tvgId` TEXT, `showKey` TEXT NOT NULL, `showName` TEXT, `season` INTEGER, `episode` INTEGER, " +
                "`sortOrder` INTEGER NOT NULL, `number` INTEGER NOT NULL, `added` INTEGER NOT NULL, `year` INTEGER, " +
                "`rating` REAL, `sortTitle` TEXT NOT NULL, `topRating` REAL, `tags` INTEGER NOT NULL, " +
                "PRIMARY KEY(`id`))",
        )
        active = true
    }

    suspend fun add(batch: List<DeferredEpisodeEntity>) {
        if (!active || batch.isEmpty()) return
        db.withTransaction {
            sql
                .compileStatement(
                    "INSERT OR REPLACE INTO $NEXT (id, kind, name, searchName, groupName, region, adult, logo, url, tvgId, " +
                        "showKey, showName, season, episode, sortOrder, number, added, year, rating, sortTitle, topRating, tags) " +
                        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                ).use { insert ->
                    for (e in batch) {
                        insert.bindLong(1, e.id)
                        insert.bindLong(2, e.kind.toLong())
                        insert.bindString(3, e.name)
                        insert.bindString(4, e.searchName)
                        insert.bindString(5, e.groupName)
                        if (e.region == null) insert.bindNull(6) else insert.bindString(6, e.region)
                        insert.bindLong(7, if (e.adult) 1 else 0)
                        if (e.logo == null) insert.bindNull(8) else insert.bindString(8, e.logo)
                        insert.bindString(9, e.url)
                        if (e.tvgId == null) insert.bindNull(10) else insert.bindString(10, e.tvgId)
                        insert.bindString(11, e.showKey)
                        if (e.showName == null) insert.bindNull(12) else insert.bindString(12, e.showName)
                        if (e.season == null) insert.bindNull(13) else insert.bindLong(13, e.season.toLong())
                        if (e.episode == null) insert.bindNull(14) else insert.bindLong(14, e.episode.toLong())
                        insert.bindLong(15, e.sortOrder.toLong())
                        insert.bindLong(16, e.number.toLong())
                        insert.bindLong(17, e.added)
                        if (e.year == null) insert.bindNull(18) else insert.bindLong(18, e.year.toLong())
                        if (e.rating == null) insert.bindNull(19) else insert.bindDouble(19, e.rating)
                        insert.bindString(20, e.sortTitle)
                        if (e.topRating == null) insert.bindNull(21) else insert.bindDouble(21, e.topRating)
                        insert.bindLong(22, e.tags.toLong())
                        insert.executeInsert()
                        insert.clearBindings()
                    }
                }
        }
    }

    /** Replaces live deferred rows with the side table. */
    fun commit() {
        if (!active) return
        db.runInTransaction {
            sql.execSQL("DELETE FROM deferred_episodes")
            sql.execSQL("INSERT INTO deferred_episodes SELECT * FROM $NEXT")
        }
        discard()
    }

    /** Drops a half-written side table; live deferred rows stay. */
    fun discard() {
        sql.execSQL("DROP TABLE IF EXISTS $NEXT")
        active = false
    }

    /** Clears deferred without a side table (lazy off, or library import that should drop deferred). */
    suspend fun clearLive() {
        db.deferred().deleteAll()
    }

    private companion object {
        const val NEXT = "deferred_episodes_next"
    }
}
