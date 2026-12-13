package com.tunedplayer.app.ui.browse

import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.KidsContent
import com.tunedplayer.app.core.RegionLanguages
import com.tunedplayer.app.core.Regions
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.TitleSort
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.QuickLists
import com.tunedplayer.app.data.db.QuickQuery
import com.tunedplayer.app.data.db.RegionCount
import com.tunedplayer.app.data.db.ShowSummary
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.data.hiddenCountries
import com.tunedplayer.app.data.hiddenKeys
import com.tunedplayer.app.diagnostics.launchSafely
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.withTimeoutOrNull

/** Movies list for the language chip and the other browse filters. */
internal fun movieList(
    q: Query,
    order: TitleSort.Order,
    langs: List<String>,
    genreMask: Int,
): QuickQuery<ItemEntity> = QuickLists.titles(
    order,
    ContentKind.MOVIE.code,
    q.hidden,
    q.adult,
    (q.filter as? Filter.Group)?.name.takeIf { q.search.isEmpty() },
    q.filter == Filter.Favourites,
    q.search,
    Search.match(q.search),
    (q.filter as? Filter.OwnList)?.id ?: 0,
    langs,
    genreMask,
)

/** Shows list for the language chip: per-show table when nothing narrows it, else episodes. */
internal fun showList(
    shows: ShowsQuery,
    langs: List<String>,
): QuickQuery<ShowSummary> {
    val (q, order, favs) = shows
    val group = (q.filter as? Filter.Group)?.name
    return if (q.search.isEmpty() && q.filter != Filter.Favourites) {
        QuickLists.showsTab(order, q.hidden, q.adult, group, shows.flat, langs, shows.genreMask)
    } else {
        QuickLists.shows(
            order,
            q.hidden,
            q.adult,
            group.takeIf { q.search.isEmpty() },
            q.filter == Filter.Favourites,
            q.search,
            Search.match(q.search),
            favs,
            langs,
            shows.genreMask,
        )
    }
}

/**
 * Movies/Shows language chips for [BrowseViewModel]: sticky per profile, regions warmed from the region index
 * (docs/decisions/playlist.md › Language-first browse).
 */
@OptIn(ExperimentalCoroutinesApi::class)
internal class TitleLanguageBrowse(
    private val scope: CoroutineScope,
    private val db: TunedDatabase,
    private val settings: StateFlow<AppSettings?>,
) {
    private val languages = mutableMapOf<ContentKind, MutableStateFlow<LivePlace.Language?>>()
    private val regionFlows = mutableMapOf<ContentKind, StateFlow<List<RegionCount>>>()

    fun language(kind: ContentKind): MutableStateFlow<LivePlace.Language?> = languages.getOrPut(kind) { MutableStateFlow(null) }

    fun regions(kind: ContentKind): StateFlow<List<RegionCount>> = regionFlows.getOrPut(kind) {
        settings
            .map { s ->
                val hidden = s?.hiddenCountries().orEmpty()
                val visible = (s?.seenRegions.orEmpty() - hidden).filter { it != Regions.NONE }.sorted()
                val groups =
                    s
                        ?.hiddenGroups
                        .orEmpty()
                        .sorted()
                        .toList()
                val kids = listOfNotNull(KidsContent.HIDDEN_KEY.takeIf { s?.kidsProfile == true })
                val keys = s?.hiddenKeys().orEmpty()
                TitleRegionsQuery(visible, groups, kids, keys, s?.showAdult ?: false)
            }.distinctUntilChanged()
            .flatMapLatest { q ->
                val dao = db.liveFilters()
                if (q.visible.isNotEmpty()) {
                    dao.titleRegions(kind.code, q.visible, q.groups.ifEmpty { listOf("") }, q.kids, q.adult)
                } else {
                    dao.titleRegionsFallback(kind.code, q.keys, q.adult)
                }
            }.stateIn(scope, SharingStarted.WhileSubscribed(5_000), emptyList())
    }

    fun restore(saved: SavedFilters) {
        language(ContentKind.MOVIE).value = saved.language(ContentKind.MOVIE)
        language(ContentKind.SERIES).value = saved.language(ContentKind.SERIES)
        forgetIfGone(ContentKind.MOVIE, saved.language(ContentKind.MOVIE))
        forgetIfGone(ContentKind.SERIES, saved.language(ContentKind.SERIES))
    }

    fun map(): Map<ContentKind, LivePlace.Language> = buildMap {
        language(ContentKind.MOVIE).value?.let { put(ContentKind.MOVIE, it) }
        language(ContentKind.SERIES).value?.let { put(ContentKind.SERIES, it) }
    }

    /** A saved language whose tags are gone from the playlist (or no longer offered) is cleared. */
    private fun forgetIfGone(
        kind: ContentKind,
        chosen: LivePlace.Language?,
    ) {
        if (chosen == null) return
        scope.launchSafely("TitleLanguageBrowse") {
            val found = withTimeoutOrNull(GONE_WAIT_MS) { regions(kind).first { it.isNotEmpty() } } ?: return@launchSafely
            val offered = RegionLanguages.group(found.map { it.region }).any { it.first == chosen.code }
            if (!offered && language(kind).value?.code == chosen.code) language(kind).value = null
        }
    }

    private data class TitleRegionsQuery(
        val visible: List<String>,
        val groups: List<String>,
        val kids: List<String>,
        val keys: List<String>,
        val adult: Boolean,
    )

    private companion object {
        const val GONE_WAIT_MS = 15_000L
    }
}
