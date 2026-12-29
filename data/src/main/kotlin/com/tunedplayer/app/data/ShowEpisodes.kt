package com.tunedplayer.app.data

import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Episodes
import com.tunedplayer.app.core.M3uShow
import com.tunedplayer.app.core.MediaServer
import com.tunedplayer.app.core.PlaylistEntry
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.StableId
import com.tunedplayer.app.core.Stalker
import com.tunedplayer.app.core.TitleSort
import com.tunedplayer.app.core.XtreamApi
import com.tunedplayer.app.core.XtreamCompactUrl
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ItemTags
import com.tunedplayer.app.data.db.ShowCoverEntity
import com.tunedplayer.app.data.db.ShowGroups
import com.tunedplayer.app.data.db.TunedDatabase
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient

/**
 * Expands a show's stand-in the first time it is opened: Xtream API, portal, media server, or deferred M3U episodes.
 * Kept beside [SyncRepository] so that class stays under detekt's size limits.
 */
internal class ShowEpisodes(
    private val db: TunedDatabase,
    private val http: OkHttpClient,
    private val currentLogin: () -> Credentials?,
    private val settings: SettingsRepository,
    private val stalker: StalkerLinks,
    private val mediaSync: MediaServerSync,
) {
    suspend fun loadShow(showKey: String) {
        val rows = db.items().episodesNow(showKey)
        when {
            rows.any { Stalker.standIn(it.url) != null } -> {
                rows.first { Stalker.standIn(it.url) != null }.let { loadPortalShow(showKey, it) }
            }

            rows.any { MediaServer.standIn(it.url) != null } -> {
                mediaSync.loadShow(showKey, rows.first { MediaServer.standIn(it.url) != null })
            }

            rows.any { M3uShow.standInKey(it.url) != null } -> {
                loadDeferredShow(showKey, rows.first { M3uShow.standInKey(it.url) != null })
            }

            else -> {
                loadXtreamShow(showKey, rows)
            }
        }
    }

    private suspend fun loadXtreamShow(
        showKey: String,
        rows: List<ItemEntity>,
    ) {
        val standIn = rows.firstOrNull { XtreamApi.standInId(it.url) != null } ?: return
        val seriesId = XtreamApi.standInId(standIn.url) ?: return
        val login = currentLogin() ?: return
        val episodes =
            XtreamImport(http, login, userAgent())
                .episodes(seriesId, standIn.showName ?: standIn.name, standIn.groupName, standIn.logo, standIn.sortOrder)
                .map { it.toItemRow(login) }
        if (episodes.isEmpty()) return
        standIn.logo?.takeIf { it.isNotBlank() }?.let { db.shows().saveCovers(listOf(ShowCoverEntity(showKey, it))) }
        db.shows().replaceStandIn(standIn.id, episodes)
        db.deferred().deleteShow(showKey)
        ShowGroups.update(db, showKey)
    }

    private suspend fun loadDeferredShow(
        showKey: String,
        standIn: ItemEntity,
    ) {
        val n = db.deferred().expandInto(showKey, standIn.id, db.shows())
        if (n == 0) return
        standIn.logo?.takeIf { it.isNotBlank() }?.let { db.shows().saveCovers(listOf(ShowCoverEntity(showKey, it))) }
        ShowGroups.update(db, showKey)
    }

    /** Expands every deferred show into `items` (Settings › Load all episodes). */
    suspend fun loadAllDeferred(onProgress: (done: Int, total: Int) -> Unit = { _, _ -> }): Int {
        val keys = db.deferred().showKeys()
        if (keys.isEmpty()) return 0
        var done = 0
        var episodes = 0
        for (key in keys) {
            val standIn = db.items().episodesNow(key).firstOrNull { M3uShow.standInKey(it.url) != null }
            if (standIn != null) {
                episodes += db.deferred().expandInto(key, standIn.id, db.shows())
            } else {
                db.deferred().deleteShow(key)
            }
            done++
            onProgress(done, keys.size)
        }
        ShowGroups.rebuild(db)
        return episodes
    }

    private suspend fun loadPortalShow(
        showKey: String,
        standIn: ItemEntity,
    ) {
        val show = Stalker.standIn(standIn.url) ?: return
        val login = currentLogin()?.takeIf { it.kind == Credentials.Kind.Stalker } ?: return
        val seasons = withContext(Dispatchers.IO) { stalker.portal(login).seasons(show.type, show.id) }
        val name = standIn.showName ?: standIn.name
        var order = standIn.sortOrder
        val episodes =
            if (seasons.isNotEmpty()) {
                seasons.flatMapIndexed { index, season ->
                    val number = Stalker.seasonNumber(season.name, index)
                    season.episodes.map { ep ->
                        Stalker.episode(show.type, show.id, name, standIn.groupName, standIn.logo, season.cmd, number, ep, order++)
                    }
                }
            } else {
                val cmd = show.cmd ?: return
                show.episodes.map { ep -> Stalker.episode(show.type, show.id, name, standIn.groupName, standIn.logo, cmd, 1, ep, order++) }
            }
        if (episodes.isEmpty()) return
        standIn.logo?.takeIf { it.isNotBlank() }?.let { db.shows().saveCovers(listOf(ShowCoverEntity(showKey, it))) }
        db.shows().replaceStandIn(standIn.id, episodes.map { it.toItemRow() })
        db.deferred().deleteShow(showKey)
        ShowGroups.update(db, showKey)
    }

    private suspend fun userAgent(): String? = settings.settings
        .first()
        .userAgent
        .ifBlank { null }
}

/** A playlist entry as the row the cache keeps (shared by import and show expand). */
internal fun PlaylistEntry.toItemRow(login: Credentials? = null): ItemEntity {
    val ep = episode
    val storedUrl =
        if (login?.kind == Credentials.Kind.Xtream) {
            XtreamCompactUrl.compact(url, login.server, login.username, login.password) ?: url
        } else {
            url
        }
    return ItemEntity(
        id = StableId.of(this),
        kind = kind.code,
        name = name,
        searchName = Search.indexText(name),
        groupName = group,
        region = region,
        adult = adult,
        logo = logo,
        url = storedUrl,
        tvgId = tvgId,
        showKey = ep?.let { Episodes.showKey(it.showName) },
        showName = ep?.showName,
        season = ep?.season,
        episode = ep?.episode,
        sortOrder = order,
        added = added,
        year = if (kind == ContentKind.LIVE) null else year ?: TitleSort.yearInName(ep?.showName ?: name),
        rating = rating,
        sortTitle = if (kind == ContentKind.LIVE) "" else TitleSort.title(ep?.showName ?: name),
        // Tags read the normalized name, not the joined search forms stored beside it.
        tags = ItemTags.of(kind.code, name, group, Search.normalize(name)),
    )
}
