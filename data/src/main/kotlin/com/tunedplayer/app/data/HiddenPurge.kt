package com.tunedplayer.app.data

import androidx.room.withTransaction
import androidx.sqlite.db.SupportSQLiteDatabase
import com.tunedplayer.app.data.db.DatabaseVacuum
import com.tunedplayer.app.data.db.GuideSearchIndex
import com.tunedplayer.app.data.db.ItemTags
import com.tunedplayer.app.data.db.ShowGroups
import com.tunedplayer.app.data.db.SqlArgs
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
                val removed =
                    GuideSearchIndex.lock.withLock {
                        db.withTransaction {
                            val items = deleteWhere(sql, "items", where, args)
                            val deferred = deleteWhere(sql, "deferred_episodes", where, args)
                            val programmes = deleteOrphanProgrammes(sql)
                            // SQLite's rebuild would index raw titles, losing accent folding and joined words.
                            if (programmes > 0) GuideSearchIndex.reset(sql)
                            Result(items, deferred, programmes)
                        }
                    }
                if (removed.programmes > 0) GuideSearchIndex.fillIfMissing(db)
                removed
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
    ): Pair<String, Map<String, Any>> {
        val clauses = ArrayList<String>(3)
        val args = mutableMapOf<String, Any>()
        if (regions.isNotEmpty()) {
            clauses += "COALESCE(region, 'none') IN (:regions)"
            args["regions"] = regions
        }
        if (groups.isNotEmpty()) {
            clauses += "('g:' || kind || ':' || groupName) IN (:groups)"
            args["groups"] = groups
        }
        if (hide247) clauses += "(tags & ${ItemTags.ROUND_THE_CLOCK}) != 0"
        check(clauses.isNotEmpty()) { "matchSql needs at least one filter" }
        return clauses.joinToString(" OR ") to args
    }

    private fun deleteWhere(
        sql: SupportSQLiteDatabase,
        table: String,
        where: String,
        args: Map<String, Any>,
    ): Int {
        val count =
            sql.query(SqlArgs.query("SELECT COUNT(*) FROM $table WHERE $where", args)).use { c ->
                if (c.moveToFirst()) c.getInt(0) else 0
            }
        if (count > 0) {
            val (statement, values) = SqlArgs.bind("DELETE FROM $table WHERE $where", args)
            sql.execSQL(statement, values)
        }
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
}
