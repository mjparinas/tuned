package com.tunedplayer.app.data

import androidx.room.withTransaction
import androidx.sqlite.db.SupportSQLiteDatabase
import com.tunedplayer.app.data.db.DatabaseVacuum
import com.tunedplayer.app.data.db.GuideSearchIndex
import com.tunedplayer.app.data.db.ItemTags
import com.tunedplayer.app.data.db.ShowGroups
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.data.db.Upkeep
import com.tunedplayer.app.data.db.offMain
import com.tunedplayer.app.diagnostics.AppLog
import kotlinx.coroutines.sync.withLock

/**
 * Deletes what's currently hidden from the database at once when Don't store what's hidden is on, so Tuned doesn't
 * wait on a full playlist refresh to shrink. The next refresh still filters the same rows out when it inserts
 * ([ImportSkip] / [PlaylistMemo.importKey]).
 */
object HiddenPurge {
    private const val TAG = "HiddenPurge"

    data class Result(
        val items: Int,
        val deferred: Int,
        val programmes: Int,
    ) {
        val total: Int get() = items + deferred + programmes
    }

    /**
     * Removes matching rows from `items`, `deferred_episodes` and orphaned guide programmes. No-op when skip is off or
     * nothing is hidden. Caller should hold the refresh lock so this never races a playlist write.
     */
    suspend fun run(
        db: TunedDatabase,
        prefs: AppSettings,
    ): Result {
        if (!prefs.skipHiddenAtImport) return Result(0, 0, 0)
        val regions = ImportSkip.hiddenRegions(prefs).toList()
        val groups = ImportSkip.hiddenGroups(prefs).toList()
        val hide247 = ImportSkip.hide247(prefs)
        if (regions.isEmpty() && groups.isEmpty() && !hide247) return Result(0, 0, 0)
        val before = DatabaseVacuum.onDiskBytes(db)
        val result =
            offMain {
                val sql = db.openHelper.writableDatabase
                val (where, args) = matchSql(regions, groups, hide247)
                var programmes = 0
                val (items, deferred) =
                    db.withTransaction {
                        val deletedItems = deleteWhere(sql, "items", where, args)
                        val deletedDeferred = deleteWhere(sql, "deferred_episodes", where, args)
                        programmes = deleteOrphanProgrammes(sql)
                        deletedItems to deletedDeferred
                    }
                if (programmes > 0) rebuildGuideSearch(sql)
                Result(items, deferred, programmes)
            }
        if (result.total == 0) {
            AppLog.i(TAG) { "Nothing hidden to purge (database ${DatabaseVacuum.formatBytes(before)})" }
            return result
        }
        ShowGroups.rebuild(db)
        Upkeep.optimize(db)
        AppLog.i(TAG) {
            "Purged hidden: ${result.items} streams, ${result.deferred} deferred episodes, " +
                "${result.programmes} programmes " +
                "(database ${DatabaseVacuum.formatBytes(before)} → ${DatabaseVacuum.formatBytes(DatabaseVacuum.onDiskBytes(db))})"
        }
        return result
    }

    /** WHERE clause matching [ImportSkip.keep] inverted, with bound args for the IN lists. */
    internal fun matchSql(
        regions: List<String>,
        groups: List<String>,
        hide247: Boolean,
    ): Pair<String, Array<Any?>> {
        val clauses = ArrayList<String>(3)
        val args = ArrayList<Any?>()
        if (regions.isNotEmpty()) {
            clauses += "COALESCE(region, 'none') IN (${placeholders(regions.size)})"
            args.addAll(regions)
        }
        if (groups.isNotEmpty()) {
            clauses += "('g:' || kind || ':' || groupName) IN (${placeholders(groups.size)})"
            args.addAll(groups)
        }
        if (hide247) clauses += "(tags & ${ItemTags.ROUND_THE_CLOCK}) != 0"
        check(clauses.isNotEmpty()) { "matchSql needs at least one filter" }
        return clauses.joinToString(" OR ") to args.toTypedArray()
    }

    private fun placeholders(n: Int) = List(n) { "?" }.joinToString(",")

    private fun deleteWhere(
        sql: SupportSQLiteDatabase,
        table: String,
        where: String,
        args: Array<Any?>,
    ): Int {
        val count =
            sql.query("SELECT COUNT(*) FROM $table WHERE $where", args).use { c ->
                if (c.moveToFirst()) c.getInt(0) else 0
            }
        if (count > 0) sql.execSQL("DELETE FROM $table WHERE $where", args)
        return count
    }

    /** Guide rows for live channels no longer in `items`. */
    private fun deleteOrphanProgrammes(sql: SupportSQLiteDatabase): Int {
        val count =
            sql
                .query(
                    "SELECT COUNT(*) FROM programmes WHERE channelId NOT IN " +
                        "(SELECT tvgId FROM items WHERE kind = 0 AND tvgId IS NOT NULL)",
                ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
        if (count == 0) return 0
        sql.execSQL(
            "DELETE FROM programmes WHERE channelId NOT IN " +
                "(SELECT tvgId FROM items WHERE kind = 0 AND tvgId IS NOT NULL)",
        )
        return count
    }

    /**
     * External-content FTS is not trigger-kept; rebuild after programme deletes.
     * Lock order: never inside a DB write lock held by the guide swap.
     */
    private suspend fun rebuildGuideSearch(sql: SupportSQLiteDatabase) {
        GuideSearchIndex.lock.withLock {
            GuideSearchIndex.ensure(sql)
            sql.execSQL("INSERT INTO `${GuideSearchIndex.TABLE}`(`${GuideSearchIndex.TABLE}`) VALUES('rebuild')")
        }
    }
}
