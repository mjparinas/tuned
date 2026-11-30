package com.tunedplayer.app.core

/**
 * M3U (and Xtream M3U) shows collapsed to one stand-in until opened, like [XtreamApi.STAND_IN] for the JSON API
 * (docs/decisions/speed.md › lazy M3U episodes). Episodes live in `deferred_episodes` until the show is opened or
 * Settings loads them all.
 */
object M3uShow {
    const val STAND_IN = "m3u-show:"

    /** Link for a collapsed show; [showKey] is [Episodes.showKey]. */
    fun standInUrl(showKey: String): String = STAND_IN + showKey

    /** The show key of a stand-in row, or null for a real stream. */
    fun standInKey(url: String): String? = url.takeIf { it.startsWith(STAND_IN) }?.removePrefix(STAND_IN)

    /** Stable id for the stand-in row, keyed only on the show so refreshes keep the same favourite/history target. */
    fun standInId(showKey: String): Long = StableId.fnv64("m3u-show|$showKey")

    /**
     * One stand-in playlist entry built from the first episode of a show (name, group, logo, region, adult, order).
     */
    fun standIn(
        from: PlaylistEntry,
        showKey: String,
        showName: String,
    ): PlaylistEntry = from.copy(
        name = showName,
        url = standInUrl(showKey),
        kind = ContentKind.SERIES,
        episode = EpisodeInfo(showName, 0, 0),
    )
}
