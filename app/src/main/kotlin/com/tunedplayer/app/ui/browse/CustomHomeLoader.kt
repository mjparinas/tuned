package com.tunedplayer.app.ui.browse

import com.tunedplayer.app.AppContainer
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.HomeCarousels
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.TitleMatch
import com.tunedplayer.app.data.db.ItemDao
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.ui.library.FavouriteCard

/** A custom Home carousel ready for Movies / Shows. */
data class CustomBrowseShelf(
    val id: String,
    val title: String,
    val cards: List<FavouriteCard>,
)

/**
 * Fills custom Trakt / TMDB Home carousels with playlist matches only (never opens a stream). Lives beside
 * [BrowseViewModel] so that class stays under detekt's size limits.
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
                if (cards.isEmpty()) null else CustomBrowseShelf(def.id, def.title, cards)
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
    }

    private suspend fun cards(
        container: AppContainer,
        def: HomeCarousels.Carousel,
        kind: ContentKind,
        hidden: List<String>,
        adult: Boolean,
        items: ItemDao,
    ): List<FavouriteCard> {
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

    private const val SHELF = 20
    private const val LOOKUP = 8
}
