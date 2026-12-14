package com.tunedplayer.app.ui.browse

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.BecauseYou
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Episodes
import com.tunedplayer.app.core.Events
import com.tunedplayer.app.core.FavouriteGenres
import com.tunedplayer.app.core.HeroPicks
import com.tunedplayer.app.core.HiddenGroups
import com.tunedplayer.app.core.HomeCarousels
import com.tunedplayer.app.core.MoreWith
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.TimeOfDayChannels
import com.tunedplayer.app.core.TitleGenre
import com.tunedplayer.app.core.TitleMatch
import com.tunedplayer.app.core.Titles
import com.tunedplayer.app.data.FavouriteShows
import com.tunedplayer.app.data.Metadata
import com.tunedplayer.app.data.db.ChannelWithNow
import com.tunedplayer.app.data.db.ContinueRow
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.QuickLists
import com.tunedplayer.app.data.db.ShowSummary
import com.tunedplayer.app.data.db.WarmArtRow
import com.tunedplayer.app.data.db.WarmShowArtRow
import com.tunedplayer.app.data.hiddenKeys
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.diagnostics.launchSafely
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.mapLatest
import kotlinx.coroutines.flow.stateIn

/**
 * For you (docs/decisions/home.md). Shelves come from Room first. Trakt's watchlist, TMDB's trending list,
 * "Because you watched…" recommendations, "More with…" cast credits and custom Home carousels are matched into the
 * playlist only after [com.tunedplayer.app.work.QuietStart], and only for titles the playlist has. Favourite-genre
 * shelves use the device's genre masks only (cache-first); empty picks show none.
 */
@OptIn(ExperimentalCoroutinesApi::class)
internal class ForYouViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val container = app.container
    private val items = container.db.items()
    private val shows = container.db.shows()

    private val filters =
        container.settings.settings
            .map { it.hiddenKeys() to it.showAdult }
            .distinctUntilChanged()

    private val now =
        flow {
            while (true) {
                emit(System.currentTimeMillis())
                delay(MINUTE_MS)
            }
        }.stateIn(viewModelScope, SharingStarted.Eagerly, System.currentTimeMillis())

    /** Null until Room has answered, so an empty shelf is not mistaken for one still loading. */
    val favouriteChannels: StateFlow<List<ChannelWithNow>?> =
        filters
            .combine(now) { (hidden, adult), at -> Triple(hidden, adult, at) }
            .flatMapLatest { (hidden, adult, at) ->
                items.homeFavouriteChannels(at, hidden, adult, null, "", "", "", listOf(ANY_COUNTRY), "", 0)
            }.stateIn(viewModelScope, SharingStarted.Eagerly, null)

    /**
     * Live channels with a programme on now for this daypart (favourites, then recent, then other on-now live).
     * Guide + Room only — never a stream preview (docs/decisions/home.md).
     */
    val timeOfDayChannels: StateFlow<List<ChannelWithNow>?> =
        filters
            .combine(now) { (hidden, adult), at -> Triple(hidden, adult, at) }
            .flatMapLatest { (hidden, adult, at) ->
                combine(
                    items.homeFavouriteChannels(at, hidden, adult, null, "", "", "", listOf(ANY_COUNTRY), "", 0),
                    items.homeRecentChannels(at, hidden, adult, null, "", "", "", listOf(ANY_COUNTRY), "", 0),
                    items.homeOnNowChannels(at, hidden, adult, null, "", "", "", listOf(ANY_COUNTRY), "", 0),
                ) { favs, recent, popular ->
                    TimeOfDayChannels.pick(
                        favourites = favs,
                        recent = recent,
                        popular = popular,
                        id = ChannelWithNow::id,
                        onNow = { it.nowTitle != null },
                    )
                }
            }.stateIn(viewModelScope, SharingStarted.Eagerly, null)

    /** Daypart for the time-of-day shelf title; ticks with [now]. */
    val timeOfDayBucket: StateFlow<TimeOfDayChannels.Bucket> =
        now
            .map { TimeOfDayChannels.bucketAt(it) }
            .stateIn(viewModelScope, SharingStarted.Eagerly, TimeOfDayChannels.bucketAt(System.currentTimeMillis()))

    val continueRows: StateFlow<List<ContinueRow>?> =
        filters
            .flatMapLatest { (hidden, adult) ->
                combine(
                    items.continueWatching(ContentKind.MOVIE.code, hidden, adult),
                    items.continueWatching(ContentKind.SERIES.code, hidden, adult),
                ) { films, episodes ->
                    (films + episodes).sortedByDescending { it.watchedAt }.take(SHELF)
                }
            }.stateIn(viewModelScope, SharingStarted.Eagerly, null)

    val favouriteFilms: StateFlow<List<ShelfTitle>?> =
        container.db
            .library()
            .favouriteFilms()
            .map { rows -> rows.take(SHELF).map { it.toFilmShelf() } }
            .stateIn(viewModelScope, SharingStarted.Eagerly, null)

    val favouriteShows: StateFlow<List<ShelfTitle>?> =
        container.db
            .library()
            .favouritesNewest()
            .mapLatest { favs -> favouriteShowShelves(favs.map { it.itemId }) }
            .stateIn(viewModelScope, SharingStarted.Eagerly, null)

    /** Shows opened before that gained episodes after a refresh (docs/decisions/home.md § New for you). */
    val newForYou: StateFlow<List<ShelfTitle>?> =
        filters
            .flatMapLatest { (hidden, adult) ->
                shows.homeNewShows(hidden, adult, null, listOf(QuickLists.ANY_LANG), genreMask = 0)
            }.map { rows -> rows.map { it.toShowShelf() } }
            .stateIn(viewModelScope, SharingStarted.Eagerly, null)

    val popularMovies: StateFlow<List<ShelfTitle>?> =
        filters
            .flatMapLatest { (hidden, adult) -> items.homeTopMovies(hidden, adult, genreMask = 0) }
            .map { rows -> rows.map { it.toFilmShelf() } }
            .stateIn(viewModelScope, SharingStarted.Eagerly, null)

    val popularShows: StateFlow<List<ShelfTitle>?> =
        filters
            .flatMapLatest { (hidden, adult) -> shows.homeTopShows(hidden, adult, null, listOf(QuickLists.ANY_LANG), genreMask = 0) }
            .map { rows -> rows.map { it.toShowShelf() } }
            .stateIn(viewModelScope, SharingStarted.Eagerly, null)

    /**
     * One Room shelf per favourite genre ("Because you like Comedy"), films and shows interleaved by rating. Empty
     * picks stay empty so For you is never spammed. Kids profiles only keep [FavouriteGenres.KIDS_SAFE].
     */
    val favouriteGenreShelves: StateFlow<List<FavouriteGenreShelf>> =
        filters
            .combine(
                container.settings.settings
                    .map { it.profileId to it.kidsProfile }
                    .distinctUntilChanged()
                    .flatMapLatest { (id, kids) ->
                        container.favouriteGenres
                            .flow(id)
                            .map { FavouriteGenres.decode(it, kids = kids) }
                            .distinctUntilChanged()
                    },
            ) { filters, genres -> filters to genres }
            .flatMapLatest { (hiddenAdult, genres) ->
                val (hidden, adult) = hiddenAdult
                if (genres.isEmpty()) {
                    flowOf(emptyList())
                } else {
                    val shelfFlows =
                        TitleGenre.entries.filter { it in genres }.map { genre ->
                            combine(
                                items.homeTopMovies(hidden, adult, genre.bit),
                                shows.homeTopShows(hidden, adult, null, listOf(QuickLists.ANY_LANG), genre.bit),
                            ) { films, series ->
                                FavouriteGenreShelf(
                                    genre,
                                    interleave(films.map { it.toFilmShelf() }, series.map { it.toShowShelf() }).take(SHELF),
                                )
                            }
                        }
                    combine(shelfFlows) { shelves -> shelves.filter { it.titles.isNotEmpty() }.toList() }
                }
            }.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    val events = MutableStateFlow<List<Events.Event>?>(null)
    val watchlist = MutableStateFlow<List<ShelfTitle>>(emptyList())
    val trendingMovies = MutableStateFlow<List<ShelfTitle>>(emptyList())
    val trendingShows = MutableStateFlow<List<ShelfTitle>>(emptyList())

    /** Playlist titles recommended from what this profile watched or favourited; empty until QuietStart. */
    val becauseYouWatched = MutableStateFlow<List<ShelfTitle>>(emptyList())

    /** Display name for the seed that leads the "Because you watched…" shelf, or null when the shelf is empty. */
    val becauseYouSeed = MutableStateFlow<String?>(null)

    /** Playlist titles from a cast member of what this profile watched or favourited; empty until QuietStart. */
    val moreWith = MutableStateFlow<List<ShelfTitle>>(emptyList())

    /** Display name for the person that leads the "More with…" shelf, or null when the shelf is empty. */
    val moreWithPerson = MutableStateFlow<String?>(null)

    /** Custom Home shelves the profile added; empty until QuietStart fills them (and when events refresh). */
    val customShelves = MutableStateFlow<List<CustomShelf>>(emptyList())

    /** True once the network shelves have been filled, or there is nothing to ask for. */
    val networkDone = MutableStateFlow(false)

    private val blurbs = MutableStateFlow<Map<String, Metadata>>(emptyMap())
    private val askedArt = mutableSetOf<String>()

    val hero: StateFlow<List<HeroSlide>> =
        combine(
            combine(continueRows, favouriteFilms, favouriteShows, popularMovies, popularShows) { w, f, s, m, h ->
                if (w == null || f == null || s == null || m == null || h == null) {
                    null
                } else {
                    Sources(w, f, s, m, h)
                }
            },
            blurbs,
        ) { sources, art ->
            sources?.let { buildSlides(it, art) }.orEmpty()
        }.distinctUntilChanged()
            .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    private val episodeNames = MutableStateFlow<Map<Long, String>>(emptyMap())
    private val askedNames = mutableSetOf<Long>()
    val continueNames: StateFlow<Map<Long, String>> = episodeNames

    fun loadEpisodeName(row: ContinueRow) {
        val show = row.showName ?: return
        val season = row.season ?: return
        val episode = row.episode ?: return
        if (!askedNames.add(row.id)) return
        viewModelScope.launchSafely("ForYou") {
            val info =
                container.metadata.cachedEpisode(show, season, episode)
                    ?: container.metadata.episode(show, season, episode)
            info?.name?.let { name -> episodeNames.value += row.id to name }
        }
    }

    init {
        viewModelScope.launchSafely("ForYou") {
            now.collect { at ->
                val next = container.events.events(at)
                events.value = next
                // Independently filtered Live events carousels stay in step with the guide (local; no stream).
                refreshLiveEventShelves(next)
            }
        }
        viewModelScope.launchSafely("ForYou", onError = { networkDone.value = true }) {
            if (!wantsNetwork()) {
                networkDone.value = true
                return@launchSafely
            }
            container.quietStart.await()
            fillFromNetwork()
            networkDone.value = true
        }
        // Genre masks fill in the background once favourite genres are set, so shelves grow as TMDB answers (Room first).
        viewModelScope.launchSafely("ForYou") {
            container.quietStart.await()
            container.settings.settings
                .map { it.profileId to it.kidsProfile }
                .distinctUntilChanged()
                .flatMapLatest { (id, kids) ->
                    container.favouriteGenres
                        .flow(id)
                        .map { FavouriteGenres.decode(it, kids = kids) }
                        .distinctUntilChanged()
                }.collect { genres ->
                    if (genres.isEmpty()) return@collect
                    attempt("ForYou", "Film genres for favourite shelves failed") { container.titleGenres.fill(tv = false) }
                    attempt("ForYou", "Show genres for favourite shelves failed") { container.titleGenres.fill(tv = true) }
                }
        }
        viewModelScope.launchSafely("ForYou") {
            hero.collect { slides ->
                for (slide in slides) {
                    if (!askedArt.add(slide.key)) continue
                    launchSafely("ForYou") {
                        // Device cache first so year, genre, runtime and age rating paint without waiting on the network.
                        container.metadata.cached(slide.lookupName, slide.tv)?.let { blurbs.value += slide.key to it }
                        // Network / shared-cache fill waits on QuietStart so the first frame never stalls.
                        container.quietStart.await()
                        val meta = container.metadata.details(slide.lookupName, slide.tv) ?: return@launchSafely
                        blurbs.value += slide.key to meta
                    }
                }
            }
        }
    }

    private suspend fun wantsNetwork(): Boolean {
        val trakt = container.trakt
        if (container.metadata.hasKey() || (trakt.available && trakt.signedIn)) return true
        val profileId =
            container.settings.settings
                .first()
                .profileId
        return HomeCarousels.visible(container.homeCarousels.get(profileId)).isNotEmpty()
    }

    private suspend fun fillFromNetwork() {
        val settings = container.settings.settings.first()
        val hidden = settings.hiddenKeys()
        val adult = settings.showAdult
        val profileId = settings.profileId
        // Collections and Live events match the playlist / guide only — paint them before Trakt or TMDB.
        customShelves.value = loadCustomShelves(profileId, hidden, adult)
        val trakt = container.trakt
        if (trakt.available && trakt.signedIn) {
            val films = trakt.watchlist(shows = false).orEmpty()
            val series = trakt.watchlist(shows = true).orEmpty()
            watchlist.value = (matchMovies(films, hidden, adult) + matchShows(series, hidden, adult)).take(SHELF)
        }
        if (container.metadata.hasKey()) {
            fillBecauseYouWatched(hidden, adult)
            fillMoreWith(hidden, adult)
            trendingMovies.value = matchMovies(container.metadata.trendingWanted(tv = false), hidden, adult)
            trendingShows.value = matchShows(container.metadata.trendingWanted(tv = true), hidden, adult)
        }
    }

    private suspend fun loadCustomShelves(
        profileId: Long,
        hidden: List<String>,
        adult: Boolean,
    ): List<CustomShelf> {
        val defs = HomeCarousels.visible(container.homeCarousels.get(profileId))
        if (defs.isEmpty()) return emptyList()
        val guide = events.value.orEmpty()
        return defs.mapNotNull { def ->
            attempt("ForYou", "Couldn't fill custom Home carousel ${def.id}") {
                when (def.kind) {
                    HomeCarousels.Kind.LIVE_EVENTS -> {
                        val matched = Events.matching(guide, def.eventQuery).take(SHELF)
                        if (matched.isEmpty()) null else CustomShelf(def.id, def.title, events = matched)
                    }

                    else -> {
                        val titles = titlesFor(def, hidden, adult)
                        if (titles.isEmpty()) {
                            null
                        } else {
                            CustomShelf(def.id, def.title, titles = titles, coverUrl = def.coverUrl)
                        }
                    }
                }
            }.getOrNull()
        }
    }

    /** Rebuilds only the Live events custom shelves when the guide ticks, keeping title shelves. */
    private suspend fun refreshLiveEventShelves(guide: List<Events.Event>) {
        val profileId =
            container.settings.settings
                .first()
                .profileId
        val defs = HomeCarousels.visible(container.homeCarousels.get(profileId)).filter { it.kind == HomeCarousels.Kind.LIVE_EVENTS }
        if (defs.isEmpty() && customShelves.value.none { it.events.isNotEmpty() }) return
        val kept = customShelves.value.filter { it.events.isEmpty() }
        val live =
            defs.mapNotNull { def ->
                val matched = Events.matching(guide, def.eventQuery).take(SHELF)
                if (matched.isEmpty()) null else CustomShelf(def.id, def.title, events = matched)
            }
        // Keep Custom Home order: interleave by re-reading all visible defs' positions.
        val order = HomeCarousels.visible(container.homeCarousels.get(profileId)).map { it.id }
        val byId = (kept + live).associateBy { it.id }
        customShelves.value = order.mapNotNull { byId[it] }
    }

    private suspend fun titlesFor(
        def: HomeCarousels.Carousel,
        hidden: List<String>,
        adult: Boolean,
    ): List<ShelfTitle> = when (def.kind) {
        HomeCarousels.Kind.TRAKT_LIST -> {
            val wanted = container.trakt.listItems(def.traktListId, def.traktUser).orEmpty()
            (matchMovies(wanted, hidden, adult) + matchShows(wanted, hidden, adult)).take(SHELF)
        }

        HomeCarousels.Kind.TMDB_DISCOVER -> {
            val films =
                if (def.media != HomeCarousels.Media.TV) {
                    matchMovies(
                        container.metadata.discoverWanted(
                            tv = false,
                            sort = def.tmdbSort,
                            language = def.tmdbLanguage,
                            yearFrom = def.yearFrom,
                            yearTo = def.yearTo,
                        ),
                        hidden,
                        adult,
                    )
                } else {
                    emptyList()
                }
            val series =
                if (def.media != HomeCarousels.Media.MOVIE) {
                    val sort =
                        when (def.tmdbSort) {
                            "primary_release_date.desc" -> "first_air_date.desc"
                            else -> def.tmdbSort
                        }
                    matchShows(
                        container.metadata.discoverWanted(
                            tv = true,
                            sort = sort,
                            language = def.tmdbLanguage,
                            yearFrom = def.yearFrom,
                            yearTo = def.yearTo,
                        ),
                        hidden,
                        adult,
                    )
                } else {
                    emptyList()
                }
            when (def.media) {
                HomeCarousels.Media.MOVIE -> films
                HomeCarousels.Media.TV -> series
                HomeCarousels.Media.BOTH -> (films + series).take(SHELF)
            }
        }

        HomeCarousels.Kind.COLLECTION -> {
            collectionTitles(def, hidden, adult)
        }

        HomeCarousels.Kind.LIVE_EVENTS -> {
            emptyList()
        }
    }

    private suspend fun collectionTitles(
        def: HomeCarousels.Carousel,
        hidden: List<String>,
        adult: Boolean,
    ): List<ShelfTitle> {
        if (def.ownListId > 0) {
            val ids = container.db.lists().itemIds(def.ownListId)
            if (ids.isNotEmpty()) {
                val byId = items.getAll(ids).associateBy { it.id }
                val movies =
                    ids
                        .mapNotNull { byId[it] }
                        .filter { it.kind == ContentKind.MOVIE.code && (!it.adult || adult) }
                        .filter { HiddenGroups.key(it.kind, it.groupName) !in hidden }
                        .take(SHELF)
                        .map { it.toFilmShelf() }
                if (movies.isNotEmpty()) return movies
            }
        }
        val lines = HomeCarousels.titleLines(def)
        if (lines.isEmpty()) return emptyList()
        val wanted = lines.map { TitleMatch.Wanted(it, TitleMatch.year(it, null)) }
        return (matchMovies(wanted, hidden, adult) + matchShows(wanted, hidden, adult)).take(SHELF)
    }

    /**
     * Asks TMDB for recommendations from up to [BecauseYou.MAX_SEEDS] Continue watching / favourite titles that already
     * have a cached TMDB id, then keeps only playlist matches. Seeds never hit the network.
     */
    private suspend fun fillBecauseYouWatched(
        hidden: List<String>,
        adult: Boolean,
    ) {
        data class Candidate(
            val name: String,
            val tv: Boolean,
            val tmdbId: Long?,
        )

        suspend fun candidate(
            name: String,
            tv: Boolean,
        ) = Candidate(name, tv, container.metadata.knownId(name, tv))
        val watching = continueRows.value.orEmpty()
        val films = favouriteFilms.value.orEmpty()
        val series = favouriteShows.value.orEmpty()
        val seeds =
            BecauseYou.seeds(
                watching.map { candidate(it.showName ?: it.name, tv = it.showName != null) },
                films.map { candidate(it.lookupName, tv = false) },
                series.map { candidate(it.lookupName, tv = true) },
                title = Candidate::name,
                tv = Candidate::tv,
                tmdbId = Candidate::tmdbId,
            )
        if (seeds.isEmpty()) {
            becauseYouWatched.value = emptyList()
            becauseYouSeed.value = null
            return
        }
        val pages = seeds.map { seed -> container.metadata.recommendationsWanted(seed.tmdbId, seed.tv) }
        val exclude =
            BecauseYou.excludeKeys(
                watching.map { it.showName ?: it.name } + films.map { it.lookupName } + series.map { it.lookupName },
            )
        val wanted = BecauseYou.merge(pages, seeds, exclude, SHELF)
        becauseYouWatched.value = keepMatchedOrder(wanted, hidden, adult)
        becauseYouSeed.value = if (becauseYouWatched.value.isEmpty()) null else Titles.display(seeds.first().title)
    }

    /**
     * Picks a cast member from Continue watching / favourites whose TMDB person id is already on a cached title, loads
     * their filmography (cache first), and keeps only playlist matches. Cast without an id is never looked up by name.
     */
    private suspend fun fillMoreWith(
        hidden: List<String>,
        adult: Boolean,
    ) {
        data class TitleCast(
            val cast: List<MoreWith.CastRef>,
        )

        suspend fun titleCast(
            name: String,
            tv: Boolean,
        ): TitleCast {
            val members =
                container.metadata
                    .cached(name, tv)
                    ?.cast
                    .orEmpty()
                    .mapNotNull { member ->
                        val id = member.id?.takeIf { it > 0 } ?: return@mapNotNull null
                        val person = member.name.trim()
                        if (person.isEmpty()) null else MoreWith.CastRef(person, id)
                    }
            return TitleCast(members)
        }
        val watching = continueRows.value.orEmpty()
        val films = favouriteFilms.value.orEmpty()
        val series = favouriteShows.value.orEmpty()
        val people =
            MoreWith.people(
                watching.map { titleCast(it.showName ?: it.name, tv = it.showName != null) },
                films.map { titleCast(it.lookupName, tv = false) },
                series.map { titleCast(it.lookupName, tv = true) },
                cast = TitleCast::cast,
            )
        if (people.isEmpty()) {
            moreWith.value = emptyList()
            moreWithPerson.value = null
            return
        }
        val exclude =
            MoreWith.excludeKeys(
                watching.map { it.showName ?: it.name } + films.map { it.lookupName } + series.map { it.lookupName },
            )
        for (person in people) {
            val loaded = container.people.cached(person.personId) ?: container.people.load(person.personId) ?: continue
            val wanted = MoreWith.wanted(loaded.credits, exclude, SHELF)
            val matched = keepMatchedOrder(wanted, hidden, adult)
            if (matched.isEmpty()) continue
            moreWith.value = matched
            moreWithPerson.value = loaded.name.ifBlank { person.name }
            return
        }
        moreWith.value = emptyList()
        moreWithPerson.value = null
    }

    /** Match films and shows for [wanted], keeping the merged order (recommendations / cast credits mix both). */
    private suspend fun keepMatchedOrder(
        wanted: List<TitleMatch.Wanted>,
        hidden: List<String>,
        adult: Boolean,
    ): List<ShelfTitle> {
        val filmHits = matchMovies(wanted, hidden, adult).associateBy { TitleMatch.key(it.lookupName) }
        val showHits = matchShows(wanted, hidden, adult).associateBy { TitleMatch.key(it.lookupName) }
        val matched = ArrayList<ShelfTitle>(SHELF)
        val seen = HashSet<String>()
        for (w in wanted) {
            if (matched.size >= SHELF) break
            val key = TitleMatch.key(w.title)
            if (key.isEmpty() || !seen.add(key)) continue
            val hit = filmHits[key] ?: showHits[key] ?: continue
            matched += hit
        }
        return matched
    }

    private suspend fun matchMovies(
        wanted: List<TitleMatch.Wanted>,
        hidden: List<String>,
        adult: Boolean,
    ): List<ShelfTitle> = TitleMatch
        .pick(wanted, SHELF, { it.id }, { it.name }, { it.year }) { title ->
            val match = Search.match(title.title)
            if (match.isEmpty()) emptyList() else items.searchMovies(match, hidden, adult, LOOKUP)
        }.map { it.toFilmShelf() }

    private suspend fun matchShows(
        wanted: List<TitleMatch.Wanted>,
        hidden: List<String>,
        adult: Boolean,
    ): List<ShelfTitle> = TitleMatch
        .pick(
            wanted,
            SHELF,
            { it.showKey },
            { it.showName },
            { TitleMatch.year(it.showName, null) },
        ) { title ->
            val match = Search.match(title.title)
            if (match.isEmpty()) emptyList() else items.searchShows(match, hidden, adult, LOOKUP)
        }.map { it.toShowShelf() }

    @Suppress("TooGenericExceptionCaught") // A bad favourite row costs the shelf, not the rest of For you.
    private suspend fun favouriteShowShelves(ids: List<Long>): List<ShelfTitle> = try {
        val keys = FavouriteShows.keys(container.db, ids.toSet())
        val art = shows.showArt(keys).associateBy { FavouriteShows.id(it.showKey) }
        ids.mapNotNull { id -> art[id]?.toShowShelf() }.take(SHELF)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        AppLog.w("ForYou", "Favourite shows failed", e)
        emptyList()
    }

    private companion object {
        const val SHELF = 20
        const val MINUTE_MS = 60_000L
        const val LOOKUP = 8
        const val ANY_COUNTRY = "any"
    }
}

/** One favourite-genre shelf on For you, already matched to playlist rows with that genre mask on the device. */
internal data class FavouriteGenreShelf(
    val genre: TitleGenre,
    val titles: List<ShelfTitle>,
)

/** A film or show on a For you shelf, already matched to a row in the playlist. */
internal data class ShelfTitle(
    val key: String,
    val title: String,
    val image: String?,
    val itemId: Long?,
    val showKey: String?,
    val lookupName: String,
    val tv: Boolean,
    val year: Int?,
    /** Episodes added since the show was last opened; only set on New for you. */
    val newEpisodes: Int = 0,
)

/** One custom Home carousel filled with playlist matches or filtered Live events. */
internal data class CustomShelf(
    val id: String,
    val title: String,
    val titles: List<ShelfTitle> = emptyList(),
    val events: List<Events.Event> = emptyList(),
    val coverUrl: String = "",
)

/** One hero page: the picture, the line under the title, and what More info opens. */
internal data class HeroSlide(
    val key: String,
    val title: String,
    val badge: Int,
    val year: String?,
    val rating: Double?,
    /** Primary TMDB genre when the device cache has one. */
    val genre: String?,
    /** Running time as TMDB formats it ("2h 8m"), when known. */
    val runtime: String?,
    /** Age rating from TMDB (PG-13, TV-14, …); null when unknown. */
    val certification: String?,
    val overview: String?,
    val image: String?,
    val itemId: Long?,
    val showKey: String?,
    val lookupName: String,
    val tv: Boolean,
)

private data class Sources(
    val watching: List<ContinueRow>,
    val films: List<ShelfTitle>,
    val shows: List<ShelfTitle>,
    val movies: List<ShelfTitle>,
    val series: List<ShelfTitle>,
)

private data class Pick(
    val key: String,
    val title: String,
    val lookupName: String,
    val tv: Boolean,
    val year: Int?,
    val badge: Int,
    val image: String?,
    val itemId: Long?,
    val showKey: String?,
)

private fun buildSlides(
    sources: Sources,
    art: Map<String, Metadata>,
): List<HeroSlide> {
    val picked =
        HeroPicks.pick(
            listOf(
                continuePicks(sources.watching),
                shelfPicks(interleave(sources.films, sources.shows), R.string.for_you_hero_favourite),
                shelfPicks(interleave(sources.movies, sources.series), R.string.for_you_hero_popular),
            ),
            Pick::key,
            { it.image != null },
        )
    return picked.map { pick -> pick.toSlide(art[pick.key]) }
}

private fun continuePicks(rows: List<ContinueRow>): List<Pick> = rows.map { row ->
    val show = row.showName
    if (show != null) {
        val key = Episodes.showKey(show)
        Pick(
            "s:$key",
            Titles.display(show),
            show,
            tv = true,
            year = null,
            R.string.for_you_hero_continue,
            row.logo,
            row.id,
            key,
        )
    } else {
        Pick(
            "m:${row.id}",
            Titles.display(row.name),
            row.name,
            tv = false,
            year = null,
            R.string.for_you_hero_continue,
            row.logo,
            row.id,
            null,
        )
    }
}

private fun shelfPicks(
    rows: List<ShelfTitle>,
    badge: Int,
): List<Pick> = rows.map { row ->
    Pick(row.key, row.title, row.lookupName, row.tv, row.year, badge, row.image, row.itemId, row.showKey)
}

private fun Pick.toSlide(meta: Metadata?) = HeroSlide(
    key = key,
    title = title,
    badge = badge,
    year = meta?.year ?: year?.toString(),
    rating = meta?.rating,
    genre = meta?.genres?.firstOrNull(),
    runtime = meta?.runtime,
    certification = meta?.certification,
    overview = meta?.overview,
    image = meta?.backdrop ?: image,
    itemId = itemId,
    showKey = showKey,
    lookupName = lookupName,
    tv = tv,
)

private fun <T> interleave(
    a: List<T>,
    b: List<T>,
): List<T> {
    val out = ArrayList<T>(a.size + b.size)
    val n = maxOf(a.size, b.size)
    for (i in 0 until n) {
        a.getOrNull(i)?.let { out += it }
        b.getOrNull(i)?.let { out += it }
    }
    return out
}

private fun WarmArtRow.toFilmShelf() = ShelfTitle(
    key = "m:$id",
    title = Titles.display(name),
    image = logo,
    itemId = id,
    showKey = null,
    lookupName = name,
    tv = false,
    year = null,
)

private fun ItemEntity.toFilmShelf() = ShelfTitle(
    key = "m:$id",
    title = Titles.display(name),
    image = logo,
    itemId = id,
    showKey = null,
    lookupName = name,
    tv = false,
    year = year,
)

private fun ShowSummary.toShowShelf() = ShelfTitle(
    key = "s:$showKey",
    title = Titles.display(showName),
    image = logo,
    itemId = null,
    showKey = showKey,
    lookupName = showName,
    tv = true,
    year = TitleMatch.year(showName, null),
    newEpisodes = newEpisodes,
)

private fun WarmShowArtRow.toShowShelf() = ShelfTitle(
    key = "s:$showKey",
    title = Titles.display(showName),
    image = logo,
    itemId = null,
    showKey = showKey,
    lookupName = showName,
    tv = true,
    year = TitleMatch.year(showName, null),
)
