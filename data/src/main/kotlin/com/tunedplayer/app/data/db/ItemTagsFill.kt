package com.tunedplayer.app.data.db

/**
 * One-time catch-up for caches that saved streams before [ItemTags.SPORTY] existed: Live Events used to scan every
 * channel name with GLOBs. After Quiet start, retag live rows once so event queries can read the bit.
 */
object ItemTagsFill {
    /**
     * When no live channel has the sporty bit yet but the catalogue has live rows, rewrite every live row's tags from
     * [ItemTags.SQL]. Idempotent once any sporty channel exists (or the playlist has none).
     */
    suspend fun fillSportyIfMissing(db: TunedDatabase) = offMain {
        val sql = db.openHelper.writableDatabase
        val live =
            sql.query("SELECT COUNT(*) FROM items WHERE kind = 0").use { c ->
                c.moveToFirst()
                c.getLong(0)
            }
        if (live == 0L) return@offMain
        val tagged =
            sql.query("SELECT COUNT(*) FROM items WHERE kind = 0 AND (tags & ${ItemTags.SPORTY}) != 0").use { c ->
                c.moveToFirst()
                c.getLong(0)
            }
        if (tagged > 0L) return@offMain
        sql.execSQL("UPDATE items SET tags = ${ItemTags.SQL} WHERE kind = 0")
    }
}
