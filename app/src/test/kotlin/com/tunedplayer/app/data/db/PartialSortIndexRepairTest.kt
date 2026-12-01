package com.tunedplayer.app.data.db

import android.content.Context
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.sqlite.db.SupportSQLiteOpenHelper
import androidx.sqlite.db.framework.FrameworkSQLiteOpenHelperFactory
import androidx.test.core.app.ApplicationProvider
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * 2.28.0's Room 28 migration created partial live/movies indexes that [ItemEntity] does not declare, so Room rejected
 * the schema after SQLite had already committed them. Room 29 drops those indexes so a large cache opens again.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PartialSortIndexRepairTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()

    @Test
    fun migration28To29DropsThePartialSortIndexes() {
        val helper =
            FrameworkSQLiteOpenHelperFactory().create(
                SupportSQLiteOpenHelper.Configuration
                    .builder(context)
                    .name("partial-sort-index-repair")
                    .callback(
                        object : SupportSQLiteOpenHelper.Callback(28) {
                            override fun onCreate(db: SupportSQLiteDatabase) {
                                db.execSQL(
                                    "CREATE TABLE items (id INTEGER NOT NULL, kind INTEGER NOT NULL, " +
                                        "sortOrder INTEGER NOT NULL, added INTEGER NOT NULL DEFAULT 0, year INTEGER, " +
                                        "topRating REAL, sortTitle TEXT NOT NULL DEFAULT '', PRIMARY KEY(id))",
                                )
                                db.execSQL(
                                    "CREATE INDEX index_items_live_sortOrder ON items (sortOrder) WHERE kind = 0",
                                )
                                db.execSQL(
                                    "CREATE INDEX index_items_movies_added ON items (added DESC, sortOrder) WHERE kind = 1",
                                )
                                db.execSQL(
                                    "CREATE INDEX index_items_movies_year ON items (year DESC, sortOrder) WHERE kind = 1",
                                )
                                db.execSQL(
                                    "CREATE INDEX index_items_movies_topRating ON items (topRating DESC, sortOrder) WHERE kind = 1",
                                )
                                db.execSQL(
                                    "CREATE INDEX index_items_movies_sortTitle ON items (sortTitle, sortOrder) WHERE kind = 1",
                                )
                            }

                            override fun onUpgrade(
                                db: SupportSQLiteDatabase,
                                oldVersion: Int,
                                newVersion: Int,
                            ) = Unit
                        },
                    ).build(),
            )
        val sql = helper.writableDatabase
        for (name in TunedDatabase.PARTIAL_SORT_INDEXES) assertTrue(indexExists(sql, name), name)
        TunedDatabase.MIGRATION_28_29.migrate(sql)
        for (name in TunedDatabase.PARTIAL_SORT_INDEXES) assertFalse(indexExists(sql, name), name)
        helper.close()
        context.deleteDatabase("partial-sort-index-repair")
    }

    @Test
    fun migration27To28NoLongerCreatesPartialSortIndexes() {
        val helper =
            FrameworkSQLiteOpenHelperFactory().create(
                SupportSQLiteOpenHelper.Configuration
                    .builder(context)
                    .name("partial-sort-index-avoid")
                    .callback(
                        object : SupportSQLiteOpenHelper.Callback(27) {
                            override fun onCreate(db: SupportSQLiteDatabase) {
                                db.execSQL(
                                    "CREATE TABLE programmes (id INTEGER NOT NULL, channelId TEXT NOT NULL, " +
                                        "title TEXT NOT NULL, description TEXT, start INTEGER NOT NULL, " +
                                        "stop INTEGER NOT NULL, PRIMARY KEY(id))",
                                )
                                db.execSQL("INSERT INTO programmes VALUES (1, 'a', 'Show', 'synopsis', 0, 1)")
                            }

                            override fun onUpgrade(
                                db: SupportSQLiteDatabase,
                                oldVersion: Int,
                                newVersion: Int,
                            ) = Unit
                        },
                    ).build(),
            )
        val sql = helper.writableDatabase
        TunedDatabase.MIGRATION_27_28.migrate(sql)
        for (name in TunedDatabase.PARTIAL_SORT_INDEXES) assertFalse(indexExists(sql, name), name)
        sql.query("SELECT description FROM programmes").use { c ->
            assertTrue(c.moveToFirst())
            assertTrue(c.isNull(0))
        }
        helper.close()
        context.deleteDatabase("partial-sort-index-avoid")
    }

    private fun indexExists(
        db: SupportSQLiteDatabase,
        name: String,
    ): Boolean = db.query("SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?", arrayOf(name)).use { it.moveToFirst() }
}
