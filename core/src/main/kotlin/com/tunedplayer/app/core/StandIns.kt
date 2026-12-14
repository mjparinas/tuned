package com.tunedplayer.app.core

/**
 * Stand-in URL prefixes used for show rows whose episodes haven't been fetched or expanded yet. Kept in one place so
 * Kotlin checks ([isStandIn]) and SQLite filters (`NOT_STAND_IN` in `DaoQueries.kt`) stay in sync.
 */
object StandIns {
    const val M3U_SHOW = M3uShow.STAND_IN
    const val XTREAM_SERIES = XtreamApi.STAND_IN
    const val STALKER_SHOW = Stalker.SHOW
    const val PLEX_SHOW = "plex-show:"
    const val JELLYFIN_SHOW = "jellyfin-show:"
    const val EMBY_SHOW = "emby-show:"
    const val TUNED_CATALOG = "tuned-catalog:"

    /** Every stand-in prefix. Keep in step with `NOT_STAND_IN` in `DaoQueries.kt`. */
    val PREFIXES: List<String> =
        listOf(
            M3U_SHOW,
            XTREAM_SERIES,
            STALKER_SHOW,
            PLEX_SHOW,
            JELLYFIN_SHOW,
            EMBY_SHOW,
            TUNED_CATALOG,
        )

    /** True when [url] is a stand-in row for an unexpanded show rather than a playable stream link. */
    fun isStandIn(url: String): Boolean = PREFIXES.any { url.startsWith(it) }
}
