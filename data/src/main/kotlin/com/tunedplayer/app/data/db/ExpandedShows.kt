package com.tunedplayer.app.data.db

/** Only opened shows need a read during an API refresh. Never retain the whole episode catalogue. */
class ExpandedShows(
    private val dao: ShowDao,
) {
    // One snapshot per import, shared by lazy M3U partitioning and API replay.
    private var snapshot: Set<String>? = null

    suspend fun keys(): Set<String> = snapshot ?: dao.fetchedShowKeys().toSet().also { snapshot = it }

    suspend fun replay(
        key: String,
        add: suspend (ItemEntity) -> Unit,
    ): Boolean {
        if (key !in keys()) return false
        var offset = 0
        do {
            val rows = dao.fetchedPage(key, PAGE, offset)
            rows.forEach { add(it) }
            offset += rows.size
        } while (rows.size == PAGE)
        return offset != 0
    }

    private companion object {
        private const val PAGE = 500
    }
}
