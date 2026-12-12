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

/** Room 31 adds Live TV group merges and member rows for undo. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class GroupMergesMigrationTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()

    @Test
    fun migration30To31CreatesMergeTables() {
        val helper =
            FrameworkSQLiteOpenHelperFactory().create(
                SupportSQLiteOpenHelper.Configuration
                    .builder(context)
                    .name("group-merges")
                    .callback(
                        object : SupportSQLiteOpenHelper.Callback(30) {
                            override fun onCreate(db: SupportSQLiteDatabase) = Unit

                            override fun onUpgrade(
                                db: SupportSQLiteDatabase,
                                oldVersion: Int,
                                newVersion: Int,
                            ) = Unit
                        },
                    ).build(),
            )
        val sql = helper.writableDatabase
        TunedDatabase.MIGRATION_30_31.migrate(sql)
        sql.query("SELECT name FROM sqlite_master WHERE type='table' AND name='group_merges'").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals("group_merges", c.getString(0))
        }
        sql.query("SELECT name FROM sqlite_master WHERE type='table' AND name='group_merge_members'").use { c ->
            assertTrue(c.moveToFirst())
        }
        helper.close()
        context.deleteDatabase("group-merges")
    }
}
