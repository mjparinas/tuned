package com.tunedplayer.app.ui.browse

import com.tunedplayer.app.AppContainer
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.HiddenGroups
import com.tunedplayer.app.core.HomeCarousels
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.TitleMatch
import com.tunedplayer.app.core.Titles
import com.tunedplayer.app.data.db.ItemDao
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.ui.library.FavouriteCard

/** A custom Home carousel ready for Movies / Shows. */
data class CustomBrowseShelf(
    val id: String,
    val title: String,
    val cards: List<FavouriteCard>,
    /** Optional GIF/image cover for a Collection shelf header. */
    val coverUrl: String = "",
)

/**
 * Fills custom Home carousels with playlist matches only (never opens a stream). Lives beside [BrowseViewModel] so
 * that class stays under detekt's size limits. Live-events carousels stay on For you ([ForYouViewModel]).
 */
internal object CustomHomeLoader {
    suspend fun shelves(
        container: AppContainer,
        kind: ContentKind,
        defs: List<HomeCarousels.Carousel>,
        hidden: List<String>,
        adult: Boolean,
    ): List<CustomBrowseShelf> {
        if (defs.isEmpty() || kind == ContentKind.LIVE) return emptyList()
        val items = container.db.items()
        return defs.mapNotNull { def ->
            if (!fits(def, kind)) return@mapNotNull null
            attempt("CustomHome", "Couldn't fill custom Home carousel ${def.id}") {
                val cards = cards(container, def, kind, hidden, adult, items)
                if (cards.isEmpty()) null else CustomBrowseShelf(def.id, def.title, cards, def.coverUrl)
            }.getOrNull()
        }
    }

    private fun fits(
        def: HomeCarousels.Carousel,
        kind: ContentKind,
    ): Boolean = when (def.kind) {
        HomeCarousels.Kind.TRAKT_LIST -> {
            true
        }

        HomeCarousels.Kind.TMDB_DISCOVER -> {
            when (def.media) {
                HomeCarousels.Media.MOVIE -> kind == ContentKind.MOVIE
                HomeCarousels.Media.TV -> kind == ContentKind.SERIES
                HomeCarousels.Media.BOTH -> true
            }
        }

        HomeCarousels.Kind.COLLECTION -> {
            // Own lists hold films (not shows); typed titles can match either tab.
            kind == ContentKind.MOVIE || HomeCarousels.titleLines(def).isNotEmpty()
        }

        HomeCarousels.Kind.LIVE_EVENTS -> {
            false
        }
    }

    private suspend fun cards(
        container: AppContainer,
        def: HomeCarousels.Carousel,
        kind: ContentKind,
        hidden: List<String>,
        adult: Boolean,
        items: ItemDao,
    ): List<FavouriteCard> {
        if (def.kind == HomeCarousels.Kind.LIVE_EVENTS) return emptyList()
        if (def.kind == HomeCarousels.Kind.COLLECTION) {
            return collectionCards(container, def, kind, hidden, adult, items)
        }
        val wanted =
            when (def.kind) {
                HomeCarousels.Kind.TRAKT_LIST -> {
                    container.trakt.listItems(def.traktListId, def.traktUser).orEmpty()
                }

                HomeCarousels.Kind.TMDB_DISCOVER -> {
                    val tv = kind == ContentKind.SERIES
                    val sort =
                        when {
                            tv && def.tmdbSort == "primary_release_date.desc" -> "first_air_date.desc"
                            !tv && def.tmdbSort == "first_air_date.desc" -> "primary_release_date.desc"
                            else -> def.tmdbSort
                        }
                    container.metadata.discoverWanted(tv, sort, def.tmdbLanguage, def.yearFrom, def.yearTo)
                }

                HomeCarousels.Kind.COLLECTION, HomeCarousels.Kind.LIVE_EVENTS -> {
                    emptyList()
                }
            }
        if (wanted.isEmpty()) return emptyList()
        return when (kind) {
            ContentKind.MOVIE -> {
                TitleMatch
                    .pick(wanted, SHELF, { it.id }, { it.name }, { it.year }) { title ->
                        val match = Search.match(title.title)
                        if (match.isEmpty()) emptyList() else items.searchMovies(match, hidden, adult, LOOKUP)
                    }.map { FavouriteCard("m:${it.id}", it.id, null, it.name, it.logo) }
            }

            ContentKind.SERIES -> {
                TitleMatch
                    .pick(
                        wanted,
                        SHELF,
                        { it.showKey },
                        { it.showName },
                        { TitleMatch.year(it.showName, null) },
                    ) { title ->
                        val match = Search.match(title.title)
                        if (match.isEmpty()) emptyList() else items.searchShows(match, hidden, adult, LOOKUP)
                    }.map { FavouriteCard("s:${it.showKey}", null, it.showKey, it.showName, it.logo) }
            }

            ContentKind.LIVE -> {
                emptyList()
            }
        }
    }

    private suspend fun collectionCards(
        container: AppContainer,
        def: HomeCarousels.Carousel,
        kind: ContentKind,
        hidden: List<String>,
        adult: Boolean,
        items: ItemDao,
    ): List<FavouriteCard> {
        val fromList =
            if (def.ownListId > 0 && kind == ContentKind.MOVIE) {
                val ids = container.db.lists().itemIds(def.ownListId)
                if (ids.isEmpty()) {
                    emptyList()
                } else {
                    val byId = items.getAll(ids).associateBy { it.id }
                    ids
                        .mapNotNull { byId[it] }
                        .filter { it.kind == ContentKind.MOVIE.code && keep(it, hidden, adult) }
                        .take(SHELF)
                        .map { FavouriteCard("m:${it.id}", it.id, null, Titles.display(it.name), it.logo) }
                }
            } else {
                emptyList()
            }
        if (fromList.isNotEmpty()) return fromList
        val lines = HomeCarousels.titleLines(def)
        if (lines.isEmpty()) return emptyList()
        val wanted = lines.map { TitleMatch.Wanted(it, TitleMatch.year(it, null)) }
        return when (kind) {
            ContentKind.MOVIE -> {
                TitleMatch
                    .pick(wanted, SHELF, { it.id }, { it.name }, { it.year }) { title ->
                        val match = Search.match(title.title)
                        if (match.isEmpty()) emptyList() else items.searchMovies(match, hidden, adult, LOOKUP)
                    }.map { FavouriteCard("m:${it.id}", it.id, null, it.name, it.logo) }
            }

            ContentKind.SERIES -> {
                TitleMatch
                    .pick(
                        wanted,
                        SHELF,
                        { it.showKey },
                        { it.showName },
                        { TitleMatch.year(it.showName, null) },
                    ) { title ->
                        val match = Search.match(title.title)
                        if (match.isEmpty()) emptyList() else items.searchShows(match, hidden, adult, LOOKUP)
                    }.map { FavouriteCard("s:${it.showKey}", null, it.showKey, it.showName, it.logo) }
            }

            ContentKind.LIVE -> {
                emptyList()
            }
        }
    }

    private fun keep(
        item: ItemEntity,
        hidden: List<String>,
        adult: Boolean,
    ): Boolean {
        if (item.adult && !adult) return false
        if (HiddenGroups.key(item.kind, item.groupName) in hidden) return false
        return true
    }

    private const val SHELF = 20
    private const val LOOKUP = 8
}
