package com.tunedplayer.app.data.db

import com.tunedplayer.app.core.StandIns
import org.junit.Assert.assertTrue
import org.junit.Test

class DaoQueriesTest {
    @Test
    fun notStandInSqlCoversEveryStandInPrefix() {
        for (prefix in StandIns.PREFIXES) {
            assertTrue(
                "NOT_STAND_IN is missing $prefix",
                NOT_STAND_IN.contains("url NOT LIKE '$prefix%'"),
            )
        }
    }
}
