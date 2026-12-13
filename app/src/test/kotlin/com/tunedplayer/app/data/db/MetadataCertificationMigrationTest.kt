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
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Room 33 keeps TMDB's age rating with a page's details; rows saved before it keep everything and have none yet. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class MetadataCertificationMigrationTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()

    @Test
    fun migration32To33AddsAnEmptyCertificationColumn() {
        val helper =
            FrameworkSQLiteOpenHelperFactory().create(
                SupportSQLiteOpenHelper.Configuration
                    .builder(context)
                    .name("metadata-certification")
                    .callback(
                        object : SupportSQLiteOpenHelper.Callback(32) {
                            override fun onCreate(db: SupportSQLiteDatabase) {
                                db.execSQL(
                                    "CREATE TABLE metadata (cacheKey TEXT NOT NULL, found INTEGER NOT NULL, " +
                                        "full INTEGER NOT NULL, tmdbId INTEGER NOT NULL, title TEXT NOT NULL, year TEXT, " +
                                        "overview TEXT, rating REAL, poster TEXT, " +
                                        "backdrop TEXT, genres TEXT NOT NULL, runtime TEXT, cast TEXT NOT NULL, trailer TEXT, " +
                                        "fetchedAt INTEGER NOT NULL, logo TEXT, tomatoMeter INTEGER, popcornMeter INTEGER, " +
                                        "imdbRating REAL, imdbVotes INTEGER, scoresFetchedAt INTEGER, PRIMARY KEY(cacheKey))",
                                )
                                db.execSQL(
                                    "INSERT INTO metadata VALUES ('movie|Paper Boats', 1, 1, 9, 'Paper Boats', '2025', NULL, 7.8, " +
                                        "NULL, NULL, 'Drama', '1h 52m', '', NULL, 1000, NULL, NULL, NULL, NULL, NULL, NULL)",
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
        TunedDatabase.MIGRATION_32_33.migrate(sql)
        sql.query("SELECT title, certification FROM metadata").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals("Paper Boats", c.getString(0))
            assertTrue(c.isNull(1))
        }
        helper.close()
        context.deleteDatabase("metadata-certification")
    }
}
