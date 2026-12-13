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

/**
 * Room 32 keeps each title's TMDB genres for the genre filters: films and shows start with none (0), and TMDB answers
 * kept before it have none known (null), so the filters ask again.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class GenreMaskMigrationTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()

    @Test
    fun migration31To32AddsTheGenreMasks() {
        val helper =
            FrameworkSQLiteOpenHelperFactory().create(
                SupportSQLiteOpenHelper.Configuration
                    .builder(context)
                    .name("genre-mask")
                    .callback(
                        object : SupportSQLiteOpenHelper.Callback(31) {
                            override fun onCreate(db: SupportSQLiteDatabase) {
                                db.execSQL("CREATE TABLE items (id INTEGER NOT NULL, name TEXT NOT NULL, PRIMARY KEY(id))")
                                db.execSQL(
                                    "CREATE TABLE show_groups (rowId INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, showName TEXT NOT NULL)",
                                )
                                db.execSQL("CREATE TABLE metadata (cacheKey TEXT NOT NULL, title TEXT NOT NULL, PRIMARY KEY(cacheKey))")
                                db.execSQL("INSERT INTO items VALUES (1, 'Toy Raid')")
                                db.execSQL("INSERT INTO show_groups (showName) VALUES ('Space Squad')")
                                db.execSQL("INSERT INTO metadata VALUES ('movie|Toy Raid', 'Toy Raid')")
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
        TunedDatabase.MIGRATION_31_32.migrate(sql)
        sql.query("SELECT genreMask FROM items").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(0, c.getInt(0))
        }
        sql.query("SELECT genreMask FROM show_groups").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(0, c.getInt(0))
        }
        sql.query("SELECT genreMask FROM metadata").use { c ->
            assertTrue(c.moveToFirst())
            assertTrue(c.isNull(0))
        }
        helper.close()
        context.deleteDatabase("genre-mask")
    }
}
