package com.tunedplayer.app.data

import com.tunedplayer.app.core.Mdblist
import com.tunedplayer.app.core.MetadataCache
import com.tunedplayer.app.core.SharedMetadata
import com.tunedplayer.app.core.TitleGenre
import com.tunedplayer.app.core.TitleMatch
import com.tunedplayer.app.core.Tmdb
import com.tunedplayer.app.data.db.MetadataDao
import com.tunedplayer.app.data.db.MetadataEntity
import com.tunedplayer.app.data.db.TmdbSeasonEntity
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.launchSafely
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/** Someone in the cast, with the part they play. [id] is TMDB's, null for cast saved before it was kept. */
data class CastMember(
    val name: String,
    val character: String?,
    val photo: String?,
    val id: Long? = null,
)

/** One episode as The Movie Database describes it. */
@Serializable
data class EpisodeInfo(
    val number: Int,
    val name: String?,
    val overview: String?,
    /** "22m", or null when unknown. */
    val runtime: String?,
    /** A screenshot from the episode, or null when TMDB has none. */
    val still: String?,
)

/** A film or show as The Movie Database describes it. */
data class Metadata(
    /** TMDB's id, for asking about a show's seasons. */
    val tmdbId: Long,
    val title: String,
    val year: String?,
    val overview: String?,
    /** Out of 10, or null when too few people have voted. */
    val rating: Double?,
    val poster: String?,
    val backdrop: String?,
    val genres: List<String>,
    val runtime: String?,
    val cast: List<CastMember>,
    /** A YouTube video id. */
    val trailer: String?,
    /** TMDB's title logo, drawn over the backdrop in place of the title; null when there is none or not yet known. */
    val logo: String? = null,
    /** Age rating from TMDB (PG-13, TV-14, …); null when unknown or not yet asked. */
    val certification: String? = null,
    /** Rotten Tomatoes Tomatometer 0–100 from MDBList, or null when unknown. */
    val tomatoMeter: Int? = null,
    /** Rotten Tomatoes Popcornmeter 0–100 from MDBList, or null when unknown. */
    val popcornMeter: Int? = null,
    /** IMDb score out of 10 from MDBList, or null when unknown. */
    val imdbRating: Double? = null,
    /** IMDb vote count from MDBList, or null when unknown. */
    val imdbVotes: Int? = null,
)

/**
 * Looks films and shows up with Room first, then Tuned's shared cache, then TMDB / MDBList as a fallback (Melvin,
 * 2026-11-17: "grab from the cache first"; shared cache-first 2026-12-13). An answer over a month old (a week for
 * "nothing found") is still shown at once and refreshed behind it, and nothing is asked while the device is offline.
 * Without a TMDB key nothing is asked of TMDB. Provider fetches extract everything needed in one pass and contribute
 * it to the shared cache.
 */
@Suppress(
    "TooManyFunctions",
    "LargeClass",
) // TMDB search, details, seasons, trending, recommendations and Discover; shared cache stays in one repository.
class MetadataRepository(
    private val http: OkHttpClient,
    /** The app's TMDB key (v3 key or v4 read token), built in from the release secret; blank turns TMDB off. */
    private val apiKey: String,
    private val dao: MetadataDao,
    private val scope: CoroutineScope,
    private val online: () -> Boolean,
    /** Shared Tuned cache; null when the app has no account client wired. */
    private val shared: SharedMetadataStore? = null,
    /** The app's MDBList key for Tomatometer / Popcornmeter / IMDb; blank leaves those badges off. */
    private val mdblistKey: String = "",
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val scores = MdblistScores(http, mdblistKey)

    /** One lookup per title at a time, so a grid asking for the same poster twice makes one request. */
    private val locks = ConcurrentHashMap<String, Mutex>()

    fun hasKey(): Boolean = apiKey.isNotBlank()

    /** Whether the shared Tuned cache may be asked (signed in and flag on). */
    fun sharedEnabled(): Boolean = shared?.enabled() == true

    /** The TMDB id the device already knows for [name], without asking the network (subtitle search matches by it). */
    suspend fun knownId(
        name: String,
        tv: Boolean,
    ): Long? = dao.get(cacheKey(name, tv))?.takeIf { it.found && it.tmdbId > 0 }?.tmdbId

    /** Whether TMDB has answered for [name] on this device, found or not ([TitleRatings] asks only about the rest). */
    suspend fun answered(
        name: String,
        tv: Boolean,
    ): Boolean = dao.get(cacheKey(name, tv)) != null

    /** What the device already knows, without asking the network. */
    suspend fun cached(
        name: String,
        tv: Boolean,
    ): Metadata? = dao.get(cacheKey(name, tv))?.takeIf { it.found }?.toMetadata()

    /**
     * Asks TMDB about one title for Top rated ([TitleRatings]): whether an answer is now on the device, TMDB said to
     * slow down (429), or the ask failed with nothing cached. Screens that only need a poster still use [summary].
     * [useShared] is false for the per-title loop after [fillFromShared], so titles the batch pass missed don't each
     * spend another shared-cache request (Melvin, 2026-11-30).
     *
     * With [genres], for the genre filters ([TitleGenres]): answered only when the device knows the title's genres (or
     * that TMDB has no such title). An answer kept before genres were, or a shared row that still has none, is fetched
     * again as the kind it was, so a details page keeps its cast.
     */
    suspend fun ask(
        name: String,
        tv: Boolean,
        useShared: Boolean = true,
        genres: Boolean = false,
    ): RatingAsk {
        val key = cacheKey(name, tv)
        val known = { row: MetadataEntity? -> row != null && (!genres || !row.found || row.genreMask != null) }
        if (known(dao.get(key))) return RatingAsk.ANSWERED
        return try {
            if (genres) {
                locks.getOrPut(key) { Mutex() }.withLock {
                    val row = dao.get(key)
                    if (!known(row)) fetch(key, name, tv, full = row?.full == true, old = row)
                }
            } else {
                lookup(name, tv, full = false, useShared = useShared)
            }
            if (known(dao.get(key))) RatingAsk.ANSWERED else RatingAsk.FAILED
        } catch (_: TooManyRequests) {
            RatingAsk.RATE_LIMITED
        }
    }

    /**
     * Fills the device from Tuned's shared cache in batches of [SharedMetadata.MAX_BATCH]. Returns how many keys were
     * answered. Used by [TitleRatings] and [TitleGenres] before the TMDB loop. Stops on a 429 so a huge movie library
     * doesn't burn the hour asking for empty answers (Melvin, 2026-11-30). A down or unreachable server yields empty
     * batches so the caller falls back to TMDB.
     *
     * Without [needGenres], only titles with no Room row yet are asked (Top rated). With [needGenres], every name is
     * asked (genre fill already listed titles missing a mask), and genres are merged into an existing full row so cast
     * and details aren't wiped by a search-only shared answer.
     */
    suspend fun fillFromShared(
        names: List<String>,
        tv: Boolean,
        needGenres: Boolean = false,
    ): Int {
        val store = shared ?: return 0
        if (!store.enabled() || names.isEmpty()) return 0
        var answered = 0
        val label = if (needGenres) "genres" else "ratings"
        for (chunk in names.chunked(SharedMetadata.MAX_BATCH)) {
            val keys = chunk.map { cacheKey(it, tv) }
            val missing =
                if (needGenres) {
                    keys
                } else {
                    val known = dao.knownKeys(keys).toHashSet()
                    keys.filterNot { it in known }
                }
            if (missing.isEmpty()) continue
            when (val result = store.lookup(missing)) {
                SharedLookup.RateLimited -> {
                    AppLog.i(TAG) { "Shared cache rate-limited after $answered $label; asking TMDB for the rest" }
                    break
                }

                is SharedLookup.Ok -> {
                    if (result.rows.isEmpty()) continue
                    answered +=
                        if (needGenres) {
                            applySharedGenres(result.rows)
                        } else {
                            dao.upsertAll(result.rows.map { it.toEntity() })
                            result.rows.size
                        }
                }
            }
        }
        return answered
    }

    /**
     * Writes shared rows for a genre fill. New keys are upserted as usual; an existing found row that still lacks a
     * [MetadataEntity.genreMask] only gains genres / mask from the shared answer so a search-only cache hit doesn't
     * drop cast. Returns how many titles are now answered for genres (found with a mask, or a shared miss).
     */
    private suspend fun applySharedGenres(rows: List<SharedMetadata.Row>): Int {
        if (rows.isEmpty()) return 0
        val existingByKey = dao.getAll(rows.map { it.key }).associateBy { it.cacheKey }
        val toUpsert = ArrayList<MetadataEntity>(rows.size)
        var answered = 0
        for (row in rows) {
            val existing = existingByKey[row.key]
            if (existing != null && (!existing.found || existing.genreMask != null)) continue
            val fromShared = row.toEntity()
            when {
                existing == null -> {
                    toUpsert += fromShared
                    if (!fromShared.found || fromShared.genreMask != null) answered++
                }

                !row.found -> {
                    // Shared miss while the device has a found row without genres: leave for TMDB.
                }

                fromShared.genreMask != null -> {
                    toUpsert +=
                        existing.copy(
                            genreMask = fromShared.genreMask,
                            genres = fromShared.genres.ifBlank { existing.genres },
                        )
                    answered++
                }

                else -> {
                    // Shared found but no genre ids yet — TMDB will fill.
                }
            }
        }
        if (toUpsert.isNotEmpty()) dao.upsertAll(toUpsert)
        return answered
    }

    /** Rating, summary and artwork: one search, cached. Enough for a poster's rating badge. */
    suspend fun summary(
        name: String,
        tv: Boolean,
    ): Metadata? = try {
        lookup(name, tv, full = false)
    } catch (_: TooManyRequests) {
        null
    }

    /**
     * This week's trending films or shows, as titles For you can match into the playlist ([TitleMatch]). Empty without
     * a key, offline, or when TMDB can't be read.
     */
    suspend fun trendingWanted(tv: Boolean): List<TitleMatch.Wanted> {
        if (apiKey.isBlank() || !online()) return emptyList()
        val page =
            try {
                withContext(Dispatchers.IO) { get<Results<Hit>>(Tmdb.trending(tv, apiKey), apiKey) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: IOException) {
                AppLog.w(TAG, "Couldn't read TMDB trending", e)
                return emptyList()
            } catch (e: SerializationException) {
                AppLog.w(TAG, "Couldn't read TMDB trending", e)
                return emptyList()
            }
        return page.results.mapNotNull { hit -> hit.toWanted(tv) }
    }

    /**
     * Titles TMDB recommends from one film or show ([tmdbId]), for For you's "Because you watched…" shelf and the
     * Similar titles row on a film or show page. Empty without a key, offline, or when TMDB can't be read. One page;
     * callers cap how many they keep.
     */
    suspend fun recommendationsWanted(
        tmdbId: Long,
        tv: Boolean,
    ): List<TitleMatch.Wanted> {
        if (apiKey.isBlank() || !online() || tmdbId <= 0) return emptyList()
        val page =
            try {
                withContext(Dispatchers.IO) { get<Results<Hit>>(Tmdb.recommendations(tmdbId, tv, apiKey), apiKey) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: IOException) {
                AppLog.w(TAG, "Couldn't read TMDB recommendations", e)
                return emptyList()
            } catch (e: SerializationException) {
                AppLog.w(TAG, "Couldn't read TMDB recommendations", e)
                return emptyList()
            }
        return page.results.mapNotNull { hit -> hit.toWanted(tv) }
    }

    /**
     * TMDB Discover results for a custom Home carousel ([TitleMatch]). Empty without a key, offline, or when TMDB
     * can't be read. Never opens a stream.
     */
    suspend fun discoverWanted(
        tv: Boolean,
        sort: String = "popularity.desc",
        language: String = "",
        yearFrom: Int? = null,
        yearTo: Int? = null,
    ): List<TitleMatch.Wanted> {
        if (apiKey.isBlank() || !online()) return emptyList()
        val page =
            try {
                withContext(Dispatchers.IO) {
                    get<Results<Hit>>(Tmdb.discover(tv, apiKey, sort, language, yearFrom, yearTo), apiKey)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: IOException) {
                AppLog.w(TAG, "Couldn't read TMDB Discover", e)
                return emptyList()
            } catch (e: SerializationException) {
                AppLog.w(TAG, "Couldn't read TMDB Discover", e)
                return emptyList()
            }
        return page.results.mapNotNull { hit -> hit.toWanted(tv) }
    }

    private fun Hit.toWanted(tv: Boolean): TitleMatch.Wanted? {
        val title = (if (tv) name else title) ?: name ?: this.title ?: return null
        val year = (if (tv) firstAirDate else releaseDate)?.take(YEAR_CHARS)?.toIntOrNull()
        return TitleMatch.Wanted(title, year)
    }

    /** Everything for the details page: the summary plus genres, runtime, cast and trailer, cached. */
    suspend fun details(
        name: String,
        tv: Boolean,
    ): Metadata? = try {
        lookup(name, tv, full = true)
    } catch (_: TooManyRequests) {
        null
    }

    private suspend fun lookup(
        name: String,
        tv: Boolean,
        full: Boolean,
        useShared: Boolean = true,
    ): Metadata? {
        val key = cacheKey(name, tv)
        val lock = locks.getOrPut(key) { Mutex() }
        return lock.withLock {
            val row = dao.get(key)
            when (decide(row, full)) {
                MetadataCache.Use.CACHED -> {
                    row?.takeIf { it.found }?.toMetadata()
                }

                MetadataCache.Use.CACHED_THEN_REFRESH -> {
                    scope.launchSafely(TAG) { refresh(key, name, tv, full) }
                    row?.takeIf { it.found }?.toMetadata()
                }

                MetadataCache.Use.FETCH -> {
                    // Shared cache first; providers only when Tuned has nothing useful (Melvin, 2026-12-13).
                    val seeded =
                        if (useShared && tryShared(key)) {
                            dao.get(key)
                        } else {
                            null
                        }
                    when {
                        seeded != null && !full -> {
                            seeded.takeIf { it.found }?.toMetadata()
                        }

                        seeded != null && seeded.found && seeded.full -> {
                            // Warm shared/details hit: show it; refresh logo/cert/scores behind if still missing.
                            if (needsProviderRefresh(seeded, full)) {
                                scope.launchSafely(TAG) { refresh(key, name, tv, full = true) }
                            }
                            seeded.toMetadata()
                        }

                        seeded != null && !seeded.found -> {
                            null
                        }

                        else -> {
                            fetch(key, name, tv, full, seeded ?: row)
                        }
                    }
                }
            }
        }
    }

    /** Whether a full page still needs a provider ask (missing extras the shared row didn't carry). */
    private fun needsProviderRefresh(
        row: MetadataEntity,
        full: Boolean,
    ): Boolean {
        if (!full || !row.found || !row.full) return false
        val missingExtras = row.logo == null || row.certification == null
        val scoresAt = row.scoresFetchedAt
        val missingScores =
            scores.hasKey() &&
                row.tmdbId > 0 &&
                (scoresAt == null || (scoresAt > 0L && System.currentTimeMillis() - scoresAt >= KEEP_SCORES_MS))
        return missingExtras || missingScores
    }

    /** One shared-cache lookup for [key]; true when a row (found or miss) is now in Room. */
    private suspend fun tryShared(key: String): Boolean {
        val store = shared ?: return false
        if (!store.enabled()) return false
        val hit =
            when (val result = store.lookup(listOf(key))) {
                SharedLookup.RateLimited -> return false
                is SharedLookup.Ok -> result.rows.firstOrNull() ?: return false
            }
        dao.upsert(hit.toEntity())
        return true
    }

    /** Behind a stale answer already shown: fetched once, however many screens asked meanwhile. */
    private suspend fun refresh(
        key: String,
        name: String,
        tv: Boolean,
        full: Boolean,
    ) {
        locks.getOrPut(key) { Mutex() }.withLock {
            val row = dao.get(key)
            // A details page's answer stays one when a poster refreshes it, so the cast isn't lost.
            if (decide(row, full) == MetadataCache.Use.CACHED_THEN_REFRESH) fetch(key, name, tv, full || row?.full == true, row)
        }
    }

    private fun decide(
        row: MetadataEntity?,
        full: Boolean,
    ): MetadataCache.Use {
        val use =
            MetadataCache.decide(
                row = row?.let { MetadataCache.Row(found = it.found, full = it.full, fetchedAt = it.fetchedAt) },
                wantFull = full,
                now = System.currentTimeMillis(),
                online = online(),
            )
        // A page saved before title logos or age ratings were kept shows at once and asks once more behind it.
        val missingExtras =
            full &&
                row != null &&
                row.found &&
                row.full &&
                (row.logo == null || row.certification == null)
        // Same for MDBList scores: a full page that never asked (or whose answer is a week old) asks once more.
        // Shared-cache scores count; only re-ask when this build has an MDBList key and the shared/local answer is stale.
        val scoresAt = row?.scoresFetchedAt
        val missingScores =
            full &&
                scores.hasKey() &&
                row != null &&
                row.found &&
                row.full &&
                row.tmdbId > 0 &&
                (scoresAt == null || (scoresAt > 0L && System.currentTimeMillis() - scoresAt >= KEEP_SCORES_MS))
        return if (use == MetadataCache.Use.CACHED && (missingExtras || missingScores) && online()) {
            MetadataCache.Use.CACHED_THEN_REFRESH
        } else {
            use
        }
    }

    private suspend fun fetch(
        cacheKey: String,
        name: String,
        tv: Boolean,
        full: Boolean,
        old: MetadataEntity?,
    ): Metadata? {
        if (apiKey.isEmpty()) return old?.takeIf { it.found }?.toMetadata()
        val downloaded =
            try {
                withContext(Dispatchers.IO) { download(cacheKey, Tmdb.query(name), tv, full, apiKey, old) }
            } catch (e: TooManyRequests) {
                throw e
            } catch (e: IOException) {
                // Not silent: a report's "TMDB isn't answering" should say what TMDB (or the network) did.
                AppLog.i(TAG) { "TMDB lookup failed (${e.javaClass.simpleName}: ${e.message})" }
                null
            } catch (e: SerializationException) {
                AppLog.i(TAG) { "TMDB's answer couldn't be read (${e.javaClass.simpleName})" }
                null
            } ?: return old?.takeIf { it.found }?.toMetadata() // offline: what the device had
        val row = downloaded.entity
        dao.upsert(row)
        if (downloaded.share) shareSummary(row, downloaded.genreIds)
        return row.takeIf { it.found }?.toMetadata()
    }

    private fun shareSummary(
        row: MetadataEntity,
        genreIds: List<Int> = emptyList(),
    ) {
        val store = shared ?: return
        // The store applies its own contribution budget independently of lookup throttling.
        scope.launchSafely(TAG) {
            store.contribute(
                listOf(
                    SharedMetadata.Row(
                        key = row.cacheKey,
                        found = row.found,
                        fetchedAt = row.fetchedAt,
                        tmdbId = row.tmdbId,
                        title = row.title,
                        year = row.year,
                        overview = row.overview,
                        rating = row.rating,
                        poster = row.poster,
                        backdrop = row.backdrop,
                        genres = row.genres.split(',').filter { it.isNotBlank() },
                        genreIds = genreIds,
                        tomatoMeter = row.tomatoMeter,
                        popcornMeter = row.popcornMeter,
                        imdbRating = row.imdbRating,
                        imdbVotes = row.imdbVotes,
                        scoresFetchedAt = row.scoresFetchedAt,
                        cast = row.toSharedCast(),
                        runtime = row.runtime,
                        trailer = row.trailer,
                        logo = row.logo?.ifBlank { null },
                        certification = row.certification?.ifBlank { null },
                    ),
                ),
            )
        }
    }

    private fun SharedMetadata.Row.toEntity(): MetadataEntity {
        val genreNames = genres.filter { it.isNotBlank() }
        val mask =
            when {
                genreIds.isNotEmpty() -> TitleGenre.maskOf(genreIds)
                genreNames.isNotEmpty() -> TitleGenre.maskOfNames(genreNames.joinToString(","))
                else -> null
            }
        val castLines =
            cast
                .filter { it.name.isNotBlank() }
                .take(MAX_CAST)
                .joinToString("\n") { person ->
                    listOf(
                        person.name,
                        person.character.orEmpty(),
                        person.photo.orEmpty(),
                        person.id?.toString().orEmpty(),
                    ).joinToString("\t")
                }
        val details = hasDetails()
        return MetadataEntity(
            cacheKey = key,
            found = found,
            full = details,
            tmdbId = if (found) tmdbId else 0,
            title = title.ifBlank { key.substringAfter('|') },
            year = year,
            overview = overview,
            rating = rating,
            poster = poster,
            backdrop = backdrop,
            genres = genreNames.joinToString(","),
            genreMask = mask,
            runtime = runtime,
            cast = castLines,
            trailer = trailer,
            fetchedAt = fetchedAt,
            logo = logo,
            certification = certification,
            tomatoMeter = tomatoMeter,
            popcornMeter = popcornMeter,
            imdbRating = imdbRating,
            imdbVotes = imdbVotes,
            scoresFetchedAt = scoresFetchedAt,
        )
    }

    private fun MetadataEntity.toSharedCast(): List<SharedMetadata.Person> = cast
        .split('\n')
        .filter { it.isNotBlank() }
        .take(MAX_CAST)
        .map { line ->
            val p = line.split('\t')
            SharedMetadata.Person(
                name = p.getOrElse(0) { "" },
                character = p.getOrNull(1)?.ifBlank { null },
                photo = p.getOrNull(2)?.ifBlank { null },
                id = p.getOrNull(3)?.toLongOrNull(),
            )
        }.filter { it.name.isNotBlank() }

    /**
     * One provider pass: search when [old] has no TMDB id, or when only genres are missing; details + MDBList only when
     * [full], in sequence after the id is known. Everything needed is extracted once into the Room row.
     */
    private fun download(
        cacheKey: String,
        query: Tmdb.Query,
        tv: Boolean,
        full: Boolean,
        key: String,
        old: MetadataEntity?,
    ): Downloaded {
        val now = System.currentTimeMillis()
        // A provider's film with no name would search TMDB for nothing: there is nothing to find, so don't ask.
        if (query.title.isBlank()) return notFoundDownload(cacheKey, query.title, now, share = false)
        val knownId = old?.takeIf { it.found && it.tmdbId > 0 }?.tmdbId
        val hit =
            try {
                resolveDownloadHit(knownId, old, query, tv, key, full)
            } catch (e: Refused) {
                // TMDB answered, but turned this title's search down (a 4xx such as 422). That is TMDB's answer for this
                // title, not TMDB being down: kept as "nothing found" so Top rated stops asking on every fill (a SHIELD
                // report, 2026-12-13). A title the device already matched keeps its answer.
                if (old?.found == true) throw e
                AppLog.i(TAG) { "TMDB turned down a title's search (${e.message}); kept as nothing found" }
                return notFoundDownload(cacheKey, query.title, now, share = false)
            } ?: return notFoundDownload(cacheKey, query.title, now)
        val locale = Locale.getDefault()
        val language = locale.language
        // One details ask when the page needs it; skip search above when [old] already had the TMDB id for a full page.
        val more = if (full) get<Details>(Tmdb.details(hit.id, tv, key, language), key) else null
        val fetched = if (full) scores.fetch(hit.id, tv) else null
        val genreIdList = (hit.genreIds + more?.genres.orEmpty().mapNotNull { it.id }).distinct()
        val entity =
            buildDownloadedEntity(
                DownloadAssembly(
                    cacheKey = cacheKey,
                    query = query,
                    tv = tv,
                    full = full,
                    old = old,
                    hit = hit,
                    more = more,
                    language = language,
                    locale = locale,
                    genreIdList = genreIdList,
                    fetched = fetched,
                    now = now,
                ),
            )
        return Downloaded(entity, genreIdList)
    }

    /** TMDB search, or a stub hit when [old] already had an id for a full download (no second search). */
    private fun resolveDownloadHit(
        knownId: Long?,
        old: MetadataEntity?,
        query: Tmdb.Query,
        tv: Boolean,
        key: String,
        full: Boolean,
    ): Hit? {
        if (knownId != null && full) {
            val row = old ?: return null
            return Hit(
                id = knownId,
                title = row.title.ifBlank { null },
                name = row.title.ifBlank { null },
                overview = row.overview,
                voteAverage = row.rating,
                voteCount = if (row.rating != null) MIN_VOTES else 0,
                posterPath = null,
                backdropPath = null,
                releaseDate = row.year?.let { "$it-01-01" },
                firstAirDate = row.year?.let { "$it-01-01" },
                genreIds = emptyList(),
            )
        }
        return get<Results<Hit>>(Tmdb.search(query, tv, key), key).results.firstOrNull()
    }

    private fun notFoundDownload(
        cacheKey: String,
        title: String,
        now: Long,
        share: Boolean = true,
    ): Downloaded = Downloaded(
        MetadataEntity(cacheKey, false, false, 0, title, null, null, null, null, null, "", null, "", null, now),
        share = share,
    )

    private fun buildDownloadedEntity(assembly: DownloadAssembly): MetadataEntity {
        val old = assembly.old
        val hit = assembly.hit
        val query = assembly.query
        val more = assembly.more
        val videos =
            more
                ?.videos
                ?.results
                .orEmpty()
                .map { Tmdb.Video(it.site, it.type, it.key, it.official) }
        return MetadataEntity(
            cacheKey = assembly.cacheKey,
            found = true,
            full = assembly.full,
            tmdbId = hit.id,
            title = hit.title ?: hit.name ?: old?.title ?: query.title,
            year =
                (hit.releaseDate ?: hit.firstAirDate)?.take(4)?.takeIf { it.length == 4 }
                    ?: old?.year,
            overview = hit.overview?.takeIf { it.isNotBlank() } ?: old?.overview,
            rating =
                hit.voteAverage?.takeIf { (hit.voteCount ?: 0) >= MIN_VOTES && it > 0 }
                    ?: old?.rating,
            poster = hit.posterPath?.let { Tmdb.IMAGES + it } ?: old?.poster,
            backdrop = hit.backdropPath?.let { Tmdb.BACKDROPS + it } ?: old?.backdrop,
            genres =
                more
                    ?.genres
                    .orEmpty()
                    .joinToString(",") { it.name }
                    .ifBlank { old?.genres.orEmpty() },
            genreMask = TitleGenre.maskOf(assembly.genreIdList).takeIf { it != 0 } ?: old?.genreMask,
            runtime = Tmdb.runtime(more?.runtime ?: more?.episodeRunTime?.firstOrNull()) ?: old?.runtime,
            cast = more.castField(old),
            trailer = Tmdb.trailer(videos) ?: old?.trailer,
            fetchedAt = assembly.now,
            logo = more.logoField(assembly.language, old),
            certification = more.certificationField(assembly.tv, assembly.locale, old),
        ).withMdblistScores(assembly.fetched, old, assembly.now)
    }

    private fun Details?.castField(old: MetadataEntity?): String = this
        ?.credits
        ?.cast
        .orEmpty()
        .take(MAX_CAST)
        .joinToString("\n") { c ->
            listOf(
                c.name.clean(),
                c.character.orEmpty().clean(),
                c.profilePath?.let { Tmdb.PROFILES + it }.orEmpty(),
                c.id?.toString().orEmpty(),
            ).joinToString("\t")
        }.ifBlank { old?.cast.orEmpty() }

    private fun Details?.logoField(
        language: String,
        old: MetadataEntity?,
    ): String? = this?.let { d ->
        Tmdb
            .logo(
                d.images
                    ?.logos
                    .orEmpty()
                    .map { Tmdb.Logo(it.filePath, it.language, it.aspectRatio, it.voteAverage) },
                language,
            ).orEmpty()
    } ?: old?.logo

    private fun Details?.certificationField(
        tv: Boolean,
        locale: Locale,
        old: MetadataEntity?,
    ): String? = this?.let { Tmdb.certification(it.ageRatings(tv), locale.country).orEmpty() } ?: old?.certification

    /** Inputs for turning one TMDB search/details pass into a Room row. */
    private data class DownloadAssembly(
        val cacheKey: String,
        val query: Tmdb.Query,
        val tv: Boolean,
        val full: Boolean,
        val old: MetadataEntity?,
        val hit: Hit,
        val more: Details?,
        val language: String,
        val locale: Locale,
        val genreIdList: List<Int>,
        val fetched: Mdblist.Scores?,
        val now: Long,
    )

    /** TMDB download for one title, with genre ids to share (Room only keeps the mask). */
    private data class Downloaded(
        val entity: MetadataEntity,
        val genreIds: List<Int> = emptyList(),
        /** False for a "nothing found" TMDB never searched for or turned down: kept on this device, not shared. */
        val share: Boolean = true,
    )

    /** A season's episodes the device already has, by episode number, without asking the network. */
    suspend fun cachedSeason(
        tmdbId: Long,
        season: Int,
    ): Map<Int, EpisodeInfo>? = dao.season(seasonKey(tmdbId, season))?.toEpisodes()

    /**
     * A season's episodes by number: names, summaries, runtimes and screenshots, in one request, cached. A season
     * still airing gains episodes, so answers are refreshed after a week. Offline or failing, what the device had.
     */
    suspend fun season(
        tmdbId: Long,
        season: Int,
    ): Map<Int, EpisodeInfo>? {
        val key = seasonKey(tmdbId, season)
        return locks.getOrPut(key) { Mutex() }.withLock {
            val row = dao.season(key)
            val now = System.currentTimeMillis()
            if (row != null && now - row.fetchedAt < if (row.found) KEEP_SEASON_MS else MetadataCache.KEEP_MISSING_MS) {
                return@withLock row.toEpisodes()
            }
            // Offline, or without a key: what the device has, and nothing asked.
            if (apiKey.isEmpty() || !online()) return@withLock row?.toEpisodes()
            val fresh =
                try {
                    withContext(Dispatchers.IO) { downloadSeason(key, tmdbId, season, apiKey) }
                } catch (_: IOException) {
                    null
                } catch (_: SerializationException) {
                    null
                } ?: return@withLock row?.toEpisodes()
            dao.upsertSeason(fresh)
            fresh.toEpisodes()
        }
    }

    /**
     * TMDB's details for one episode of a show (by the playlist's show name), from the device alone: known once the
     * show's page or this episode was looked up before. Never touches the network, so lists can call it freely.
     */
    suspend fun cachedEpisode(
        showName: String,
        season: Int,
        episode: Int,
    ): EpisodeInfo? {
        val show = dao.get(cacheKey(showName, true))?.takeIf { it.found } ?: return null
        return cachedSeason(show.tmdbId, season)?.get(episode)
    }

    /**
     * TMDB's details for one episode, asking TMDB when the device doesn't know yet: one show search and one season
     * request, both kept, so every other episode of that season is known after.
     */
    suspend fun episode(
        showName: String,
        season: Int,
        episode: Int,
    ): EpisodeInfo? {
        val show = summary(showName, tv = true) ?: return null
        return season(show.tmdbId, season)?.get(episode)
    }

    private fun downloadSeason(
        cacheKey: String,
        tmdbId: Long,
        season: Int,
        key: String,
    ): TmdbSeasonEntity {
        val now = System.currentTimeMillis()
        val answer =
            try {
                get<Season>(Tmdb.season(tmdbId, season, key), key)
            } catch (_: NotFound) {
                // The provider numbers a season TMDB doesn't have (specials, or a different split): remember that.
                return TmdbSeasonEntity(cacheKey, false, "", now)
            }
        val episodes =
            answer.episodes.map { e ->
                EpisodeInfo(
                    number = e.episodeNumber,
                    name = e.name?.takeIf { it.isNotBlank() },
                    overview = e.overview?.takeIf { it.isNotBlank() },
                    runtime = Tmdb.runtime(e.runtime),
                    still = e.stillPath?.let { Tmdb.STILLS + it },
                )
            }
        return TmdbSeasonEntity(cacheKey, true, json.encodeToString(episodes), now)
    }

    private fun TmdbSeasonEntity.toEpisodes(): Map<Int, EpisodeInfo>? {
        if (!found) return null
        return try {
            json.decodeFromString<List<EpisodeInfo>>(episodes).associateBy { it.number }
        } catch (_: SerializationException) {
            null
        } catch (_: IllegalArgumentException) {
            null
        }
    }

    private fun seasonKey(
        tmdbId: Long,
        season: Int,
    ) = "$tmdbId|$season"

    private fun String.clean() = replace('\t', ' ').replace('\n', ' ')

    private fun MetadataEntity.toMetadata() = Metadata(
        tmdbId = tmdbId,
        title = title,
        year = year,
        overview = overview,
        rating = rating,
        poster = poster,
        backdrop = backdrop,
        genres = genres.split(',').filter { it.isNotBlank() },
        runtime = runtime,
        cast =
            cast.split('\n').filter { it.isNotBlank() }.map { line ->
                val p = line.split('\t')
                CastMember(p[0], p.getOrNull(1)?.ifBlank { null }, p.getOrNull(2)?.ifBlank { null }, p.getOrNull(3)?.toLongOrNull())
            },
        trailer = trailer,
        logo = logo?.ifBlank { null },
        certification = certification?.ifBlank { null },
        tomatoMeter = tomatoMeter,
        popcornMeter = popcornMeter,
        imdbRating = imdbRating,
        imdbVotes = imdbVotes,
    )

    private fun cacheKey(
        name: String,
        tv: Boolean,
    ) = "${if (tv) "tv" else "movie"}|$name"

    private inline fun <reified T> get(
        url: String,
        key: String,
    ): T {
        val request =
            Request
                .Builder()
                .url(url)
                .apply { if (Tmdb.isToken(key)) header("Authorization", "Bearer $key") }
                .build()
        http.newCall(request).execute().use { response ->
            val error =
                when {
                    response.code == HTTP_NOT_FOUND -> NotFound()
                    response.code == HTTP_TOO_MANY -> TooManyRequests()
                    response.isSuccessful -> null
                    response.code in HTTP_CLIENT_ERRORS && response.code !in HTTP_NOT_THE_TITLE -> Refused(response.code)
                    else -> IOException("TMDB answered ${response.code}")
                }
            if (error != null) throw error
            return json.decodeFromString(response.body.string())
        }
    }

    /**
     * TMDB turned the request itself down (400, 404, 422 and the like): an answer about what was asked, not TMDB being
     * down. The app's key (401, 403), a proxy (407), a timeout (408) and 429 are never this ([HTTP_NOT_THE_TITLE]).
     */
    private open class Refused(
        code: Int,
    ) : IOException("TMDB answered $code")

    /** TMDB has nothing at that link: an answer, not a failure. */
    private class NotFound : Refused(HTTP_NOT_FOUND)

    /** TMDB said to slow down: [TitleRatings] waits and resumes rather than giving up. */
    private class TooManyRequests : IOException("TMDB answered 429")

    @Serializable
    private data class Season(
        val episodes: List<SeasonEpisode> = emptyList(),
    )

    @Serializable
    private data class SeasonEpisode(
        @SerialName("episode_number") val episodeNumber: Int,
        val name: String? = null,
        val overview: String? = null,
        val runtime: Int? = null,
        @SerialName("still_path") val stillPath: String? = null,
    )

    @Serializable
    private data class Results<T>(
        val results: List<T> = emptyList(),
    )

    @Serializable
    private data class Hit(
        val id: Long,
        val title: String? = null,
        val name: String? = null,
        val overview: String? = null,
        @SerialName("release_date") val releaseDate: String? = null,
        @SerialName("first_air_date") val firstAirDate: String? = null,
        @SerialName("vote_average") val voteAverage: Double? = null,
        @SerialName("vote_count") val voteCount: Int? = null,
        @SerialName("poster_path") val posterPath: String? = null,
        @SerialName("backdrop_path") val backdropPath: String? = null,
        @SerialName("genre_ids") val genreIds: List<Int> = emptyList(),
    )

    @Serializable
    private data class Details(
        val genres: List<Genre> = emptyList(),
        val runtime: Int? = null,
        @SerialName("episode_run_time") val episodeRunTime: List<Int> = emptyList(),
        val videos: Results<VideoJson>? = null,
        val credits: Credits? = null,
        val images: Images? = null,
        @SerialName("release_dates") val releaseDates: Results<CountryReleases>? = null,
        @SerialName("content_ratings") val contentRatings: Results<ContentRating>? = null,
    ) {
        fun ageRatings(tv: Boolean): List<Tmdb.AgeRating> = if (tv) {
            contentRatings
                ?.results
                .orEmpty()
                .map { Tmdb.AgeRating(it.country.orEmpty(), it.rating.orEmpty()) }
        } else {
            releaseDates
                ?.results
                .orEmpty()
                .flatMap { country ->
                    country.releases.map { release ->
                        Tmdb.AgeRating(country.country.orEmpty(), release.certification.orEmpty(), release.type)
                    }
                }
        }
    }

    @Serializable
    private data class CountryReleases(
        @SerialName("iso_3166_1") val country: String? = null,
        @SerialName("release_dates") val releases: List<ReleaseDate> = emptyList(),
    )

    @Serializable
    private data class ReleaseDate(
        val certification: String? = null,
        val type: Int = 0,
    )

    @Serializable
    private data class ContentRating(
        @SerialName("iso_3166_1") val country: String? = null,
        val rating: String? = null,
    )

    @Serializable
    private data class Images(
        val logos: List<LogoJson> = emptyList(),
    )

    @Serializable
    private data class LogoJson(
        @SerialName("file_path") val filePath: String,
        @SerialName("iso_639_1") val language: String? = null,
        @SerialName("aspect_ratio") val aspectRatio: Double = 0.0,
        @SerialName("vote_average") val voteAverage: Double = 0.0,
    )

    @Serializable
    private data class Genre(
        val id: Int? = null,
        val name: String,
    )

    @Serializable
    private data class Credits(
        val cast: List<Person> = emptyList(),
    )

    @Serializable
    private data class Person(
        val id: Long? = null,
        val name: String,
        val character: String? = null,
        @SerialName("profile_path") val profilePath: String? = null,
    )

    @Serializable
    private data class VideoJson(
        val site: String? = null,
        val type: String? = null,
        val key: String? = null,
        val official: Boolean = false,
    )

    private companion object {
        const val YEAR_CHARS = 4
        const val MIN_VOTES = 10
        const val MAX_CAST = 15
        const val TAG = "Metadata"

        /** A season still airing gains episodes, so its answer is kept fresh for a week. */
        const val KEEP_SEASON_MS = 7L * 24 * 3_600_000

        /** MDBList scores refresh after a week (their personal-use cache guidance). */
        const val KEEP_SCORES_MS = 7L * 24 * 3_600_000
        const val HTTP_NOT_FOUND = 404
        const val HTTP_TOO_MANY = 429
        val HTTP_CLIENT_ERRORS = 400..499

        /** Client errors about the app or the connection rather than the title asked about. */
        val HTTP_NOT_THE_TITLE = setOf(401, 403, 407, 408, HTTP_TOO_MANY)
    }
}

/** Applies a fresh MDBList answer, or keeps [old]'s scores when the ask failed / was skipped. */
private fun MetadataEntity.withMdblistScores(
    fetched: Mdblist.Scores?,
    old: MetadataEntity?,
    now: Long,
): MetadataEntity = copy(
    tomatoMeter = fetched?.tomatoMeter ?: old?.tomatoMeter.takeIf { fetched == null },
    popcornMeter = fetched?.popcornMeter ?: old?.popcornMeter.takeIf { fetched == null },
    imdbRating = fetched?.imdbRating ?: old?.imdbRating.takeIf { fetched == null },
    imdbVotes = fetched?.imdbVotes ?: old?.imdbVotes.takeIf { fetched == null },
    scoresFetchedAt = if (fetched != null) now else old?.scoresFetchedAt,
)

/** How asking TMDB about one title for Top rated went ([MetadataRepository.ask]). */
enum class RatingAsk {
    /** An answer is on the device: found, nothing found, or a search TMDB turned down (a 4xx about the title). */
    ANSWERED,

    /** TMDB answered 429; wait and try again. */
    RATE_LIMITED,

    /** Offline, a timeout, a 5xx, the app's key refused, or an unreadable answer; nothing cached. */
    FAILED,
}
